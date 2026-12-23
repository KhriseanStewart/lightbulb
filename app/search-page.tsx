"use client";

import { useEffect, useRef, useState } from "react";
import { XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { type Movie, imageUrl } from "@/lib/movies";
import { type Filters, type GenreTile, type Related, type SearchResult, eras, genres, noFilters, ratings, sorts, types } from "@/lib/search";
import { cn } from "@/lib/utils";
import { setPageParams, usePageParams } from "./app-context";
import { Grid, titleKey } from "./titles";

const RECENT_KEY = "recent-searches";

function loadRecent(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function saveRecent(searches: string[]) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(searches));
  } catch {
    // Recent searches are a convenience, so carry on without them.
  }
}

function FilterSelect({ label, value, options, onChange }: { label: string; value: string; options: readonly { value: string; label: string }[]; onChange: (value: string) => void }) {
  const active = value !== options[0].value;
  return (
    <Select items={options} value={value} onValueChange={(next) => { if (next) onChange(next); }}>
      <SelectTrigger aria-label={label} className={cn("shrink-0 rounded-full border-transparent bg-card px-4 text-[15px] font-medium data-[size=default]:h-11 dark:bg-card dark:hover:bg-secondary", active && "bg-secondary dark:bg-secondary ring-1 ring-foreground/40")}><SelectValue /></SelectTrigger>
      <SelectContent align="start" alignItemWithTrigger={false} className="max-h-80">
        {options.map((option) => <SelectItem key={option.value} value={option.value} className="min-h-10 px-2.5 pr-9">{option.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

/** Reads the filters from the address, leaving out anything that isn't a real choice. */
function readFilters(params: URLSearchParams): Filters {
  const pick = <T extends string>(name: string, values: readonly T[], fallback: T) => values.find((value) => value === params.get(name)) ?? fallback;
  return {
    type: pick("type", types.map(({ value }) => value), noFilters.type),
    genre: pick("genre", genres.map(({ slug }) => slug), noFilters.genre as Filters["genre"]),
    era: pick("era", eras.map(({ value }) => value), noFilters.era),
    rating: pick("rating", ratings.map(({ value }) => value), noFilters.rating),
    sort: pick("sort", sorts.map(({ value }) => value), noFilters.sort),
  };
}

export function SearchPage({ popular }: { popular: Movie[] }) {
  const params = usePageParams("/search");
  const query = (params.get("q") ?? "").trim().slice(0, 100);
  const filters = readFilters(params);
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [tiles, setTiles] = useState<GenreTile[] | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);

  const filterKey = new URLSearchParams(filters).toString();
  const filtering = Object.entries(noFilters).some(([name, value]) => filters[name as keyof Filters] !== value);
  const active = query !== "" || filtering;

  // A new search starts again from the first page.
  const [searched, setSearched] = useState({ query, filterKey });
  if (searched.query !== query || searched.filterKey !== filterKey) {
    setSearched({ query, filterKey });
    setPage(1);
  }

  useEffect(() => {
    setRecent(loadRecent());
    const controller = new AbortController();
    fetch("/api/genres", { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("Request failed"))))
      .then((body) => setTiles(body.genres))
      // The genres still work without their artwork.
      .catch(() => { if (!controller.signal.aborted) setTiles(genres.map(({ slug, label }) => ({ slug, label, backdropPath: null }))); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!active) {
      setResult(null);
      setError("");
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const load = async () => {
      try {
        const response = await fetch(`/api/search?${new URLSearchParams({ query, page: String(page) })}&${filterKey}`, { signal: controller.signal });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error);
        setResult((previous) => {
          if (page === 1 || !previous) return body;
          const known = new Set(previous.results.map(titleKey));
          return { ...body, match: previous.match, related: previous.related, results: [...previous.results, ...(body as SearchResult).results.filter((movie) => !known.has(titleKey(movie)))] };
        });
      } catch (reason) {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error && reason.message ? reason.message : "Search failed");
      }
      setLoading(false);
    };
    load();
    return () => controller.abort();
  }, [query, filterKey, page, attempt, active]);

  // Load the next page as the end of the results comes into view.
  const more = active && !loading && !error && result !== null && page < result.totalPages;
  useEffect(() => {
    const element = sentinel.current;
    if (!element || !more) return;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) setPage((current) => current + 1); }, { rootMargin: "600px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [more]);

  const set = (change: Partial<Filters> & { q?: string }, options?: { addToHistory: boolean }) => {
    const { q, ...next } = { q: query, ...filters, ...change };
    // Some genres only exist for movies or for shows.
    const genre = genres.find(({ slug }) => slug === next.genre);
    if (genre && next.type !== "all" && !genre[next.type]) next.genre = "any";
    const chosen = Object.entries(next).map(([name, value]) => [name, value === noFilters[name as keyof Filters] ? null : value]);
    setPageParams({ q, ...Object.fromEntries(chosen) }, options);
    window.scrollTo(0, 0);
  };
  const visit = (change: Partial<Filters> & { q?: string }) => set(change, { addToHistory: true });
  const explore = (item: Related) => visit(item.kind === "person" ? { q: item.label } : { q: "", genre: item.slug });
  const remember = () => {
    if (!query) return;
    const next = [query, ...recent.filter((item) => item.toLowerCase() !== query.toLowerCase())].slice(0, 8);
    setRecent(next);
    saveRecent(next);
  };

  const genreOptions = [{ value: "any", label: "All genres" }, ...genres.filter((genre) => filters.type === "all" || genre[filters.type]).map(({ slug, label }) => ({ value: slug, label }))];
  const genreLabel = genres.find(({ slug }) => slug === filters.genre)?.label;
  const typeLabel = filters.type === "movie" ? "movies" : filters.type === "tv" ? "shows" : "movies and shows";
  const heading = !active
    ? "Search"
    : query
      ? result?.match?.kind === "person" ? `Titles with ${result.match.label}` : result?.match?.kind === "genre" ? `${result.match.label} ${typeLabel}` : `Results for “${query}”`
      : genreLabel ? `${genreLabel} ${typeLabel}` : filters.type === "movie" ? "All movies" : filters.type === "tv" ? "All shows" : "All movies and shows";

  return (
    <section className="page results">
      <h1>{heading}</h1>
      <div className="filterBar">
        <ToggleGroup aria-label="Type" spacing={0} className="shrink-0 rounded-full bg-card p-1" value={[filters.type]} onValueChange={(value) => { if (value[0]) set({ type: value[0] as Filters["type"] }); }}>
          {types.map((type) => <ToggleGroupItem key={type.value} value={type.value} className="h-9 rounded-full! px-4! text-[15px] text-muted-foreground aria-pressed:bg-foreground aria-pressed:text-background">{type.label}</ToggleGroupItem>)}
        </ToggleGroup>
        <FilterSelect label="Genre" value={filters.genre} options={genreOptions} onChange={(value) => set({ genre: value as Filters["genre"] })} />
        <FilterSelect label="Year" value={filters.era} options={eras} onChange={(value) => set({ era: value as Filters["era"] })} />
        <FilterSelect label="Rating" value={filters.rating} options={ratings} onChange={(value) => set({ rating: value as Filters["rating"] })} />
        {!query && <FilterSelect label="Sort by" value={filters.sort} options={sorts} onChange={(value) => set({ sort: value as Filters["sort"] })} />}
        {filtering && <Button variant="ghost" className="h-11 rounded-full px-4 text-[15px]" onClick={() => set(noFilters)}><XIcon />Clear filters</Button>}
      </div>

      {!active && (
        <>
          {recent.length > 0 && (
            <section className="searchBlock">
              <div className="flex items-center justify-between gap-4">
                <h2>Recent searches</h2>
                <Button variant="ghost" className="h-10 px-3 text-muted-foreground" onClick={() => { setRecent([]); saveRecent([]); }}>Clear</Button>
              </div>
              <div className="flex flex-wrap gap-2">
                {recent.map((item) => <Button key={item} variant="secondary" className="h-10 max-w-full rounded-full px-4 text-[15px]" onClick={() => visit({ q: item })}><span className="truncate">{item}</span></Button>)}
              </div>
            </section>
          )}
          {tiles?.length !== 0 && (
            <section className="searchBlock">
              <h2>Browse by genre</h2>
              <ul className="genreGrid">
                {tiles ? tiles.map((tile) => (
                  <li key={tile.slug}>
                    <button type="button" className="genreTile" onClick={() => visit({ genre: tile.slug })}>
                      {tile.backdropPath && <img src={imageUrl(tile.backdropPath, "w780")} alt="" loading="lazy" />}
                      <span>{tile.label}</span>
                    </button>
                  </li>
                )) : genres.map(({ slug }) => <li key={slug}><Skeleton className="aspect-video rounded-2xl" /></li>)}
              </ul>
            </section>
          )}
          <section className="searchBlock">
            <h2>Popular right now</h2>
            <Grid movies={popular} onOpen={remember} />
          </section>
        </>
      )}

      {active && (
        <>
          {query && result && result.related.length > 0 && (
            <div className="explore">
              <span>Explore</span>
              {result.related.map((item) => <button key={item.label} type="button" onClick={() => explore(item)}>{item.label}</button>)}
            </div>
          )}
          {result && result.results.length > 0 && (
            <div className={cn("searchResults transition-opacity", loading && page === 1 && "opacity-50")}><Grid movies={result.results} onOpen={remember} /></div>
          )}
          {loading && (page > 1 || !result?.results.length) && (
            <div className="searchResults" aria-hidden="true"><div className="posterGrid">{Array.from({ length: 12 }, (_, index) => <Skeleton key={index} className="aspect-2/3 rounded-xl" />)}</div></div>
          )}
          <div className="resultsStatus" role="status">
            {loading && <span className="srOnly">Searching…</span>}
            {!loading && !error && !more && result?.results.length === 0 && (
              <>
                <p>{filtering ? "Nothing matches these filters. Try removing one." : "Nothing matches that search. Check the spelling, or try a genre or an actor’s name."}</p>
                {filtering && <Button variant="secondary" className="h-11 px-4 text-[15px]" onClick={() => set(noFilters)}>Clear filters</Button>}
              </>
            )}
            {error && <><p>{error}.</p><Button variant="secondary" className="h-11 px-4 text-[15px]" onClick={() => setAttempt(attempt + 1)}>Try again</Button></>}
          </div>
          {more && <div ref={sentinel} className="h-px" />}
        </>
      )}
    </section>
  );
}
