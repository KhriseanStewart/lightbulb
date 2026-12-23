"use client";

import { useCallback, useEffect, useState } from "react";
import { type Movie, imageUrl } from "@/lib/movies";
import { type ContinueItem, type Episode, type WatchTitle, episodeCode, watchApi } from "@/lib/watch";
import { api } from "./api";
import { Icon } from "./icons";
import { useLibrary } from "./library";
import { PlayLink } from "./play-link";

const done = ({ position, duration }: { position: number; duration: number }) => (duration ? Math.min(100, (position / duration) * 100) : 0);
const minutesLeft = ({ position, duration }: { position: number; duration: number }) => `${Math.max(1, Math.round((duration - position) / 60))} min left`;
const Bar = ({ item }: { item: { position: number; duration: number } }) => (item.position > 0 && item.duration > 0 ? <span className="watchBar"><span style={{ width: `${done(item)}%` }} /></span> : null);

/** What can be played of a title on the server. Null when it isn't in the library. */
export function useWatch(movie: Movie, owned: boolean) {
  const [watch, setWatch] = useState<WatchTitle | null>(null);
  const path = watchApi(movie);
  const version = useLibrary().library?.version;
  const refresh = useCallback(() => api<{ watch: WatchTitle | null }>(path).then((answer) => setWatch(answer.watch)), [path]);
  useEffect(() => {
    let current = true;
    if (owned) api<{ watch: WatchTitle | null }>(path).then((answer) => { if (current) setWatch(answer.watch); }).catch(() => {});
    return () => { current = false; };
  }, [path, owned, version]);
  return { watch: owned ? watch : null, refresh };
}

export function PlayButton({ movie, watch }: { movie: Movie; watch: WatchTitle }) {
  const { next } = watch;
  const words = [next.position > 0 ? "Resume" : "Play", movie.mediaType === "tv" && episodeCode(next)].filter(Boolean).join(" ");
  return <PlayLink movie={movie} part={next} className="button primary"><Icon name="play" />{words}</PlayLink>;
}

export function Episodes({ movie, watch, refresh }: { movie: Movie; watch: WatchTitle; refresh: () => Promise<void> }) {
  const seasons = [...new Set(watch.episodes.map((episode) => episode.season))];
  const [chosen, setChosen] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const season = chosen !== null && seasons.includes(chosen) ? chosen : watch.next.season;
  const mark = async (episode: Episode) => {
    setError(false);
    try {
      await api(`${watchApi(movie)}/progress`, "PUT", { season: episode.season, episode: episode.episode, watched: !episode.watched });
      await refresh();
    } catch {
      setError(true);
    }
  };

  return (
    <section className="episodes" aria-labelledby="episodes">
      <div className="episodesHead">
        <h3 id="episodes">Episodes</h3>
        {seasons.length > 1 && (
          <div className="chips" role="group" aria-label="Season">
            {seasons.map((number) => <button key={number} type="button" aria-pressed={number === season} onClick={() => setChosen(number)}>{number ? `Season ${number}` : "Specials"}</button>)}
          </div>
        )}
      </div>
      {error && <p role="alert">That didn’t save. Try again.</p>}
      <ol>
        {watch.episodes.filter((episode) => episode.season === season).map((episode) => {
          const name = episode.name ?? `Episode ${episode.episode}`;
          return (
            <li key={episode.episode}>
              <PlayLink movie={movie} part={episode} className="episode">
                <span className="episodeArt">
                  {episode.stillPath && <img src={imageUrl(episode.stillPath, "w300")} alt="" loading="lazy" />}
                  <Icon name="play" />
                  <Bar item={episode} />
                </span>
                <span className="episodeText">
                  <strong>{episode.episode}. {name}</strong>
                  <span className="episodeMeta">{[episode.runtime && `${episode.runtime} min`, episode.position > 0 && episode.duration > 0 && minutesLeft(episode)].filter(Boolean).join(", ")}</span>
                  {episode.overview && <span className="episodeOverview">{episode.overview}</span>}
                </span>
              </PlayLink>
              <button type="button" className="episodeSeen" aria-pressed={episode.watched} onClick={() => mark(episode)} aria-label={`Watched: ${name}`} title={episode.watched ? "Mark as not watched" : "Mark as watched"}><Icon name="check" /></button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Things this person started, with the latest first. */
export function useContinue() {
  const [items, setItems] = useState<ContinueItem[]>([]);
  useEffect(() => {
    let current = true;
    // It is an extra on the home page, so a failure just leaves it out.
    api<ContinueItem[]>("/api/watch/continue").then((next) => { if (current) setItems(next); }).catch(() => {});
    return () => { current = false; };
  }, []);
  return items;
}

export function ContinueCard({ item }: { item: ContinueItem }) {
  const { movie } = item;
  return (
    <PlayLink movie={movie} part={item} className="wideCard continueCard" aria-label={`${item.position > 0 ? "Resume" : "Play"} ${movie.title}${movie.mediaType === "tv" ? `, ${episodeCode(item)}` : ""}`}>
      <span className="wideArt">{movie.backdropPath && <img src={imageUrl(movie.backdropPath, "w780")} alt="" loading="lazy" />}<Icon name="play" /><Bar item={item} /></span>
      <span className="posterTitle">{movie.title}</span>
      <span className="posterMeta">{[movie.mediaType === "tv" && episodeCode(item), item.position > 0 ? item.duration > 0 && minutesLeft(item) : "Up next"].filter(Boolean).join(", ")}</span>
    </PlayLink>
  );
}
