// Server-only: requests and reviews.
import { type MediaRequest, type RequestStatus, type Review, type TitleActivity, type User, can } from "./accounts";
import { ServiceError, getProgress, sendMovie, sendShow } from "./arr";
import { getShow, getTitle } from "./catalog";
import { all, one, run } from "./db";
import { AppError } from "./errors";
import { ownsMovie } from "./library";
import type { Movie } from "./movies";

type RequestRow = {
  id: number; userId: number; mediaType: Movie["mediaType"]; tmdbId: number; movie: string; seasons: string;
  status: RequestStatus; error: string | null; externalId: number | null; createdAt: number; name: string; color: User["color"];
};
const select = "SELECT requests.*, users.name, users.color FROM requests JOIN users ON users.id = requests.userId";
const setStatus = (id: number, status: RequestStatus, error: string | null = null) => run("UPDATE requests SET status = ?, error = ? WHERE id = ?", status, error, id);
const find = (id: number) => {
  const row = Number.isInteger(id) ? one<RequestRow>(`${select} WHERE requests.id = ?`, id) : undefined;
  if (!row) throw new AppError("That request no longer exists", 404);
  return row;
};

/** Adds the live state from Radarr or Sonarr, and notes when a request is finished. */
async function complete(row: RequestRow): Promise<MediaRequest> {
  const seasons = JSON.parse(row.seasons) as number[];
  let { status, error } = row;
  let transfer: MediaRequest["transfer"] = null;
  let progress: number | null = null;
  let detail: string | null = null;
  if (["pending", "approved", "failed"].includes(status) && row.mediaType === "movie" && ownsMovie(row.tmdbId)) {
    status = "available";
    error = null;
    setStatus(row.id, status);
  }
  if (status === "approved" && row.externalId) {
    try {
      const live = await getProgress(row.mediaType, row.externalId, seasons);
      transfer = live.transfer;
      progress = live.percent;
      detail = live.detail;
      if (live.done) {
        status = "available";
        setStatus(row.id, status);
      }
    } catch (reason) {
      if (reason instanceof ServiceError && reason.serviceStatus === 404) {
        status = "failed";
        error = `It was removed from ${row.mediaType === "movie" ? "Radarr" : "Sonarr"}`;
        setStatus(row.id, status, error);
      } else detail = "Progress unavailable right now";
    }
  }
  return {
    id: row.id, mediaType: row.mediaType, tmdbId: row.tmdbId, movie: JSON.parse(row.movie), seasons, status, error, progress, transfer, detail,
    createdAt: row.createdAt, user: { id: row.userId, name: row.name, color: row.color },
  };
}

export async function checkDownloads() {
  const rows = all<RequestRow>(`${select} WHERE requests.status='approved'`);
  for (const row of rows) await complete(row);
}

/** Moderators see everyone's requests, members see their own. */
export const listRequests = (user: User) =>
  Promise.all((can(user.role, "moderator") ? all<RequestRow>(`${select} ORDER BY requests.id DESC LIMIT 300`) : all<RequestRow>(`${select} WHERE userId = ? ORDER BY requests.id DESC LIMIT 300`, user.id)).map(complete));

const waiting = new Set<string>();

export async function addRequest(user: User, mediaType: Movie["mediaType"], tmdbId: number, input: unknown): Promise<MediaRequest> {
  // Two quick clicks must not make two requests.
  const key = `${mediaType}-${tmdbId}`;
  if (waiting.has(key)) throw new AppError("This is already being requested", 409);
  waiting.add(key);
  let id: number;
  try {
    let movie: Movie;
    let seasons: number[] = [];
    const active = all<{ seasons: string }>("SELECT seasons FROM requests WHERE mediaType = ? AND tmdbId = ? AND status NOT IN ('declined', 'failed')", mediaType, tmdbId);
    if (mediaType === "tv") {
      const show = await getShow(tmdbId);
      const taken = new Set(active.flatMap((row) => JSON.parse(row.seasons) as number[]));
      const wanted = Array.isArray(input) ? [...new Set(input)].filter((season): season is number => Number.isInteger(season) && season >= 1 && season <= (show.seasons ?? 0)) : [];
      if (!wanted.length) throw new AppError("Choose at least one season");
      seasons = wanted.filter((season) => !taken.has(season)).sort((a, b) => a - b);
      if (!seasons.length) throw new AppError("Those seasons were already requested", 409);
      movie = await getTitle("tv", tmdbId);
    } else {
      if (active.length) throw new AppError("This movie was already requested", 409);
      if (ownsMovie(tmdbId)) throw new AppError("This movie is already in the library", 409);
      movie = await getTitle("movie", tmdbId);
    }
    const result = run("INSERT INTO requests (userId, mediaType, tmdbId, movie, seasons, status, createdAt) VALUES (?, ?, ?, ?, ?, 'pending', ?)", user.id, mediaType, tmdbId, JSON.stringify(movie), JSON.stringify(seasons), Date.now());
    id = Number(result.lastInsertRowid);
  } finally {
    waiting.delete(key);
  }
  // People who may approve requests do not have to approve their own.
  if (can(user.role, "admin")) await approve(id).catch((error) => { if (!(error instanceof AppError)) throw error; });
  return complete(find(id));
}

