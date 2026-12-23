// Account, request and review shapes shared by the server and the browser.
import type { Movie } from "./movies";

export const APP_NAME = "LightBlub";

/** Weakest first. Each role can do everything the ones before it can. */
export const roles = [
  { value: "member", label: "Member", description: "Browses, requests and reviews" },
  { value: "moderator", label: "Moderator", description: "Also views all requests and removes reviews" },
  { value: "admin", label: "Admin", description: "Approves requests and manages people, folders and connections" },
] as const;
export type Role = (typeof roles)[number]["value"];
export const can = (role: Role, needed: Role) => roles.findIndex((item) => item.value === role) >= roles.findIndex((item) => item.value === needed);

export const colorNames = ["Mist", "Amber", "Coral", "Rose", "Violet", "Sky", "Mint"] as const;
export const startViewNames = ["home", "movie", "tv", "list"] as const;
/** The address of each start page. */
export const startPaths = { home: "/home", movie: "/movies", tv: "/shows", list: "/my-list" } as const;
export type User = {
  temporary?: number;
  id: number;
  username: string;
  name: string;
  role: Role;
  color: (typeof colorNames)[number];
  startView: (typeof startViewNames)[number];
  createdAt: number;
};

export const MIN_PASSWORD = 8;

/** "sending" lasts only while the request is handed to Radarr or Sonarr. */
export type RequestStatus = "pending" | "sending" | "approved" | "available" | "declined" | "failed";
export type MediaRequest = {
  id: number;
  mediaType: Movie["mediaType"];
  tmdbId: number;
  movie: Movie;
  /** Empty for movies. */
  seasons: number[];
  status: RequestStatus;
  error: string | null;
  /** Percent downloaded, while it is downloading. */
  progress: number | null;
  transfer: "Downloading" | "Paused" | "Queued" | "Importing" | "Needs attention" | null;
  /** Such as "3 of 10 episodes". */
  detail: string | null;
  createdAt: number;
  user: { id: number; name: string; color: User["color"] };
};

export type Review = {
  id: number;
  /** 1 to 5 stars. */
  rating: number;
  text: string;
  updatedAt: number;
  user: { id: number; name: string; color: User["color"] };
};
/** What the people on this server have done with one title. */
export type TitleActivity = { requests: Pick<MediaRequest, "id" | "seasons" | "status" | "progress" | "detail" | "transfer">[]; reviews: Review[] };

export type ServiceName = "radarr" | "sonarr";
export type ConnectionOptions = { profiles: { id: number; name: string }[]; folders: string[] };
export type Connection = {
  service: ServiceName;
  /** The API key itself never leaves the server. */
  saved: { url: string; profileId: number; folder: string } | null;
  suggestedUrl: string;
};
