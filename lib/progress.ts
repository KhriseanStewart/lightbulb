// Server-only: what each person has watched, and what comes next.
import type { User } from "./accounts";
import { getSeason } from "./catalog";
import { all, one, run } from "./db";
import { AppError } from "./errors";
import { type OwnedFile, ownedFiles } from "./library";
import type { TitleRef } from "./movies";
import type { ContinueItem, Episode, UpNext, VideoRef, WatchTitle } from "./watch";

type Row = { season: number; episode: number; position: number; duration: number; watched: number; updatedAt: number };
type Part = { season: number; episode: number; file: OwnedFile };

/** What is on disk, in viewing order. Specials come last. */
export function inOrder(files: OwnedFile[]): Part[] {
  const parts = new Map<string, Part>();
  for (const file of files) for (const episode of file.episodes) {
    const key = `${file.season}-${episode}`;
    if (!parts.has(key)) parts.set(key, { season: file.season, episode, file });
  }
  return [...parts.values()].sort((a, b) => (a.season || Infinity) - (b.season || Infinity) || a.episode - b.episode || 0);
}

export async function ownedVideo(video: VideoRef) {
  const owned = await ownedFiles(video.mediaType, video.id);
  const parts = owned ? inOrder(owned.files) : [];
  const index = parts.findIndex((part) => part.season === video.season && part.episode === video.episode);
  if (!owned || index < 0) throw new AppError(video.mediaType === "movie" ? "This movie isn’t in the library" : "This episode isn’t in the library", 404);
  return { movie: owned.movie, parts, index, part: parts[index] };
}

const rowsFor = (user: User, { mediaType, id }: TitleRef) =>
  all<Row>("SELECT season, episode, position, duration, watched, updatedAt FROM progress WHERE userId = ? AND mediaType = ? AND tmdbId = ? ORDER BY updatedAt DESC", user.id, mediaType, id);
const same = (a: { season: number; episode: number }) => (b: { season: number; episode: number }) => a.season === b.season && a.episode === b.episode;

/** Carries on with the last thing watched, or the one after it. Null when everything has been seen. */
function upNext(parts: Part[], rows: Row[]): UpNext | null {
  const at = ({ season, episode }: Part): UpNext => {
    const row = rows.find(same({ season, episode }));
    return { season, episode, position: row?.position ?? 0, duration: row?.duration ?? 0 };
  };
  const last = rows.find((row) => parts.some(same(row)));
  if (!last) return parts[0] ? at(parts[0]) : null;
  const index = parts.findIndex(same(last));
  if (!last.watched) return at(parts[index]);
  const next = parts.slice(index + 1).find((part) => part.file !== parts[index].file && !rows.find(same(part))?.watched);
  return next ? at(next) : null;
}

export async function getWatchTitle(user: User, title: TitleRef): Promise<WatchTitle | null> {
  const owned = await ownedFiles(title.mediaType, title.id);
  const parts = owned ? inOrder(owned.files) : [];
  if (!parts.length) return null;
  const rows = rowsFor(user, title);
  const seasons = title.mediaType === "tv" ? [...new Set(parts.map((part) => part.season))] : [];
  // Without the names, the episodes can still be played.
  const names = new Map(await Promise.all(seasons.map(async (season) => [season, await getSeason(title.id, season).catch(() => null)] as const)));
  const episodes = parts.map(({ season, episode }): Episode => {
    const row = rows.find(same({ season, episode }));
    const about = names.get(season)?.get(episode);
    return { season, episode, name: about?.name ?? null, overview: about?.overview ?? "", stillPath: about?.stillPath ?? null, runtime: about?.runtime ?? null, position: row?.position ?? 0, duration: row?.duration ?? 0, watched: Boolean(row?.watched) };
  });
  return { episodes, next: upNext(parts, rows) ?? { season: parts[0].season, episode: parts[0].episode, position: 0, duration: 0 } };
}

export async function getContinue(user: User): Promise<ContinueItem[]> {
  const recent = all<{ mediaType: "movie" | "tv"; id: number }>("SELECT mediaType, tmdbId AS id FROM progress WHERE userId = ? GROUP BY mediaType, tmdbId ORDER BY MAX(updatedAt) DESC LIMIT 30", user.id);
  const items = await Promise.all(recent.map(async (title): Promise<ContinueItem | null> => {
    const owned = await ownedFiles(title.mediaType, title.id);
    const next = owned && upNext(inOrder(owned.files), rowsFor(user, title));
    return owned && next ? { ...next, movie: owned.movie } : null;
  }));
  return items.filter((item) => item !== null).slice(0, 20);
}

export const positionOf = (user: User, { mediaType, id, season, episode }: VideoRef) =>
  one<{ position: number }>("SELECT position FROM progress WHERE userId = ? AND mediaType = ? AND tmdbId = ? AND season = ? AND episode = ?", user.id, mediaType, id, season, episode)?.position ?? 0;

/** Saves where someone is. The last tenth is usually credits, so that counts as watched. */
export function saveProgress(user: User, { mediaType, id, season, episode }: VideoRef, input: Record<string, unknown>) {
  const number = (value: unknown) => {
    const result = Number(value ?? 0);
    if (!Number.isFinite(result) || result < 0 || result > 1e6) throw new AppError("The position is not valid");
    return result;
  };
  const duration = number(input.duration);
  const position = number(input.position);
  const watched = typeof input.watched === "boolean" ? input.watched : duration > 0 && position >= duration * 0.9;
  run(
    `INSERT INTO progress (userId, mediaType, tmdbId, season, episode, position, duration, watched, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT DO UPDATE SET position = excluded.position, duration = CASE WHEN excluded.duration > 0 THEN excluded.duration ELSE duration END, watched = excluded.watched, updatedAt = excluded.updatedAt`,
    user.id, mediaType, id, season, episode, watched ? 0 : position, duration, watched ? 1 : 0, Date.now(),
  );
}
