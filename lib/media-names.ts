// Works out what a video file is from its name and folders, following Jellyfin's naming rules.
import path from "node:path";

const videoTypes = new Set([".mkv", ".mp4", ".m4v", ".avi", ".mov", ".wmv", ".webm", ".ts", ".m2ts", ".mts", ".mpg", ".mpeg", ".flv", ".ogv", ".3gp", ".divx", ".iso"]);
// Jellyfin treats videos in these folders as extras of a title, not as titles.
const extraFolders = new Set(["behind the scenes", "deleted scenes", "interviews", "scenes", "samples", "sample", "shorts", "featurettes", "clips", "other", "extras", "trailers", "theme-music", "backdrops"]);
const extraFile = /[-. _](trailer|sample|scene|clip|interview|behindthescenes|deleted|deletedscene|featurette|short|other|extra)$/i;
/** Folders macOS shows as a single file, such as a photo library. */
const bundle = /\.(app|photoslibrary|imovielibrary|fcpbundle|tvlibrary|musiclibrary|bundle)$/i;

export const isVideo = (name: string) => {
  const { name: base, ext } = path.parse(name);
  return !name.startsWith(".") && videoTypes.has(ext.toLowerCase()) && !extraFile.test(base) && !/^(sample|trailer)$/i.test(base);
};
export const isSkippedFolder = (name: string) =>
  /^[.@$#]/.test(name) || name === "node_modules" || name === "lost+found" || name === "System Volume Information" || bundle.test(name);
/** An "Extras" folder counts only inside a title's folder, so a library may still be called "Shorts". */
export const isExtrasFolder = (name: string) => extraFolders.has(name.toLowerCase());

export type Guess = { title: string; year: number | null };
export type ParsedMedia = {
  mediaType: "movie" | "tv";
  /** Best guess first. */
  guesses: Guess[];
  tmdbId: number | null;
  imdbId: string | null;
  season: number | null;
  episodes: number[];
};

// Everything from here on in a file name describes the copy, not the title.
const copyDetails =
  /(^|[\s([])(2160p|1440p|1080[pi]|720p|576p|480p|4k|uhd|hdr10\+?|hdr|blu-?ray|bd-?rip|br-?rip|web-?rip|web-?dl|hdtv|dvd-?rip|dvdscr|hdcam|remux|[xh] ?26[45]|hevc|av1|xvid|10bit|proper|repack|multi|dual audio|theatrical|(?:extended|unrated|remastered|uncut|final|director'?s|special) (?:cut|edition)|unrated|remastered)(?=$|[\s)\],-])/i;

const tidy = (text: string) => text.replace(/[\s\-–,([{]+$/g, "").replace(/^[\s\-–,)\]}]+/g, "").replace(/\s+/g, " ").trim();

export function parseTitle(name: string): Guess {
  let text = name.replace(/[[{][^\]}]*[\]}]/g, " ");
  // Dots and underscores usually stand in for spaces.
  text = tidy(/\s/.test(text.trim()) ? text.replace(/_/g, " ") : text.replace(/[._]/g, " "));
  const latest = new Date().getFullYear() + 2;
  const valid = (match: RegExpMatchArray) => Number(match[1]) >= 1888 && Number(match[1]) <= latest;
  // Prefer "(2020)". Otherwise take the last year that is not the first word, so "1917" and "2012" stay titles.
  const found =
    [...text.matchAll(/\(((?:18|19|20)\d{2})\)/g)].filter(valid).at(-1) ??
    [...text.matchAll(/(?<=\s)((?:18|19|20)\d{2})(?=$|[\s)])/g)].filter(valid).at(-1);
  if (found?.index) return { title: tidy(text.slice(0, found.index)), year: Number(found[1]) };
  const details = copyDetails.exec(text);
  if (details?.index) text = text.slice(0, details.index);
  return { title: tidy(text.replace(/\s(cd|dvd|disc|disk) ?\d$/i, "")), year: null };
}

const seasonFolder = /^(?:season|series|staffel|saison|temporada|s)[\s._-]*(\d{1,4})\b/i;

function parseEpisode(base: string, season: number | null) {
  const named = /(?:^|[^a-z0-9])s(\d{1,4})[\s._-]*((?:[\s._-]*(?:e|ep|x)\d{1,4}(?!\d))+)(?:-(\d{1,3})(?![\dp]))?/i.exec(base);
  if (named) {
    const numbers = [...named[2].matchAll(/\d+/g)].map(Number);
    if (named[3]) numbers.push(Number(named[3]));
    return { at: named.index, season: Number(named[1]), episodes: range(numbers) };
  }
  const crossed = /(?:^|[^a-z0-9])(\d{1,2})x(\d{2,3})(?:-(?:\d{1,2}x)?(\d{2,3}))?(?!\d)/i.exec(base);
  if (crossed) return { at: crossed.index, season: Number(crossed[1]), episodes: range([Number(crossed[2]), ...(crossed[3] ? [Number(crossed[3])] : [])]) };
  if (season === null) return null;
  // Inside a "Season 1" folder the season is known, so "Episode 4" or "04 - Title" is enough.
  const loose = /(?:^|[^a-z])(?:episode|ep|e)[\s._-]*(\d{1,3})(?!\d)/i.exec(base) ?? /^(\d{1,3})(?=$|[\s._-])/.exec(base);
  return loose ? { at: loose.index, season, episodes: [Number(loose[1])] } : null;
}

/** "E01-E03" names the first and last episode in the file. */
function range(numbers: number[]) {
  const first = Math.min(...numbers);
  const last = Math.max(...numbers);
  return last - first > 50 ? [first] : Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

/**
 * @param relativePath the path inside the library folder, such as "Alien (1979)/Alien (1979).mkv"
 * @param kind what the folder holds. "mixed" decides by looking for season and episode numbers.
 */
export function parseMediaPath(relativePath: string, kind: "movie" | "tv" | "mixed"): ParsedMedia {
  const folders = path.dirname(relativePath).split(path.sep).filter((part) => part && part !== ".");
  const base = path.basename(relativePath, path.extname(relativePath));
  // The closest id wins, such as "[tmdbid-348]" or Radarr's "{tmdb-348}".
  const near = [base, ...folders.toReversed()];
  const id = (pattern: RegExp) => near.map((part) => pattern.exec(part)?.[1]).find(Boolean) ?? null;
  const tmdbId = Number(id(/[[{(]tmdb(?:id)?[-=](\d+)[\]})]/i)) || null;
  const imdbId = id(/[[{(]imdb(?:id)?[-=](tt\d+)[\]})]/i);

  if (kind !== "movie") {
    const seasonAt = folders.findLastIndex((folder) => seasonFolder.test(folder));
    const folderSeason = seasonAt >= 0 ? Number(seasonFolder.exec(folders[seasonAt])![1]) : folders.some((folder) => /^specials$/i.test(folder)) ? 0 : null;
    const episode = parseEpisode(base, folderSeason);
    if (episode || kind === "tv") {
      const titled = folders.filter((folder) => !seasonFolder.test(folder) && !/^specials$/i.test(folder));
      const prefix = episode ? parseTitle(base.slice(0, episode.at)) : null;
      const guesses = [
        ...(titled.length ? [parseTitle(cutSeason(titled.at(-1)!))] : []),
        ...(prefix ? [prefix] : []),
        ...(titled.length > 1 ? [parseTitle(cutSeason(titled[0]))] : []),
      ];
      return { mediaType: "tv", guesses: unique(guesses), tmdbId, imdbId, season: episode?.season ?? null, episodes: episode?.episodes ?? [] };
    }
  }

  const fromFile = parseTitle(base);
  const parent = folders.at(-1);
  const fromFolder = parent ? parseTitle(parent) : null;
  // A name with a year is the most reliable.
  const guesses = fromFolder && fromFolder.year && !fromFile.year ? [fromFolder, fromFile] : [fromFile, ...(fromFolder ? [fromFolder] : [])];
  return { mediaType: "movie", guesses: unique(guesses), tmdbId, imdbId, season: null, episodes: [] };
}

/** "Show.Name.S01.1080p" is a season pack: only the part before the season is the title. */
const cutSeason = (folder: string) => folder.replace(/[\s._-]+(?:s\d{1,2}|season[\s._-]*\d{1,2})(?=$|[^a-z0-9]).*$/i, "");

const unique = (guesses: Guess[]) =>
  guesses.filter((guess, index) => guess.title && guesses.findIndex((other) => other.title.toLowerCase() === guess.title.toLowerCase() && other.year === guess.year) === index);

export function parseQuality(name: string): string | null {
  const resolution = /(?:^|[^a-z0-9])(2160p|4k|uhd|1440p|1080[pi]|720p|576p|480p)(?=$|[^a-z0-9])/i.exec(name)?.[1].toLowerCase();
  if (!resolution) return null;
  return /^(2160p|4k|uhd)$/.test(resolution) ? "4K" : resolution;
}

/** Compares titles without accents, punctuation or case. */
export const plainTitle = (title: string) =>
  title.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/&/g, "and").replace(/[^\p{L}\p{N}]/gu, "");
