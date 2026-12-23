// Server-only: finds the movies and shows on this device. It only ever reads media files.
import { type FSWatcher, watch } from "node:fs";
import { mkdir, readFile, readdir, realpath, rename, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { getTitle, identify } from "./catalog";
import { dataFolder } from "./db";
import { AppError } from "./errors";
import { isExtrasFolder, isSkippedFolder, isVideo, parseMediaPath, parseQuality } from "./media-names";
import type { FolderKind, FolderListing, LibraryStatus, LibraryTitle, Movie } from "./movies";

export class LibraryError extends AppError {}

type Folder = { path: string; kind: FolderKind; error: string | null };
type MediaFile = {
  path: string;
  size: number | null;
  modified: number;
  addedAt: number;
  mediaType: Movie["mediaType"];
  quality: string | null;
  season: number | null;
  episodes: number[];
  /** Key into `titles`, or null when the file has not been identified. */
  match: string | null;
  reason: "unknown" | "offline" | null;
};
type Saved = { folders: Folder[]; files: MediaFile[]; titles: Record<string, Movie>; lastScan: number | null };
type Library = Saved & {
  version: number;
  scanning: LibraryStatus["scanning"];
  /** The scan under way, and whether another was asked for meanwhile. */
  running: Promise<void> | null;
  again: boolean;
  watchers: Map<string, FSWatcher>;
  timer: ReturnType<typeof setTimeout> | null;
  ready: Promise<void> | null;
};

/** Files changed this recently may still be copying or downloading. */
const SETTLE_MS = 10_000;
/** Network drives do not report changes, so look again now and then. */
const RESCAN_MS = 15 * 60_000;

// Next.js can load this file more than once, so the state lives outside it.
const shared = globalThis as typeof globalThis & { mediaLibrary?: Library };
const library: Library = (shared.mediaLibrary ??= {
  folders: [], files: [], titles: {}, lastScan: null,
  version: Date.now(), scanning: null, running: null, again: false, watchers: new Map(), timer: null, ready: null,
});

const dataFile = () => path.join(/*turbopackIgnore: true*/ dataFolder(), "library.json");
const changed = () => { library.version = Math.max(library.version + 1, Date.now()); };
const titleKey = (movie: Movie) => `${movie.mediaType}-${movie.id}`;
const isInside = (child: string, parent: string) => child === parent || child.startsWith(parent.endsWith(path.sep) ? parent : parent + path.sep);

async function save() {
  const { folders, files, titles, lastScan } = library;
  const file = dataFile();
  await mkdir(path.dirname(file), { recursive: true });
  // Write beside the old file and swap, so a crash cannot leave half a file.
  await writeFile(`${file}.tmp`, JSON.stringify({ folders, files, titles, lastScan } satisfies Saved));
  await rename(`${file}.tmp`, file);
}
const saveQuietly = () => save().catch((error) => console.error("The library could not be saved:", error.message));

/** Loads the saved library, then starts watching and scanning. Safe to call repeatedly. */
export function startLibrary(): Promise<void> {
  library.ready ??= (async () => {
    try {
      Object.assign(library, JSON.parse(await readFile(dataFile(), "utf8")) as Saved);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        console.error("The saved library could not be read, so it will be rebuilt:", (error as Error).message);
        await rename(dataFile(), `${dataFile()}.broken`).catch(() => {});
      }
    }
    changed();
    if (library.folders.length) void scan();
    setInterval(() => { if (library.folders.length) void scan(); }, RESCAN_MS).unref();
  })();
  return library.ready;
}

function describe(error: unknown) {
  const code = (error as NodeJS.ErrnoException).code;
  if (code === "ENOENT" || code === "ENOTDIR") return "This folder is missing. Is its drive connected?";
  if (code === "EPERM" && process.platform === "darwin") return "macOS blocked this folder. Allow it in System Settings, Privacy & Security, Files and Folders.";
  if (code === "EACCES" || code === "EPERM") return "The app is not allowed to read this folder.";
  return "This folder could not be read.";
}

type Found = { path: string; size: number | null; modified: number; created: number };

