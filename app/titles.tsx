"use client";

import type { ComponentProps } from "react";
import { type Movie, type MovieDetails, type TitleRef, imageUrl, titlePath } from "@/lib/movies";
import { useApp } from "./app-context";
import { Icon } from "./icons";
import { useLibrary } from "./library";

export const year = (movie: Movie) => movie.releaseDate?.slice(0, 4) ?? "Date unknown";
export const titleKey = (movie: TitleRef) => `${movie.mediaType}-${movie.id}`;
export const sameTitle = (a: TitleRef, b: TitleRef) => titleKey(a) === titleKey(b);

export function Art({ movie, eager = false }: { movie: Movie; eager?: boolean }) {
  return (
    <span className="art">
      {movie.posterPath ? (
        <img src={imageUrl(movie.posterPath, "w342")} srcSet={`${imageUrl(movie.posterPath, "w342")} 1x, ${imageUrl(movie.posterPath, "w500")} 2x`} alt="" loading={eager ? "eager" : "lazy"} draggable={false} />
      ) : (
        <span className="artTitle">{movie.title}</span>
      )}
    </span>
  );
}

/** Opens a title over the current page. In a new tab, or after a refresh, the same address shows it as a page. */
export function TitleLink({ movie, onOpen, ...props }: { movie: Movie; onOpen?: () => void } & Omit<ComponentProps<"a">, "href" | "onClick">) {
  const { open } = useApp();
  return (
    <a
      {...props}
      href={titlePath(movie)}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onOpen?.();
        open(movie);
      }}
    />
  );
}

export function Poster({ movie, onOpen }: { movie: Movie; onOpen?: () => void }) {
  const owned = Boolean(useLibrary().find(movie));
  return (
    <TitleLink movie={movie} onOpen={onOpen} className="poster">
      <span className="posterArt">
        <Art movie={movie} />
        {owned && <span className="ownedMark"><Icon name="check" /><span className="srOnly">In your library: </span></span>}
      </span>
      <span className="posterTitle">{movie.title}</span>
      <span className="posterMeta">{movie.mediaType === "tv" ? `Show, ${year(movie)}` : year(movie)}</span>
    </TitleLink>
  );
}

export function Grid({ movies, onOpen }: { movies: Movie[]; onOpen?: () => void }) {
  return <ul className="posterGrid">{movies.map((movie) => <li key={titleKey(movie)}><Poster movie={movie} onOpen={onOpen} /></li>)}</ul>;
}

const runtime = (minutes: number) => (minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`);

/** Fills the space behind a section with a soft blur of the title's own artwork. */
export function Ambience({ movie }: { movie: Movie }) {
  const image = movie.backdropPath ? imageUrl(movie.backdropPath, "w300") : movie.posterPath && imageUrl(movie.posterPath, "w92");
  return <div className="ambience" aria-hidden="true">{image && <img key={image} src={image} alt="" />}</div>;
}

export function Facts({ movie, details }: { movie: Movie; details?: MovieDetails | null }) {
  const items = [
    year(movie),
    details?.certification,
    details?.runtime ? runtime(details.runtime) : null,
    details?.seasons ? `${details.seasons} ${details.seasons === 1 ? "season" : "seasons"}` : null,
  ].filter(Boolean);
  return (
    <span className="facts">
      {movie.rating ? <span className="rating"><Icon name="star" /><span className="srOnly">Rated </span>{movie.rating.toFixed(1)}<span className="srOnly"> out of 10</span></span> : null}
      {items.map((item) => <span key={item}>{item}</span>)}
    </span>
  );
}

export function Backdrop({ movie, sizes, lazy = false }: { movie: Movie; sizes: string; lazy?: boolean }) {
  if (!movie.backdropPath) return null;
  const path = movie.backdropPath;
  return (
    <img
      src={imageUrl(path, "w1280")}
      srcSet={`${imageUrl(path, "w780")} 780w, ${imageUrl(path, "w1280")} 1280w, ${imageUrl(path, "original")} 3840w`}
      sizes={sizes}
      alt=""
      loading={lazy ? "lazy" : "eager"}
    />
  );
}

export function ListButton({ movie }: { movie: Movie }) {
  const { inList, toggleList } = useApp();
  const saved = inList(movie);
  return (
    <button type="button" className="button" aria-pressed={saved} onClick={() => toggleList(movie)}>
      <Icon name={saved ? "check" : "plus"} />My List
    </button>
  );
}
