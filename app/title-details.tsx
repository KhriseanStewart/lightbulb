"use client";
import { useBrand } from "./brand";

import { type ReactNode, useEffect, useRef, useState } from "react";

import type { Movie, MovieDetails, TitleRef } from "@/lib/movies";
import { RequestPanel, Reviews, useActivity } from "./activity";
import { api } from "./api";
import { useApp } from "./app-context";
import { Icon } from "./icons";
import { librarySummary, useLibrary } from "./library";
import { Episodes, PlayButton, useWatch } from "./watching";
import { Ambience, Art, Backdrop, Facts, Grid, ListButton } from "./titles";

/** A title opened over another page. `known` is missing when the browser's Forward button brings it back after a refresh. */
export function TitleDialog({ title, known, close }: { title: TitleRef; known?: Movie; close: () => void }) {
  const { name: platformName } = useBrand();
  const { mediaType, id } = title;
  const dialog = useRef<HTMLDialogElement>(null);
  const [details, setDetails] = useState<MovieDetails | null>(null);
  const [failed, setFailed] = useState(false);
  const movie = known ?? details;
  const name = movie?.title;

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    document.documentElement.style.overflow = "hidden";
    return () => {
      element?.close();
      document.documentElement.style.overflow = "";
    };
  }, []);

  useEffect(() => {
    if (!name) return;
    const before = document.title;
    document.title = `${name} | ${platformName}`;
    return () => { document.title = before; };
  }, [name]);

  useEffect(() => {
    const controller = new AbortController();
    api<MovieDetails>(`/api/${mediaType === "tv" ? "shows" : "movies"}/${id}`, "GET", undefined, controller.signal)
      .then(setDetails)
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [mediaType, id]);

  return (
    <dialog
      ref={dialog}
      className="details"
      aria-label={name ?? "Loading"}
      onCancel={(event) => { event.preventDefault(); close(); }}
      onClick={(event) => { if (event.target === dialog.current) close(); }}
    >
      <div className="detailsInner">
        <button type="button" className="closeButton" onClick={close} aria-label="Close"><Icon name="close" /></button>
        {movie ? <TitleBody movie={movie} details={details} failed={failed} heading={(children) => <h2>{children}</h2>} /> : <p className="detailsWait" role="status">{failed ? "This title didn’t load. Close it and try again." : "Loading…"}</p>}
      </div>
    </dialog>
  );
}

/** A title at its own address, after a refresh or from a shared link. */
export function TitlePage({ details }: { details: MovieDetails }) {
  useEffect(() => {
    if (!window.history.state?.titles) return;
    // It was open over another page before a refresh, and the browser would restore how far down that page was.
    window.history.replaceState({ titles: 0 }, "");
    window.history.scrollRestoration = "manual";
    window.scrollTo({ top: 0, behavior: "instant" });
    const timer = setTimeout(() => { window.history.scrollRestoration = "auto"; }, 1000);
    return () => clearTimeout(timer);
  }, []);
  return <article className="page titlePage"><div className="detailsInner"><TitleBody movie={details} details={details} failed={false} heading={(children) => <h1>{children}</h1>} /></div></article>;
}

function TitleBody({ movie, details, failed, heading }: { movie: Movie; details: MovieDetails | null; failed: boolean; heading: (children: ReactNode) => ReactNode }) {
  const [playing, setPlaying] = useState(false);
  const { profile } = useApp();
  const { library, find } = useLibrary();
  const owned = find(movie);
  const { activity, setActivity, refresh } = useActivity(movie);
  const { watch, refresh: refreshWatch } = useWatch(movie, Boolean(owned));

  return (
    <>
      <div className={playing ? "screen playing" : "screen"}>
        {playing && details?.trailerKey ? (
          <iframe src={`https://www.youtube-nocookie.com/embed/${details.trailerKey}?autoplay=1&rel=0`} title={`${movie.title} trailer`} allow="autoplay; encrypted-media; fullscreen; picture-in-picture" />
        ) : movie.backdropPath ? (
          <Backdrop movie={movie} sizes="(max-width: 1040px) 100vw, 1040px" />
        ) : (
          <Ambience movie={movie} />
        )}
      </div>
      <div className="detailsBody">
        <div className="detailsHead">
          <Art movie={movie} eager />
          <div>
            {heading(movie.title)}
            <Facts movie={movie} details={details} />
            <div className="actions">
              {watch && <PlayButton movie={movie} watch={watch} />}
              {details?.trailerKey && !playing && <button type="button" className={watch ? "button" : "button primary"} onClick={() => setPlaying(true)}><Icon name="play" />Trailer</button>}
              <ListButton movie={movie} />
            </div>
          </div>
        </div>
        {activity && (movie.mediaType === "movie" || details) && <RequestPanel movie={movie} seasons={details?.seasons ?? null} activity={activity} refresh={refresh} user={profile} owned={Boolean(owned)} />}
        <div className="about">
          <p className="overview">{movie.overview || "No description yet."}</p>
          <dl>
            {details?.cast.length ? <div><dt>Cast</dt><dd>{details.cast.join(", ")}</dd></div> : null}
            {details?.director && <div><dt>{movie.mediaType === "tv" ? "Created by" : "Director"}</dt><dd>{details.director}</dd></div>}
            {details?.genres.length ? <div><dt>Genres</dt><dd>{details.genres.join(", ")}</dd></div> : null}
            <div>
              <dt>Your library</dt>
              {owned ? <dd className="ownedText"><Icon name="check" />{librarySummary(owned)}</dd> : <dd>{!library ? "Checking" : "Not in your library"}</dd>}
            </div>
          </dl>
        </div>
        {watch && movie.mediaType === "movie" && <button className="button" onClick={async()=>{await api(`/api/watch/movie/${movie.id}/progress`,"PUT",{season:0,episode:0,watched:!watch.episodes[0].watched});await refreshWatch()}}>{watch.episodes[0].watched?"Mark unwatched":"Mark as watched"}</button>}
        {watch && movie.mediaType === "tv" && <Episodes movie={movie} watch={watch} refresh={refreshWatch} />}
        {failed && <p role="alert">The cast, trailer and similar titles didn’t load. Close this and open it again to retry.</p>}
        {details && details.similar.length > 0 && (
          <section className="similar">
            <h3>More like this</h3>
            <Grid movies={details.similar} />
          </section>
        )}
        {activity && <Reviews movie={movie} activity={activity} setActivity={setActivity} user={profile} />}
        <a className="tmdbLink" href={`https://www.themoviedb.org/${movie.mediaType}/${movie.id}`} target="_blank" rel="noreferrer">
          Details from <img src="/tmdb.svg" alt="TMDB" width="92" height="12" />
        </a>
      </div>
    </>
  );
}
