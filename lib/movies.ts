// Shapes shared by the server and the browser. No secrets in here.
/** A movie or a TV show. TMDb numbers them separately, so an id is only unique within its type. */
export type Movie = {
  id: number;
  mediaType: "movie" | "tv";
  title: string;
  releaseDate: string | null;
  overview: string;
  status: number;
  /** null means we have not checked the user's library. */
  owned: boolean | null;
  posterPath: string | null;
  backdropPath: string | null;
  rating: number | null;
};

export type MovieDetails = Movie & {
  runtime: number | null;
  seasons: number | null;
  genres: string[];
  cast: string[];
  /** The director of a movie, or the creators of a show. */
  director: string | null;
  certification: string | null;
  trailerKey: string | null;
  similar: Movie[];
};

export type Catalog = {
  page: number;
  totalPages: number;
  totalResults: number;
  results: Movie[];
};

export type Row = { title: string; mediaType: Movie["mediaType"]; movies: Movie[] };
/** `shows` is the poster deck. `featured` is TMDb's ten trending movies, in order. */
export type HomeData = { shows: Movie[]; featured: Movie[]; rows: Row[] };

/** Enough to say which title is meant. */
export type TitleRef = Pick<Movie, "mediaType" | "id">;
/** The address of a title, such as /movies/603-the-matrix. Only the number counts; the words are for people. */
export function titlePath({ mediaType, id, title }: TitleRef & { title: string }) {
  const words = title.normalize("NFKD").replace(/[\u0300-\u036f'’]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60).replace(/^-|-$/g, "");
  return `/${mediaType === "tv" ? "shows" : "movies"}/${id}${words && `-${words}`}`;
}
export function titleFromPath(path: string): TitleRef | null {
  const match = /^\/(movies|shows)\/([1-9]\d{0,9})(?:-[^/]*)?$/.exec(path);
  return match && { mediaType: match[1] === "shows" ? "tv" : "movie", id: Number(match[2]) };
}

export const imageUrl = (path: string, size: string) => `https://image.tmdb.org/t/p/${size}${path}`;

export type ServiceStatus = { name: string; role: string; address: string; running: boolean; responseMs: number | null };
export type SystemStatus = {
  services: ServiceStatus[];
  /** Sizes are in bytes. */
  storage: { free: number; total: number; isMediaFolder: boolean } | null;
  server: { version: string; node: string; platform: string; uptimeSeconds: number };
};

export type FolderKind = "movie" | "tv" | "mixed";
export type LibraryTitle = {
  movie: Movie;
  addedAt: number;
  files: { name: string; size: number | null; quality: string | null }[];
  /** Episodes on disk, by season. Empty for movies. */
  seasons: { season: number; episodes: number }[];
};
export type LibraryStatus = {
  /** Goes up whenever anything below changes. */
  version: number;
  scanning: { done: number; total: number } | null;
  lastScan: number | null;
  hasFolders: boolean;
  /** Empty for everyone but admins, as is `unmatched`. */
  folders: { path: string; kind: FolderKind; files: number; error: string | null }[];
  /** Newest first. */
  titles: LibraryTitle[];
  unmatched: { path: string; name: string; folder: string; mediaType: Movie["mediaType"]; reason: "unknown" | "offline" }[];
};
export type FolderListing = { path: string; parent: string | null; folders: { name: string; path: string }[]; places: { name: string; path: string }[] };
