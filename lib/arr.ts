// Server-only: talks to Radarr (movies) and Sonarr (shows). Both use the same v3 API style.
import type { Connection, ConnectionOptions, ServiceName } from "./accounts";
import { getTvdbId } from "./catalog";
import { getSetting, removeSetting, saveSetting } from "./db";
import { AppError } from "./errors";

type Saved = { url: string; apiKey: string; profileId: number; folder: string };
const label = { radarr: "Radarr", sonarr: "Sonarr" } as const;
const suggested = { radarr: process.env.RADARR_URL || "http://localhost:7878", sonarr: process.env.SONARR_URL || "http://localhost:8989" };
const saved = (service: ServiceName) => getSetting<Saved>(`service:${service}`);

export class ServiceError extends AppError {
  constructor(message: string, readonly serviceStatus = 0) {
    super(message, 502);
  }
}

async function call<T>(service: ServiceName, connection: Pick<Saved, "url" | "apiKey">, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const name = label[service];
  let response: Response;
  try {
    response = await fetch(`${connection.url}/api/v3${path}`, {
      method: init.method ?? "GET",
      headers: { "X-Api-Key": connection.apiKey, Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new ServiceError(`${name} did not answer at ${connection.url}`);
  }
  if (response.status === 401 || response.status === 403) throw new ServiceError(`${name} did not accept the API key`, response.status);
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = Array.isArray(body) ? body.map((item) => item.errorMessage).filter(Boolean).join(". ") : body?.message;
    throw new ServiceError(detail ? `${name}: ${String(detail).slice(0, 300)}` : `${name} returned an error (${response.status})`, response.status);
  }
  if (body === null && init.method === "DELETE") return undefined as T;
  if (body === null) throw new ServiceError(`That address answered, but it is not ${name}`);
  return body as T;
}

function connected(service: ServiceName): Saved {
  const connection = saved(service);
  if (!connection) throw new AppError(`${label[service]} isn’t connected yet. An admin can add it on the Dashboard`, 409);
  return connection;
}

export function getConnections(): Connection[] {
  return (["radarr", "sonarr"] as const).map((service) => {
    const found = saved(service);
    return { service, suggestedUrl: suggested[service], saved: found && { url: found.url, profileId: found.profileId, folder: found.folder } };
  });
}

function readAddress(service: ServiceName, input: Record<string, unknown>) {
  const typed = String(input.url ?? "").trim().replace(/\/+$/, "");
  const url = /^https?:\/\//i.test(typed) ? typed : `http://${typed}`;
  if (!typed || !URL.canParse(url)) throw new AppError(`Enter the address of ${label[service]}`);
  // Leaving the key blank keeps the saved one, but only for the same address.
  const old = saved(service);
  const apiKey = String(input.apiKey ?? "").trim() || (old?.url === url ? old.apiKey : "");
  if (!apiKey) throw new AppError(`Enter the API key from ${label[service]}`);
  return { url, apiKey };
}

/** Checks the address and key, and lists what can be chosen. */
export async function testConnection(service: ServiceName, input: Record<string, unknown>): Promise<ConnectionOptions> {
  const address = readAddress(service, input);
  const status = await call<{ appName?: string }>(service, address, "/system/status");
  if (status.appName !== label[service]) throw new AppError(`That address is ${status.appName ?? "another app"}, not ${label[service]}`);
  const [profiles, folders] = await Promise.all([
    call<{ id: number; name: string }[]>(service, address, "/qualityprofile"),
    call<{ path: string }[]>(service, address, "/rootfolder"),
  ]);
  return { profiles: profiles.map(({ id, name }) => ({ id, name })), folders: folders.map((folder) => folder.path) };
}

export async function saveConnection(service: ServiceName, input: Record<string, unknown>) {
  const address = readAddress(service, input);
  const options = await testConnection(service, input);
  const profileId = Number(input.profileId);
  const folder = String(input.folder ?? "");
  if (!options.profiles.some((profile) => profile.id === profileId)) throw new AppError("Choose a quality");
  if (!options.folders.includes(folder)) throw new AppError("Choose a folder");
  saveSetting(`service:${service}`, { ...address, profileId, folder } satisfies Saved);
}
export const removeConnection = (service: ServiceName) => removeSetting(`service:${service}`);

export const serviceUrl = (service: ServiceName) => saved(service)?.url ?? suggested[service];
/** Whether the saved connection works right now. */
export async function pingService(service: ServiceName): Promise<boolean> {
  const connection = saved(service);
  if (!connection) return false;
  return call(service, connection, "/system/status").then(() => true, () => false);
}

type ArrMovie = { id?: number; hasFile?: boolean; monitored: boolean; title: string } & Record<string, unknown>;
type ArrSeason = { seasonNumber: number; monitored: boolean; statistics?: { episodeFileCount: number; episodeCount: number; totalEpisodeCount: number } };
type ArrSeries = { id?: number; monitored: boolean; seasons: ArrSeason[] } & Record<string, unknown>;

/** Adds a movie to Radarr and starts looking for it. Returns Radarr's own id. */
export async function sendMovie(tmdbId: number): Promise<number> {
  const connection = connected("radarr");
  const send = <T>(path: string, init?: Parameters<typeof call>[3]) => call<T>("radarr", connection, path, init);
  const [existing] = await send<ArrMovie[]>(`/movie?tmdbId=${tmdbId}`);
  if (existing?.id) {
    if (!existing.monitored) await send(`/movie/${existing.id}`, { method: "PUT", body: { ...existing, monitored: true } });
    if (!existing.hasFile) await send("/command", { method: "POST", body: { name: "MoviesSearch", movieIds: [existing.id] } });
    return existing.id;
  }
  const found = await send<ArrMovie>(`/movie/lookup/tmdb?tmdbId=${tmdbId}`);
  const added = await send<ArrMovie>("/movie", {
    method: "POST",
    body: { ...found, id: 0, tmdbId, qualityProfileId: connection.profileId, rootFolderPath: connection.folder, monitored: true, minimumAvailability: "released", addOptions: { searchForMovie: true } },
  });
  return added.id!;
}

/** Adds the chosen seasons to Sonarr and starts looking for them. Returns Sonarr's own id. */
export async function sendShow(tmdbId: number, seasons: number[]): Promise<number> {
  const connection = connected("sonarr");
  const send = <T>(path: string, init?: Parameters<typeof call>[3]) => call<T>("sonarr", connection, path, init);
  const tvdbId = await getTvdbId(tmdbId);
  if (!tvdbId) throw new AppError("This show has no TheTVDB entry, so Sonarr can’t find it", 409);
  const [existing] = await send<ArrSeries[]>(`/series?tvdbId=${tvdbId}`);
  if (existing?.id) {
    const series = { ...existing, monitored: true, seasons: existing.seasons.map((season) => (seasons.includes(season.seasonNumber) ? { ...season, monitored: true } : season)) };
    await send(`/series/${existing.id}`, { method: "PUT", body: series });
    // Turning on a season does not turn on episodes that were switched off one by one.
    const episodes = await send<{ id: number; seasonNumber: number; monitored: boolean }[]>(`/episode?seriesId=${existing.id}`);
    const off = episodes.filter((episode) => seasons.includes(episode.seasonNumber) && !episode.monitored).map((episode) => episode.id);
    if (off.length) await send("/episode/monitor", { method: "PUT", body: { episodeIds: off, monitored: true } });
    for (const seasonNumber of seasons) await send("/command", { method: "POST", body: { name: "SeasonSearch", seriesId: existing.id, seasonNumber } });
    return existing.id;
  }
  const [found] = await send<ArrSeries[]>(`/series/lookup?term=${encodeURIComponent(`tvdb:${tvdbId}`)}`);
  if (!found) throw new AppError("Sonarr could not find this show", 404);
  const added = await send<ArrSeries>("/series", {
    method: "POST",
    body: {
      ...found, id: 0, tvdbId, qualityProfileId: connection.profileId, languageProfileId: 1, rootFolderPath: connection.folder, monitored: true, seasonFolder: true,
      seasons: found.seasons.map((season) => ({ ...season, monitored: seasons.includes(season.seasonNumber) })),
      addOptions: { ignoreEpisodesWithFiles: true, searchForMissingEpisodes: true },
    },
  });
  return added.id!;
}

type QueueItem = { downloadId?: string; status?: string; trackedDownloadStatus?: string; movieId?: number; seriesId?: number; seasonNumber?: number; size: number; sizeleft: number };
export type Progress = { transfer: import("./accounts").MediaRequest["transfer"]; done: boolean; percent: number | null; detail: string | null };

const cache = new Map<string, { at: number; value: Promise<unknown> }>();
/** Several people may have the page open, so ask each service at most every ten seconds. */
function cached<T>(service: ServiceName, path: string): Promise<T> {
  const connection = connected(service);
  const key = `${service} ${connection.url} ${path}`;
  const found = cache.get(key);
  if (found && Date.now() - found.at < 10_000) return found.value as Promise<T>;
  if (cache.size > 500) cache.clear();
  const value = call<T>(service, connection, path);
  value.catch(() => {});
  cache.set(key, { at: Date.now(), value });
  return value;
}

export async function getProgress(mediaType: "movie" | "tv", externalId: number, seasons: number[]): Promise<Progress> {
  const service = mediaType === "movie" ? "radarr" : "sonarr";
  const [item, queue] = await Promise.all([
    cached<ArrMovie | ArrSeries>(service, `/${mediaType === "movie" ? "movie" : "series"}/${externalId}`),
    cached<{ records: QueueItem[] }>(service, "/queue?page=1&pageSize=500"),
  ]);
  const matching = queue.records.filter((record) => mediaType === "movie"
    ? record.movieId === externalId
    : record.seriesId === externalId && seasons.includes(record.seasonNumber ?? -1));
  // Sonarr repeats the same season pack for every episode in it.
  const active = [...new Map(matching.map((row, index) => [row.downloadId || index, row])).values()];
  const size = active.reduce((sum, row) => sum + row.size, 0);
  const left = active.reduce((sum, row) => sum + row.sizeleft, 0);
  const percent = size > 0 && Number.isFinite(left)
    ? Math.max(0, Math.min(left > 0 ? 99 : 100, Math.round((1 - left / size) * 100))) : null;
  const transfer: Progress["transfer"] = !active.length ? null
    : active.some(row => row.status === "downloading" && row.sizeleft > 0) ? "Downloading"
    : matching.some(row => row.status === "failed" || ["warning", "error"].includes(row.trackedDownloadStatus ?? "")) ? "Needs attention"
    : active.some(row => row.status === "paused") ? "Paused"
    : active.every(row => row.status === "completed" || (row.size > 0 && row.sizeleft === 0)) ? "Importing"
    : active.some(row => row.status === "downloading") ? "Downloading" : "Queued";
  if (mediaType === "movie") return { done: Boolean((item as ArrMovie).hasFile), percent, transfer, detail: null };
  const wanted = (item as ArrSeries).seasons.filter(season => seasons.includes(season.seasonNumber));
  const files = wanted.reduce((sum, season) => sum + (season.statistics?.episodeFileCount ?? 0), 0);
  const total = wanted.reduce((sum, season) => sum + (season.statistics?.totalEpisodeCount ?? 0), 0);
  const done = wanted.length === seasons.length && wanted.every(({ statistics: stats }) =>
    stats && stats.totalEpisodeCount > 0 && stats.episodeFileCount >= stats.totalEpisodeCount);
  return { done, percent, transfer, detail: total ? `${files} of ${total} episodes downloaded` : null };
}

type SonarrEpisode={id:number;episodeNumber:number;seasonNumber:number;title:string;hasFile:boolean;airDateUtc?:string;series?:{title:string}};
export async function upcoming(){
 const day=(n:number)=>new Date(Date.now()+86400000*n).toISOString().slice(0,10);
 const episodes=await cached<SonarrEpisode[]>("sonarr",`/calendar?start=${day(0)}&end=${day(30)}&includeSeries=true`);
 return episodes.filter(e=>e.airDateUtc && Date.parse(e.airDateUtc)>Date.now()).map(e=>({date:e.airDateUtc!,title:e.series?.title,episode:`S${e.seasonNumber} E${e.episodeNumber} · ${e.title}`})).sort((a,b)=>a.date.localeCompare(b.date));
}
type Transfer=QueueItem & {id:number;episodeId?:number;title:string};
export async function episodeStates(id:number,seasons:number[]){
 const [episodes,queue]=await Promise.all([cached<SonarrEpisode[]>("sonarr","/episode?seriesId="+id),cached<{records:Transfer[]}>("sonarr","/queue?page=1&pageSize=500")]);
 return episodes.filter(e=>seasons.includes(e.seasonNumber)).map(e=>{
 const q=queue.records.find(r=>r.seriesId===id&&r.episodeId===e.id);
 return {code:`S${e.seasonNumber} E${e.episodeNumber}`,title:e.title,state:e.hasFile?"Downloaded":q?q.status==="completed"?"Importing":q.status==="downloading"&&q.size>0?`Downloading · ${Math.floor(100*(1-q.sizeleft/q.size))}%`:q.status||"Queued":e.airDateUtc&&Date.parse(e.airDateUtc)>Date.now()?"Upcoming":"Waiting"};
 });
}
export async function transfers(service:ServiceName){
 const q=await call<{records:Transfer[]}>(service,connected(service),"/queue?page=1&pageSize=500");
 return [...new Map(q.records.map(r=>[r.downloadId||r.id,r])).values()];
}
export async function cancelTransfer(service:ServiceName,id:number){
 await call(service,connected(service),`/queue/${id}?removeFromClient=true&blocklist=false&skipRedownload=true`,{method:"DELETE"});
}
