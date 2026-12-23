// Shapes for watching videos, shared by the server and the browser.
import { type Movie, type TitleRef, titlePath } from "./movies";

/** A movie, or one episode of a show. Movies have season 0 and episode 0. */
export type VideoRef = TitleRef & { season: number; episode: number };
export type Episode = {
  season: number;
  episode: number;
  name: string | null;
  overview: string;
  stillPath: string | null;
  runtime: number | null;
  /** Where the person stopped, in seconds. */
  position: number;
  duration: number;
  watched: boolean;
};
export type UpNext = { season: number; episode: number; position: number; duration: number };
/** Everything on the server for one title, and what to play first. */
export type WatchTitle = { episodes: Episode[]; next: UpNext };
export type ContinueItem = UpNext & { movie: Movie };

/** "copy" repackages the video without changing it. "convert" makes a version every browser can play. */
export type StreamMode = "copy" | "convert";
export type PlayInfo = {
  chapters: {start:number;end:number;name:string}[];
  title: string;
  /** Such as "S2 E10: hidden-process". Null for movies. */
  episodeName: string | null;
  duration: number;
  position: number;
  /** The type of the file as it is, and of its video alone. Null when no browser plays it. */
  directType: string | null;
  videoType: string | null;
  height: number;
  audio: { track: number; label: string }[];
  subtitles: { track: string; label: string }[];
  previous: { season: number; episode: number } | null;
  next: { season: number; episode: number; name: string | null } | null;
};
export type StreamStart = { stream: string; url: string; /** Where in the video the stream begins, in seconds. */ offset: number };

export const episodeCode = ({ season, episode }: { season: number; episode: number }) => (season ? `S${season} E${episode}` : `Special ${episode}`);
export const watchPath = (movie: TitleRef & { title: string }, { season, episode }: { season: number; episode: number }) =>
  `/watch${titlePath(movie)}${movie.mediaType === "tv" ? `/s${season}e${episode}` : ""}`;
/** The start of the addresses the player calls. */
export const watchApi = ({ mediaType, id }: TitleRef) => `/api/watch/${mediaType}/${id}`;