/** Lists every video in a folder. Throws only when the folder itself cannot be read. */
async function walk(root: string) {
  const found: Found[] = [];
  const unreadable: string[] = [];
  const visited = new Set<string>();
  let settling = false;

  const add = async (file: string, isDisc = false) => {
    try {
      const info = await stat(file);
      if (Date.now() - Math.max(info.mtimeMs, info.ctimeMs) < SETTLE_MS) {
        settling = true;
        return;
      }
      if (isDisc || info.size) found.push({ path: file, size: isDisc ? null : info.size, modified: info.mtimeMs, created: info.birthtimeMs || info.mtimeMs });
    } catch {
      // It was moved or deleted while being read.
    }
  };
  const visit = async (folder: string, depth: number): Promise<void> => {
    // Links can point back up the tree, so visit each real folder once.
    const real = await realpath(folder);
    if (visited.has(real)) return;
    visited.add(real);
    const entries = await readdir(folder, { withFileTypes: true });
    if (!depth && !entries.length) throw Object.assign(new Error("Empty"), { code: "EMPTY" });
    if (entries.some((entry) => entry.name === ".ignore")) return;
    // A copied disc is a folder of numbered clips that make up one title.
    const disc = entries.find((entry) => entry.isDirectory() && /^(BDMV|VIDEO_TS)$/i.test(entry.name));
    if (disc) return add(path.join(folder, disc.name), true);

    for (const entry of entries) {
      const full = path.join(folder, entry.name);
      let isFolder = entry.isDirectory();
      if (entry.isSymbolicLink()) isFolder = await stat(full).then((info) => info.isDirectory(), () => false);
      if (isFolder) {
        if (isSkippedFolder(entry.name) || (depth > 0 && isExtrasFolder(entry.name)) || depth > 12) continue;
        await visit(full, depth + 1).catch(() => { unreadable.push(full); });
      } else if (isVideo(entry.name)) await add(full);
    }
  };
  await visit(root, 0);
  return { found, unreadable, settling };
}

/** Looks through every folder. A call during a scan queues one more. */
export function scan(): Promise<void> {
  if (library.running) {
    library.again = true;
    return library.running;
  }
  library.running = (async () => {
    do {
      library.again = false;
      await scanOnce().catch((error) => console.error("The library scan failed:", error));
    } while (library.again);
  })().finally(() => {
    library.running = null;
    library.scanning = null;
    changed();
  });
  return library.running;
}

const scanSoon = (delay: number) => {
  if (library.timer) clearTimeout(library.timer);
  library.timer = setTimeout(() => void scan(), delay);
  library.timer.unref();
};

async function scanOnce() {
  library.scanning = { done: 0, total: 0 };
  changed();
  const known = new Map(library.files.map((file) => [file.path, file]));
  const kept = new Map<string, MediaFile>();
  const fresh: { file: MediaFile; folder: Folder }[] = [];
  let settling = false;

  for (const folder of [...library.folders]) {
    const before = library.files.filter((file) => isInside(file.path, folder.path));
    try {
      const result = await walk(folder.path);
      settling ||= result.settling;
      folder.error = null;
      for (const file of before) if (result.unreadable.some((place) => isInside(file.path, place))) kept.set(file.path, file);
      for (const { path: file, size, modified, created } of result.found) {
        const old = known.get(file);
        if (old?.match && old.size === size && old.modified === modified) {
          kept.set(file, old);
          continue;
        }
        const { mediaType, season, episodes } = parseMediaPath(path.relative(folder.path, file), folder.kind);
        const quality = parseQuality(path.basename(file)) ?? parseQuality(path.basename(path.dirname(file)));
        // Replacing a file with a better copy keeps what it was identified as.
        const entry: MediaFile = { path: file, size, modified, addedAt: old?.addedAt ?? created, mediaType: old?.match ? old.mediaType : mediaType, quality, season, episodes, match: old?.match ?? null, reason: old?.reason ?? null };
        kept.set(file, entry);
        if (!entry.match) fresh.push({ file: entry, folder });
      }
    } catch (error) {
      // An unplugged drive must not empty the library, so keep what was there.
      const empty = (error as NodeJS.ErrnoException).code === "EMPTY";
      folder.error = empty ? (before.length ? "This folder is empty. Is its drive connected?" : null) : describe(error);
      for (const file of before) kept.set(file.path, file);
    }
    watchFolder(folder);
  }

  const stillWanted = (file: MediaFile) => library.folders.some((folder) => isInside(file.path, folder.path));
  // Files identified by hand since the scan began keep that answer.
  const latest = new Map(library.files.map((file) => [file.path, file]));
  library.files = [...kept.values()].map((file) => (!file.match && latest.get(file.path)?.match ? { ...file, ...latest.get(file.path)! } : file)).filter(stillWanted);
  library.scanning = { done: 0, total: fresh.length };
  changed();

  // Episodes of one show share a lookup.
  const lookups = new Map<string, Promise<Movie | null>>();
  const queue = [...fresh];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const { file, folder } = next;
      const { season, episodes, ...media } = parseMediaPath(path.relative(folder.path, file.path), folder.kind);
      const key = JSON.stringify(media);
      const lookup = lookups.get(key) ?? identify({ ...media, season, episodes });
      lookups.set(key, lookup);
      try {
        const movie = await lookup;
        // The person may have identified it while this lookup was running.
        if (movie && !file.match) {
          file.match = titleKey(movie);
          library.titles[file.match] = movie;
        }
        file.reason = movie ? null : "unknown";
      } catch {
        file.reason = "offline";
      }
      library.scanning = { done: (library.scanning?.done ?? 0) + 1, total: fresh.length };
      changed();
    }
  }));

  const used = new Set(library.files.map((file) => file.match));
  library.titles = Object.fromEntries(Object.entries(library.titles).filter(([key]) => used.has(key)));
  library.lastScan = Date.now();
  await saveQuietly();
  if (settling) scanSoon(SETTLE_MS);
}

