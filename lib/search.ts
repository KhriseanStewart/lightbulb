// Search options shared by the server and the browser.
import type { Catalog } from "./movies";

/** TMDb uses different genre ids for movies and shows, and shows lack some genres. */
export const genres = [
  { slug: "action", label: "Action", movie: 28, tv: 10759 },
  { slug: "comedy", label: "Comedy", movie: 35, tv: 35 },
  { slug: "drama", label: "Drama", movie: 18, tv: 18 },
  { slug: "horror", label: "Horror", movie: 27, tv: null },
  { slug: "sci-fi", label: "Sci-fi", movie: 878, tv: 10765 },
  { slug: "thriller", label: "Thriller", movie: 53, tv: null },
  { slug: "romance", label: "Romance", movie: 10749, tv: null },
  { slug: "crime", label: "Crime", movie: 80, tv: 80 },
  { slug: "animation", label: "Animation", movie: 16, tv: 16 },
  { slug: "fantasy", label: "Fantasy", movie: 14, tv: 10765 },
  { slug: "adventure", label: "Adventure", movie: 12, tv: 10759 },
  { slug: "mystery", label: "Mystery", movie: 9648, tv: 9648 },
  { slug: "family", label: "Family", movie: 10751, tv: 10751 },
  { slug: "documentary", label: "Documentary", movie: 99, tv: 99 },
  { slug: "reality", label: "Reality", movie: null, tv: 10764 },
  { slug: "war", label: "War", movie: 10752, tv: 10768 },
  { slug: "history", label: "History", movie: 36, tv: null },
  { slug: "music", label: "Music", movie: 10402, tv: null },
  { slug: "western", label: "Western", movie: 37, tv: 37 },
] as const;
export type Genre = (typeof genres)[number];

export const types = [
  { value: "all", label: "All" },
  { value: "movie", label: "Movies" },
  { value: "tv", label: "Shows" },
] as const;
export const eras = [
  { value: "any", label: "Any year", from: 0, to: 9999 },
  { value: "2020s", label: "2020s", from: 2020, to: 2029 },
  { value: "2010s", label: "2010s", from: 2010, to: 2019 },
  { value: "2000s", label: "2000s", from: 2000, to: 2009 },
  { value: "1990s", label: "1990s", from: 1990, to: 1999 },
  { value: "1980s", label: "1980s", from: 1980, to: 1989 },
  { value: "older", label: "Before 1980", from: 0, to: 1979 },
] as const;
export const ratings = [
  { value: "0", label: "Any rating" },
  { value: "6", label: "6 and up" },
  { value: "7", label: "7 and up" },
  { value: "8", label: "8 and up" },
] as const;
export const sorts = [
  { value: "popular", label: "Most popular" },
  { value: "rating", label: "Highest rated" },
  { value: "newest", label: "Newest" },
] as const;

export type Filters = {
  type: (typeof types)[number]["value"];
  genre: Genre["slug"] | "any";
  era: (typeof eras)[number]["value"];
  rating: (typeof ratings)[number]["value"];
  sort: (typeof sorts)[number]["value"];
};
export const noFilters: Filters = { type: "all", genre: "any", era: "any", rating: "0", sort: "popular" };

export type Related = { kind: "genre"; label: string; slug: Genre["slug"] } | { kind: "person"; label: string };
export type SearchResult = Catalog & {
  /** Set when the search was understood as a genre or a person, not just a title. */
  match: Related | null;
  related: Related[];
};
export type GenreTile = { slug: Genre["slug"]; label: string; backdropPath: string | null };

/** Finds the genre in searches such as "horror" or "sci fi movies". */
export function matchGenre(query: string): Genre | undefined {
  const plain = query.toLowerCase().replace(/\b(movies?|films?|shows?|series|tv)\b/g, "").replace(/[^a-z]/g, "");
  const aliases: Record<string, Genre["slug"]> = { scifi: "sci-fi", sciencefiction: "sci-fi", romantic: "romance", animated: "animation", scary: "horror", funny: "comedy", documentaries: "documentary", comedies: "comedy", thrillers: "thriller", mysteries: "mystery", westerns: "western", kids: "family", musical: "music" };
  return genres.find((genre) => genre.slug === (aliases[plain] ?? plain));
}
