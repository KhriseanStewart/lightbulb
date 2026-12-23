// Server-only: talks to TMDb.
import { AppError } from "./errors";
import type { Catalog, HomeData, Movie, MovieDetails, Row } from "./movies";
import { type Filters, type GenreTile, type Related, type SearchResult, eras, genres, matchGenre } from "./search";
import { type Guess, type ParsedMedia, plainTitle } from "./media-names";
import { getTmdbToken } from "./tmdb-token";

export class CatalogError extends AppError {
  constructor(message: string, status = 502) {
    super(message, status);
  }
}

type TmdbMovie = {
  id: number;
  title: string;
  original_title?: string;
  release_date?: string | null;
  overview?: string | null;
  poster_path?: string | null;
  backdrop_path?: string | null;
  vote_average?: number;
  vote_count?: number;
  softcore?: boolean;
  genre_ids?: number[];
};
type TmdbShow = Omit<TmdbMovie, "title" | "original_title" | "release_date"> & { name: string; original_name?: string; origin_country?: string[]; first_air_date?: string | null };
type TmdbPage = { page: number; total_pages: number; total_results: number; results: TmdbMovie[] };
type TmdbDetails = TmdbMovie & {
  runtime?: number | null;
  genres?: { name: string }[];
  credits?: { cast?: { name: string }[]; crew?: { name: string; job: string }[] };
  videos?: { results?: { site: string; type: string; key: string; official: boolean }[] };
  release_dates?: { results?: { iso_3166_1: string; release_dates: { certification: string }[] }[] };
  recommendations?: TmdbPage;
};
type TmdbShowDetails = TmdbShow & Pick<TmdbDetails, "genres" | "credits" | "videos"> & {
  number_of_seasons?: number;
  created_by?: { name: string }[];
  content_ratings?: { results?: { iso_3166_1: string; rating: string }[] };
  recommendations?: { results?: TmdbShow[] };
};