function watchFolder(folder: Folder) {
  const current = library.watchers.get(folder.path);
  if (folder.error) {
    current?.close();
    library.watchers.delete(folder.path);
    return;
  }
  if (current || !library.folders.includes(folder)) return;
  const stop = () => {
    watcher.close();
    if (library.watchers.get(folder.path) === watcher) library.watchers.delete(folder.path);
  };
  let watcher: FSWatcher;
  try {
    // Copying a file reports many changes, so wait for a quiet moment.
    watcher = watch(folder.path, { recursive: true, persistent: false }, () => scanSoon(2000));
  } catch {
    return; // The regular rescan still picks up changes.
  }
  watcher.on("error", stop);
  library.watchers.set(folder.path, watcher);
}

export async function addFolder(input: string, kind: FolderKind) {
  await startLibrary();
  if (!path.isAbsolute(input)) throw new LibraryError("Choose a folder by its full path");
  let folder: string;
  try {
    folder = await realpath(input);
    await readdir(folder);
  } catch (error) {
    throw new LibraryError(describe(error));
  }
  if (folder === path.parse(folder).root || folder === homedir()) throw new LibraryError("That covers the whole computer. Choose the folder your movies or shows are in");
  const clash = library.folders.find((other) => isInside(folder, other.path) || isInside(other.path, folder));
  if (clash) throw new LibraryError(clash.path === folder ? "That folder is already in your library" : `That overlaps with ${clash.path}, which is already in your library`);
  library.folders.push({ path: folder, kind, error: null });
  changed();
  await save().catch(() => {
    library.folders = library.folders.filter((other) => other.path !== folder);
    throw new LibraryError("The folder could not be saved. Is the disk full?", 500);
  });
  void scan();
}

export async function removeFolder(folder: string) {
  await startLibrary();
  if (!library.folders.some((other) => other.path === folder)) throw new LibraryError("That folder is not in your library", 404);
  library.watchers.get(folder)?.close();
  library.watchers.delete(folder);
  library.folders = library.folders.filter((other) => other.path !== folder);
  library.files = library.files.filter((file) => !isInside(file.path, folder));
  changed();
  await saveQuietly();
}

/** Records what a file is when its name was not enough. For a show, this covers the files beside it. */
export async function identifyFile(filePath: string, mediaType: Movie["mediaType"], id: number) {
  await startLibrary();
  const file = library.files.find((item) => item.path === filePath);
  if (!file) throw new LibraryError("That file is no longer in your library", 404);
  const movie = await getTitle(mediaType, id);
  const together = mediaType === "tv" ? library.files.filter((item) => !item.match && path.dirname(item.path) === path.dirname(filePath)) : [];
  library.titles[titleKey(movie)] = movie;
  for (const item of new Set([file, ...together])) Object.assign(item, { match: titleKey(movie), mediaType, reason: null });
  changed();
  await saveQuietly();
}