export async function approve(id: number): Promise<MediaRequest> {
  // Claiming it first means two admins cannot send it twice.
  if (!run("UPDATE requests SET status = 'sending', error = NULL WHERE id = ? AND status IN ('pending', 'failed', 'declined')", id).changes) {
    find(id);
    throw new AppError("Someone already handled this request", 409);
  }
  const row = find(id);
  try {
    const externalId = row.mediaType === "movie" ? await sendMovie(row.tmdbId) : await sendShow(row.tmdbId, JSON.parse(row.seasons));
    run("UPDATE requests SET status = 'approved', externalId = ? WHERE id = ?", externalId, id);
  } catch (error) {
    const message = error instanceof AppError ? error.message : "Something went wrong while sending this";
    setStatus(id, "failed", message);
    if (error instanceof AppError) throw error;
    console.error(error);
    throw new AppError(message, 500);
  }
  return complete(find(id));
}

export function decline(id: number) {
  if (run("UPDATE requests SET status = 'declined', error = NULL WHERE id = ? AND status IN ('pending', 'failed')", id).changes) return complete(find(id));
  find(id);
  throw new AppError("Someone already handled this request", 409);
}

/** Members can take back their own request until it is approved. This never deletes files. */
export function removeRequest(user: User, id: number) {
  const row = find(id);
  const allowed = can(user.role, "admin") ? row.status !== "sending" : row.userId === user.id && row.status === "pending";
  if (!allowed) throw new AppError("This request can’t be removed", 403);
  run("DELETE FROM requests WHERE id = ?", id);
}

type ReviewRow = Omit<Review, "user"> & { userId: number; name: string; color: User["color"] };

export async function getActivity(mediaType: Movie["mediaType"], tmdbId: number): Promise<TitleActivity> {
  const [requests, reviews] = [
    all<RequestRow>(`${select} WHERE mediaType = ? AND tmdbId = ? AND status <> 'declined' ORDER BY requests.id`, mediaType, tmdbId),
    all<ReviewRow>("SELECT reviews.id, rating, text, updatedAt, userId, name, color FROM reviews JOIN users ON users.id = userId WHERE mediaType = ? AND tmdbId = ? ORDER BY updatedAt DESC", mediaType, tmdbId),
  ];
  const live = await Promise.all(requests.map(complete));
  return {
    requests: live.map(({ id, seasons, status, progress, transfer, detail }) => ({ id, seasons, status, progress, transfer, detail })),
    reviews: reviews.map(({ userId, name, color, ...review }) => ({ ...review, user: { id: userId, name, color } })),
  };
}

export function saveReview(user: User, mediaType: Movie["mediaType"], tmdbId: number, rating: unknown, text: string) {
  if (!Number.isInteger(rating) || Number(rating) < 1 || Number(rating) > 5) throw new AppError("Choose from 1 to 5 stars");
  run(
    "INSERT INTO reviews (userId, mediaType, tmdbId, rating, text, updatedAt) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (userId, mediaType, tmdbId) DO UPDATE SET rating = excluded.rating, text = excluded.text, updatedAt = excluded.updatedAt",
    user.id, mediaType, tmdbId, Number(rating), text, Date.now(),
  );
}

export function removeReview(user: User, id: number) {
  const review = Number.isInteger(id) ? one<{ userId: number }>("SELECT userId FROM reviews WHERE id = ?", id) : undefined;
  if (!review) throw new AppError("That review no longer exists", 404);
  if (review.userId !== user.id && !can(user.role, "moderator")) throw new AppError("You can only remove your own review", 403);
  run("DELETE FROM reviews WHERE id = ?", id);
}

export const getList = (user: User) => all<{ movie: string }>("SELECT movie FROM lists WHERE userId = ? ORDER BY addedAt DESC", user.id).map((row) => JSON.parse(row.movie) as Movie);

export async function setListed(user: User, mediaType: Movie["mediaType"], tmdbId: number, listed: boolean) {
  if (listed) run("INSERT OR IGNORE INTO lists (userId, mediaType, tmdbId, movie, addedAt) VALUES (?, ?, ?, ?, ?)", user.id, mediaType, tmdbId, JSON.stringify(await getTitle(mediaType, tmdbId)), Date.now());
  else run("DELETE FROM lists WHERE userId = ? AND mediaType = ? AND tmdbId = ?", user.id, mediaType, tmdbId);
}
export const clearList = (user: User) => run("DELETE FROM lists WHERE userId = ?", user.id);