async function tmdb<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const token = getTmdbToken();
  if (!token) throw new CatalogError("No TMDb key is set", 503);
  const url = new URL(`https://api.themoviedb.org/3${path}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new CatalogError("Could not reach TMDb");
  }
  if (response.status === 404) throw new CatalogError("Title not found", 404);
  if (!response.ok) throw new CatalogError(`TMDb returned ${response.status}`);
  try {
    return (await response.json()) as T;
  } catch {
    throw new CatalogError("Could not read TMDb's movie data");
  }
}

// TMDb does not know what is in this user's media library.
const toMovie = (movie: TmdbMovie): Movie => ({
  id: movie.id,
  mediaType: "movie",
  title: movie.title,
  releaseDate: movie.release_date || null,
  overview: movie.overview ?? "",
  status: 0,
  owned: null,
  posterPath: movie.poster_path ?? null,
  backdropPath: movie.backdrop_path ?? null,
  rating: movie.vote_count ? (movie.vote_average ?? null) : null,
});

const toMovies = (page?: TmdbPage) =>
  (page?.results ?? []).filter((movie) => movie.id && movie.title && !movie.softcore).map(toMovie);

const toShow = (show: TmdbShow): Movie => ({
  ...toMovie({ ...show, title: show.name, release_date: show.first_air_date }),
  mediaType: "tv",
});

const toShows = (shows: TmdbShow[] = []) =>
  shows
    .filter((show) => show.id && show.name && show.poster_path && !show.softcore)
    .map(toShow);

function trailerKey(videos: TmdbDetails["videos"]) {
  const trailers = (videos?.results ?? []).filter((video) => video.site === "YouTube" && video.type === "Trailer");
  return (trailers.find((video) => video.official) ?? trailers[0])?.key ?? null;
}

export async function getMovies(query: string, page: number): Promise<Catalog> {
  const params: Record<string, string> = { page: String(page), include_adult: "false" };
  const data = query
    ? await tmdb<TmdbPage>("/search/movie", { ...params, query })
    : await tmdb<TmdbPage>("/discover/movie", { ...params, sort_by: "popularity.desc" });
  return {
    page: data.page,
    totalPages: Math.min(data.total_pages, 500), // TMDb rejects pages above 500
    totalResults: data.total_results,
    results: toMovies(data),
  };
}

type SearchItem = (TmdbMovie & { media_type: "movie" }) | (TmdbShow & { media_type: "tv" });
type TmdbPerson = { media_type: "person"; id: number; name: string; popularity?: number; profile_path?: string | null };
type SearchPage = Omit<TmdbPage, "results"> & { results?: (SearchItem | TmdbPerson)[] };

const toTitle = (item: SearchItem): Movie => (item.media_type === "tv" ? toShow(item) : toMovie(item));
const uniqueTitles = (movies: Movie[]) => [...new Map(movies.map((movie) => [`${movie.mediaType}-${movie.id}`, movie])).values()];

/** TMDb cannot filter a text search, so the filters are applied to its results here. */
function passes(item: SearchItem, filters: Filters) {
  if (item.softcore || (filters.type !== "all" && item.media_type !== filters.type)) return false;
  const genre = genres.find(({ slug }) => slug === filters.genre);
  if (genre) {
    const id = genre[item.media_type];
    if (!id || !item.genre_ids?.includes(id)) return false;
  }
  const era = eras.find(({ value }) => value === filters.era);
  if (era && era.value !== "any") {
    const year = Number((item.media_type === "tv" ? item.first_air_date : item.release_date)?.slice(0, 4));
    if (!year || year < era.from || year > era.to) return false;
  }
  return (item.vote_average ?? 0) >= Number(filters.rating);
}

/** Lists titles by filter alone, with no search text. */
async function browse(filters: Filters, page: number): Promise<Catalog> {
  const genre = genres.find(({ slug }) => slug === filters.genre);
  const era = eras.find(({ value }) => value === filters.era);
  const today = new Date().toISOString().slice(0, 10);

  const load = async (mediaType: Movie["mediaType"]) => {
    if ((filters.type !== "all" && filters.type !== mediaType) || (genre && !genre[mediaType])) return null;
    const date = mediaType === "tv" ? "first_air_date" : "primary_release_date";
    const end = era && era.value !== "any" ? `${era.to}-12-31` : today;
    const params: Record<string, string> = {
      page: String(page),
      include_adult: "false",
      sort_by: { popular: "popularity.desc", rating: "vote_average.desc", newest: `${date}.desc` }[filters.sort],
      // Few votes make ratings unreliable, so ask for more when sorting by them.
      "vote_count.gte": { popular: "50", rating: "500", newest: "20" }[filters.sort],
      "vote_average.gte": filters.rating,
      [`${date}.lte`]: end < today ? end : today,
    };
    if (genre) params.with_genres = String(genre[mediaType]);
    if (era?.from) params[`${date}.gte`] = `${era.from}-01-01`;
    const data = await tmdb<{ total_pages: number; total_results: number; results?: (TmdbMovie & TmdbShow)[] }>(`/discover/${mediaType}`, params);
    const results = (data.results ?? []).filter((item) => !item.softcore && item.poster_path).map(mediaType === "tv" ? toShow : toMovie);
    return { results, totalPages: data.total_pages, totalResults: data.total_results };
  };

  const loaded = (await Promise.all([load("movie"), load("tv")])).filter((part) => part !== null);
  const longest = Math.max(0, ...loaded.map((part) => part.results.length));
  // Alternate movies and shows, then put them in order when the sort can be compared.
  const results = Array.from({ length: longest }, (_, index) => loaded.flatMap((part) => part.results[index] ?? [])).flat();
  if (filters.sort === "rating") results.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
  if (filters.sort === "newest") results.sort((a, b) => (b.releaseDate ?? "").localeCompare(a.releaseDate ?? ""));
  return {
    page,
    totalPages: Math.min(500, Math.max(0, ...loaded.map((part) => part.totalPages))),
    totalResults: loaded.reduce((sum, part) => sum + part.totalResults, 0),
    results,
  };
}

/** Everything a person acted in or directed, best known first. */
async function getCredits(person: TmdbPerson, filters: Filters): Promise<Movie[]> {
  type Credit = SearchItem & { job?: string; character?: string };
  const data = await tmdb<{ cast?: Credit[]; crew?: Credit[] }>(`/person/${person.id}/combined_credits`);
  const cast = (data.cast ?? []).filter((item) => !/\b(self|himself|herself|themselves)\b/i.test(item.character ?? ""));
  const directed = (data.crew ?? []).filter((item) => item.job === "Director");
  const credits = [...cast, ...directed].filter((item) => item.poster_path && passes(item, filters));
  return uniqueTitles(credits.sort((a, b) => (b.vote_count ?? 0) - (a.vote_count ?? 0)).map(toTitle)).slice(0, 60);
}

/** Searches movies and shows by title, person or genre. An empty query browses by filter. */
export async function searchTitles(query: string, filters: Filters, page: number): Promise<SearchResult> {
  if (!query) return { ...(await browse(filters, page)), match: null, related: [] };

  // Filters thin out each page, so read more of them at a time.
  const filtered = filters.type !== "all" || filters.genre !== "any" || filters.era !== "any" || filters.rating !== "0";
  const batch = filtered ? 3 : 1;
  const load = (number: number) => tmdb<SearchPage>("/search/multi", { query, page: String(number), include_adult: "false" });
  const first = await load((page - 1) * batch + 1);
  const rest = await Promise.all(
    Array.from({ length: batch - 1 }, (_, index) => first.page + index + 1).filter((number) => number <= Math.min(first.total_pages, 500)).map(load),
  );
  const items = [first, ...rest].flatMap((data) => data.results ?? []);
  const matches = items.flatMap((item) => (item.media_type !== "person" && passes(item, filters) ? [item] : []));
  const titles = matches.map(toTitle);
  // TMDb lists many people nobody would be looking for, so keep the known ones.
  const people = items.flatMap((item) => (item.media_type === "person" && item.profile_path && (item.popularity ?? 0) >= 1 ? [item] : []));
  const catalog = { page, totalPages: Math.ceil(Math.min(first.total_pages, 500) / batch), totalResults: first.total_results };

  const wanted = query.toLowerCase();
  const genre = filters.genre === "any" ? matchGenre(query) : undefined;
  if (genre) {
    // Start with well-known titles that begin with these words, such as "Family Guy", then list the genre itself.
    const named = page === 1 ? matches.filter((item) => (item.vote_count ?? 0) >= 100).map(toTitle).filter((movie) => `${movie.title.toLowerCase()} `.startsWith(`${wanted} `)).slice(0, 6) : [];
    const browsed = await browse({ ...filters, genre: genre.slug }, page);
    return { ...catalog, ...browsed, results: uniqueTitles([...named, ...browsed.results]), match: { kind: "genre", label: genre.label, slug: genre.slug }, related: [] };
  }

  const related: Related[] = [...new Set(people.map((person) => person.name))].slice(0, 5).map((label) => ({ kind: "person", label }));
  const person = people.find((item) => item.name.toLowerCase() === wanted || item === items[0]);
  if (person) {
    const credits = page === 1 ? await getCredits(person, filters).catch(() => []) : [];
    return {
      ...catalog,
      results: uniqueTitles([...credits, ...titles]),
      match: { kind: "person", label: person.name },
      related: related.filter((item) => item.label !== person.name),
    };
  }
  const best = matches[0];
  if (best && filters.genre === "any") {
    const similar = genres.filter((item) => item[best.media_type] && best.genre_ids?.includes(item[best.media_type]!));
    related.push(...similar.slice(0, 3).map(({ slug, label }) => ({ kind: "genre" as const, slug, label })));
  }
  return { ...catalog, results: uniqueTitles(titles), match: null, related };
}

/** One piece of artwork per genre, without repeating a title. */
export async function getGenreTiles(): Promise<GenreTile[]> {
  const pages = await Promise.all(
    // The most voted-for titles are the ones people recognize a genre by.
    genres.map(({ movie, tv }) =>
      tmdb<{ results?: { backdrop_path: string | null }[] }>(movie ? "/discover/movie" : "/discover/tv", { sort_by: "vote_count.desc", include_adult: "false", with_genres: String(movie ?? tv) }).catch(() => null),
    ),
  );
  const used = new Set<string>();
  return genres.map(({ slug, label }, index) => {
    const backdropPath = pages[index]?.results?.map((item) => item.backdrop_path).find((path) => path && !used.has(path)) ?? null;
    if (backdropPath) used.add(backdropPath);
    return { slug, label, backdropPath };
  });
}

export async function getMovie(id: number): Promise<MovieDetails> {
  const data = await tmdb<TmdbDetails>(`/movie/${id}`, {
    append_to_response: "videos,credits,release_dates,recommendations",
  });
  const usRelease = data.release_dates?.results?.find((release) => release.iso_3166_1 === "US");
  return {
    ...toMovie(data),
    runtime: data.runtime || null,
    seasons: null,
    genres: (data.genres ?? []).map((genre) => genre.name),
    cast: (data.credits?.cast ?? []).slice(0, 5).map((person) => person.name),
    director: data.credits?.crew?.find((person) => person.job === "Director")?.name ?? null,
    certification: usRelease?.release_dates.find((release) => release.certification)?.certification ?? null,
    trailerKey: trailerKey(data.videos),
    similar: toMovies(data.recommendations).filter((movie) => movie.posterPath).slice(0, 12),
  };
}

export async function getShow(id: number): Promise<MovieDetails> {
  const data = await tmdb<TmdbShowDetails>(`/tv/${id}`, { append_to_response: "videos,credits,content_ratings,recommendations" });
  return {
    ...toMovie({ ...data, title: data.name, release_date: data.first_air_date }),
    mediaType: "tv",
    runtime: null,
    seasons: data.number_of_seasons || null,
    genres: (data.genres ?? []).map((genre) => genre.name),
    cast: (data.credits?.cast ?? []).slice(0, 5).map((person) => person.name),
    director: data.created_by?.map((person) => person.name).join(", ") || null,
    certification: data.content_ratings?.results?.find((rating) => rating.iso_3166_1 === "US")?.rating || null,
    trailerKey: trailerKey(data.videos),
    similar: toShows(data.recommendations?.results).slice(0, 12),
  };
}

/** One title's basic facts, for the library. */
export async function getTitle(mediaType: Movie["mediaType"], id: number): Promise<Movie> {
  return mediaType === "tv" ? toShow(await tmdb<TmdbShow>(`/tv/${id}`)) : toMovie(await tmdb<TmdbMovie>(`/movie/${id}`));
}

/** Sonarr finds shows by their TheTVDB id. */
/** Names, pictures and descriptions for one season's episodes. */
export async function getSeason(id: number, season: number) {
  const page = await tmdb<{ episodes?: { episode_number: number; name?: string; overview?: string; still_path?: string | null; runtime?: number | null }[] }>(`/tv/${id}/season/${season}`);
  return new Map((page.episodes ?? []).map((item) => [item.episode_number, { name: item.name || null, overview: item.overview ?? "", stillPath: item.still_path ?? null, runtime: item.runtime ?? null }]));
}

export const getTvdbId = async (id: number) => (await tmdb<{ tvdb_id?: number | null }>(`/tv/${id}/external_ids`)).tvdb_id ?? null;

async function findByName(mediaType: Movie["mediaType"], { title, year }: Guess, country?: string): Promise<Movie | null> {
  const wanted = plainTitle(title);
  if (!wanted) return null;
  const search = async (query: string, params: Record<string, string> = {}) => {
    const page = await tmdb<{ results?: (TmdbMovie & TmdbShow)[] }>(`/search/${mediaType}`, { query, include_adult: "false", ...params });
    return (page.results ?? []).filter((item) => !country || item.origin_country?.includes(country)).map((item) => ({
      movie: mediaType === "tv" ? toShow(item) : toMovie(item),
      votes: item.vote_count ?? 0,
      exact: [item.title, item.original_title, item.name, item.original_name].some((name) => name && plainTitle(name) === wanted),
      gap: year ? Math.abs(Number((item.first_air_date ?? item.release_date)?.slice(0, 4) || 0) - year) : 0,
    }));
  };
  type Found = Awaited<ReturnType<typeof search>>;
  const mostVoted = (found: Found) => found.toSorted((a, b) => b.votes - a.votes)[0]?.movie ?? null;

  if (!year) {
    const match = mostVoted((await search(title)).filter((item) => item.exact));
    // Remakes are often tagged by country, as in "The Office US".
    const tag = mediaType === "tv" && !country && /^(.+?) \(?(US|UK|AU|NZ|CA)\)?$/.exec(title);
    return match ?? (tag ? findByName(mediaType, { title: tag[1], year }, tag[2] === "UK" ? "GB" : tag[2]) : null);
  }
  const sameYear = await search(title, { [mediaType === "tv" ? "first_air_date_year" : "year"]: String(year) });
  // Release years differ by one between countries. With the right year, TMDb's first result is good even under another title.
  const close = sameYear.filter((item) => item.gap <= 1);
  const match = mostVoted(close.filter((item) => item.exact && item.gap === 0)) ?? mostVoted(close.filter((item) => item.exact)) ?? close[0]?.movie;
  if (match) return match;
  const anyYear = (await search(title)).filter((item) => item.exact && item.gap <= 1);
  return mostVoted(anyYear) ?? findByName(mediaType, { title: `${title} ${year}`, year: null }); // "Wonder Woman 1984"
}

/** Finds the title a media file belongs to, or null when nothing fits well enough. */
export async function identify(media: ParsedMedia): Promise<Movie | null> {
  if (media.tmdbId) {
    const movie = await getTitle(media.mediaType, media.tmdbId).catch((error) => {
      if (error instanceof CatalogError && error.status === 404) return null;
      throw error;
    });
    if (movie) return movie;
  }
  if (media.imdbId) {
    const found = await tmdb<{ movie_results?: TmdbMovie[]; tv_results?: TmdbShow[] }>(`/find/${media.imdbId}`, { external_source: "imdb_id" });
    if (media.mediaType === "tv" && found.tv_results?.[0]) return toShow(found.tv_results[0]);
    if (media.mediaType === "movie" && found.movie_results?.[0]) return toMovie(found.movie_results[0]);
  }
  for (const guess of media.guesses) {
    const movie = await findByName(media.mediaType, guess);
    if (movie) return movie;
  }
  return null;
}

/** Shows that premiered in the last six months, most popular first. */
async function getNewShows(): Promise<Movie[]> {
  const today = new Date();
  const start = new Date(today);
  start.setMonth(start.getMonth() - 6);
  const page = await tmdb<{ results?: TmdbShow[] }>("/discover/tv", {
    sort_by: "popularity.desc",
    include_adult: "false",
    "first_air_date.gte": start.toISOString().slice(0, 10),
    "first_air_date.lte": today.toISOString().slice(0, 10),
    "vote_count.gte": "50",
    without_genres: "10763,10764,10766,10767", // news, reality, soaps and talk shows
  });
  return toShows(page.results).slice(0, 10);
}

export async function getHome(): Promise<HomeData> {
  const movies = (params: Record<string, string>) =>
    tmdb<TmdbPage>("/discover/movie", { sort_by: "popularity.desc", include_adult: "false", "vote_count.gte": "300", ...params }).then(toMovies);
  const series = (params: Record<string, string>) =>
    tmdb<{ results?: TmdbShow[] }>("/discover/tv", { sort_by: "popularity.desc", include_adult: "false", "vote_count.gte": "300", ...params }).then((page) => toShows(page.results));

  // A high vote count keeps out obscure titles with a handful of perfect scores.
  const sections: { title: string; mediaType: Movie["mediaType"]; load: Promise<Movie[]> }[] = [
    { title: "In theaters now", mediaType: "movie", load: tmdb<TmdbPage>("/movie/now_playing").then(toMovies) },
    { title: "Trending shows", mediaType: "tv", load: tmdb<{ results?: TmdbShow[] }>("/trending/tv/week").then((page) => toShows(page.results)) },
    { title: "All-time favorite movies", mediaType: "movie", load: movies({ sort_by: "vote_average.desc", "vote_count.gte": "10000" }) },
    { title: "All-time favorite shows", mediaType: "tv", load: series({ sort_by: "vote_average.desc", "vote_count.gte": "3000" }) },
    { title: "Action movies", mediaType: "movie", load: movies({ with_genres: "28" }) },
    { title: "Crime shows", mediaType: "tv", load: series({ with_genres: "80" }) },
    { title: "Comedy movies", mediaType: "movie", load: movies({ with_genres: "35" }) },
    { title: "Comedy shows", mediaType: "tv", load: series({ with_genres: "35" }) },
    { title: "Sci-fi movies", mediaType: "movie", load: movies({ with_genres: "878" }) },
    { title: "Sci-fi and fantasy shows", mediaType: "tv", load: series({ with_genres: "10765" }) },
    { title: "Animated movies", mediaType: "movie", load: movies({ with_genres: "16" }) },
    { title: "Thrillers", mediaType: "movie", load: movies({ with_genres: "53" }) },
  ];

  // Trending is required. Any other section can fail without taking the page down.
  const [trending, shows, loaded] = await Promise.all([
    tmdb<TmdbPage>("/trending/movie/week"),
    getNewShows().catch(() => []),
    Promise.allSettled(sections.map((section) => section.load)),
  ]);

  const featured = toMovies(trending).filter((movie) => movie.posterPath).slice(0, 10);
  const key = (movie: Movie) => `${movie.mediaType}-${movie.id}`;
  const seen = new Set([...featured, ...shows].map(key));
  const rows: Row[] = [];
  loaded.forEach((result, index) => {
    if (result.status === "rejected") return;
    const fresh = result.value.filter((movie) => movie.posterPath && !seen.has(key(movie)));
    fresh.forEach((movie) => seen.add(key(movie)));
    if (fresh.length) rows.push({ title: sections[index].title, mediaType: sections[index].mediaType, movies: fresh });
  });
  return { shows, featured, rows };
}