export async function getLibrary(): Promise<LibraryStatus> {
  await startLibrary();
  const titles = new Map<string, LibraryTitle & { found: Map<number, Set<number>> }>();
  for (const file of library.files) {
    const movie = file.match && library.titles[file.match];
    if (!file.match || !movie) continue;
    const title: LibraryTitle & { found: Map<number, Set<number>> } = titles.get(file.match) ?? { movie: { ...movie, owned: true, status: 5 }, addedAt: 0, files: [], seasons: [], found: new Map() };
    titles.set(file.match, title);
    title.addedAt = Math.max(title.addedAt, file.addedAt);
    const isDisc = /^(BDMV|VIDEO_TS)$/i.test(path.basename(file.path));
    title.files.push({ name: path.basename(isDisc ? path.dirname(file.path) : file.path), size: file.size, quality: file.quality });
    if (file.season !== null) title.found.set(file.season, new Set([...(title.found.get(file.season) ?? []), ...file.episodes]));
  }
  return {
    version: library.version,
    scanning: library.scanning,
    lastScan: library.lastScan,
    hasFolders: library.folders.length > 0,
    folders: library.folders.map((folder) => ({ ...folder, files: library.files.filter((file) => isInside(file.path, folder.path)).length })),
    titles: [...titles.values()]
      .sort((a, b) => b.addedAt - a.addedAt)
      .map(({ found, ...title }) => ({ ...title, seasons: [...found].sort(([a], [b]) => a - b).map(([season, episodes]) => ({ season, episodes: episodes.size })) })),
    unmatched: library.files
      .filter((file) => !file.match && file.reason)
      .map((file) => ({ path: file.path, name: path.basename(file.path), folder: path.dirname(file.path), mediaType: file.mediaType, reason: file.reason! })),
  };
}

export type OwnedFile = { path: string; size: number; modified: number; season: number; episodes: number[] };
/** The playable files for one title. Movies have season 0 and episode 0. Copied discs are left out. */
export async function ownedFiles(mediaType: Movie["mediaType"], id: number): Promise<{ movie: Movie; files: OwnedFile[] } | null> {
  await startLibrary();
  const key = `${mediaType}-${id}`;
  const movie = library.titles[key];
  const files = library.files.flatMap((file): OwnedFile[] => {
    if (file.match !== key || file.size === null) return [];
    const { path, size, modified } = file;
    if (mediaType === "movie") return [{ path, size, modified, season: 0, episodes: [0] }];
    return file.season === null ? [] : [{ path, size, modified, season: file.season, episodes: file.episodes }];
  });
  // With two copies of the same thing, the bigger one is usually the better one.
  return movie && files.length ? { movie, files: files.sort((a, b) => b.size - a.size) } : null;
}

export const ownsMovie = (id: number) => library.files.some((file) => file.match === `movie-${id}`);
export const libraryVersion = () => library.version;

/** Lists the folders inside a folder, for choosing one. Never lists files. */
export async function listFolders(input: string | null): Promise<FolderListing> {
  // In Docker, media is mounted at /data.
  const start = await stat("/data/media").then(() => "/data/media", () => homedir());
  const folder = input ? path.resolve(input) : start;
  if (input && !path.isAbsolute(input)) throw new LibraryError("Give a full path");
  try {
    const entries = await readdir(folder, { withFileTypes: true });
    const folders = entries
      .filter((entry) => (entry.isDirectory() || entry.isSymbolicLink()) && !isSkippedFolder(entry.name))
      .map((entry) => ({ name: entry.name, path: path.join(folder, entry.name) }));
    const checked = await Promise.all(folders.map((item) => stat(item.path).then((info) => info.isDirectory(), () => false)));
    const places = [{ name: "Home", path: homedir() }, { name: "Media", path: "/data/media" }, { name: "Drives", path: "/Volumes" }, { name: "/media", path: "/media" }, { name: "/mnt", path: "/mnt" }];
    const exists = await Promise.all(places.map((place) => stat(place.path).then(() => true, () => false)));
    return {
      path: folder,
      parent: path.dirname(folder) === folder ? null : path.dirname(folder),
      folders: folders.filter((_, index) => checked[index]).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
      places: places.filter((_, index) => exists[index]),
    };
  } catch (error) {
    throw new LibraryError(describe(error));
  }
}
