"use client";
import { EpisodeStatus } from "./personal";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { type TitleActivity, type User, can } from "@/lib/accounts";
import type { Movie, TitleRef } from "@/lib/movies";
import { useApp } from "./app-context";
import { ProfileAvatar } from "./account";
import { api, messageOf } from "./api";
import { Icon } from "./icons";
import { DownloadBar, RequestStatus, seasonText } from "./request-status";

/** The requests and reviews for the title on screen. */
export function useActivity(movie: TitleRef) {
  const [activity, setActivity] = useState<TitleActivity | null>(null);
  const path = `/api/titles/${movie.mediaType}/${movie.id}`;
  const refresh = useCallback(() => api<TitleActivity>(path).then(setActivity), [path]);
  useEffect(() => {
    let current = true;
    // Without it, the title still shows. Asking for it again reports any error.
    api<TitleActivity>(path).then((next) => { if (current) setActivity(next); }).catch(() => {});
    return () => { current = false; };
  }, [path]);
  const tracking = activity?.requests.some(({ status }) => ["pending", "sending", "approved"].includes(status));
  useEffect(() => {
    if (!tracking) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const next = await api<TitleActivity>(path).catch(() => null);
      if (stopped) return;
      if (next) setActivity(current => current && { ...current, requests: next.requests });
      timer = setTimeout(poll, 10_000);
    };
    timer = setTimeout(poll, 10_000);
    return () => { stopped = true; clearTimeout(timer); };
  }, [path, tracking]);
  return { activity, setActivity, refresh };
}

export function RequestPanel({ movie, seasons, activity, refresh, user, owned }: { movie: Movie; seasons: number | null; activity: TitleActivity; refresh: () => Promise<void>; user: User; owned: boolean }) {
  const { rememberRequestedShow } = useApp();
  const taken = new Set(activity.requests.filter((request) => request.status !== "failed").flatMap((request) => request.seasons));
  const open = Array.from({ length: seasons ?? 0 }, (_, index) => index + 1).filter((season) => !taken.has(season));
  const [chosen, setChosen] = useState<number[] | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isShow = movie.mediaType === "tv";
  const possible = isShow ? open.length > 0 : !owned && !activity.requests.some((request) => request.status !== "failed");
  const picked = (chosen ?? open).filter((season) => open.includes(season));

  const send = async () => {
    setBusy(true);
    setError("");
    try {
      const request = await api<{ movie: Movie; error: string | null }>("/api/requests", "POST", { mediaType: movie.mediaType, id: movie.id, seasons: picked });
      if (isShow) rememberRequestedShow(request.movie);
      if (request.error) setError(`Saved, but not sent yet. ${request.error}.`);
      setChoosing(false);
      setChosen(null);
      await refresh();
    } catch (reason) {
      setError(messageOf(reason));
    }
    setBusy(false);
  };

  if (!activity.requests.length && !possible) return null;
  return (
    <section className="mt-8 grid gap-4 rounded-2xl bg-background/60 p-4 sm:p-5" aria-label="Requests">
      {activity.requests.map((request) => (
        <div key={request.id} className="flex flex-wrap items-center gap-x-3 gap-y-2" role="status">
          <RequestStatus request={request} />
          <span className="text-muted-foreground">{[request.seasons.length ? seasonText(request.seasons) : "Requested", request.detail].filter(Boolean).join(", ")}</span>
          <div className="w-full empty:hidden">{request.seasons.length>0 && ["approved","available"].includes(request.status) && <EpisodeStatus id={request.id}/>}
                  <DownloadBar request={request} title={movie.title} /></div>
        </div>
      ))}
      {possible && !choosing && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>{owned ? "Want the other seasons?" : activity.requests.length ? "Want more of this?" : "Not in the library yet."}</p>
          <Button className="h-11 px-5 text-[15px]" disabled={busy} onClick={() => (isShow ? setChoosing(true) : send())}>{busy ? "Requesting" : isShow ? "Request seasons" : "Request movie"}</Button>
        </div>
      )}
      {possible && choosing && (
        <div className="grid gap-4">
          <h3 className="text-lg font-semibold">Which seasons?</h3>
          <ToggleGroup multiple aria-label="Seasons" spacing={2} className="flex-wrap" value={picked.map(String)} onValueChange={(value) => setChosen(value.map(Number))}>
            {open.map((season) => <ToggleGroupItem key={season} value={String(season)} aria-label={`Season ${season}`} className="h-11 min-w-11 rounded-full! bg-card px-4! text-[15px] aria-pressed:bg-foreground aria-pressed:text-background">{season}</ToggleGroupItem>)}
          </ToggleGroup>
          <div className="flex flex-wrap gap-2">
            <Button className="h-11 px-5 text-[15px]" disabled={!picked.length || busy} onClick={send}>{busy ? "Requesting" : picked.length === 1 ? "Request 1 season" : `Request ${picked.length} seasons`}</Button>
            <Button variant="ghost" className="h-11 px-4 text-[15px]" onClick={() => setChoosing(false)}>Cancel</Button>
          </div>
        </div>
      )}
      {possible && !can(user.role, "admin") && <p className="text-sm text-muted-foreground">An admin must approve your request before downloading starts.</p>}
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </section>
  );
}

function Stars({ rating }: { rating: number }) {
  return (
    <span className="stars" role="img" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => <span key={star} data-on={star <= Math.round(rating) || undefined}><Icon name="star" /></span>)}
    </span>
  );
}

export function Reviews({ movie, activity, setActivity, user }: { movie: Movie; activity: TitleActivity; setActivity: (activity: TitleActivity) => void; user: User }) {
  const mine = activity.reviews.find((review) => review.user.id === user.id);
  const [rating, setRating] = useState(mine?.rating ?? 0);
  const [text, setText] = useState(mine?.text ?? "");
  const [editing, setEditing] = useState(!mine);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const average = activity.reviews.length ? activity.reviews.reduce((sum, review) => sum + review.rating, 0) / activity.reviews.length : 0;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      setActivity(await api<TitleActivity>("/api/reviews", "PUT", { mediaType: movie.mediaType, id: movie.id, rating, text }));
      setEditing(false);
    } catch (reason) {
      setError(messageOf(reason));
    }
    setBusy(false);
  };
  const remove = async (id: number) => {
    setError("");
    try {
      await api(`/api/reviews/${id}`, "DELETE");
      setActivity({ ...activity, reviews: activity.reviews.filter((review) => review.id !== id) });
      if (id === mine?.id) {
        setRating(0);
        setText("");
        setEditing(true);
      }
    } catch (reason) {
      setError(messageOf(reason));
    }
  };

  return (
    <section className="similar">
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1">
        <h3 className="mb-0!">Reviews</h3>
        {average > 0 && <p className="flex items-center gap-2 text-muted-foreground"><Stars rating={average} />{average.toFixed(1)} from {activity.reviews.length} {activity.reviews.length === 1 ? "review" : "reviews"}</p>}
      </div>
      {editing && (
        <form onSubmit={save} className="mb-6 grid gap-3">
          <fieldset className="starInput">
            <legend className="srOnly">Your rating</legend>
            {[1, 2, 3, 4, 5].map((star) => (
              <label key={star} data-on={star <= rating || undefined}>
                <input type="radio" name="rating" className="srOnly" value={star} checked={rating === star} onChange={() => setRating(star)} />
                <Icon name="star" /><span className="srOnly">{star} {star === 1 ? "star" : "stars"}</span>
              </label>
            ))}
          </fieldset>
          <label>
            <span className="srOnly">Your review</span>
            <textarea className="w-full rounded-xl border border-input bg-background/60 px-3.5 py-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-foreground" rows={3} maxLength={2000} placeholder="What did you think? You can also leave just a rating." value={text} onChange={(event) => setText(event.target.value)} />
          </label>
          <div className="flex gap-2">
            <Button type="submit" className="h-11 px-5 text-[15px]" disabled={!rating || busy}>{mine ? "Save review" : "Post review"}</Button>
            {mine && <Button type="button" variant="ghost" className="h-11 px-4 text-[15px]" onClick={() => { setEditing(false); setRating(mine.rating); setText(mine.text); }}>Cancel</Button>}
          </div>
        </form>
      )}
      {error && <p role="alert" className="mb-4 text-destructive">{error}</p>}
      <ul className="grid gap-5">
        {activity.reviews.map((review) => (
          <li key={review.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4">
            <ProfileAvatar profile={review.user} />
            <div>
              <p className="flex flex-wrap items-center gap-x-3"><strong>{review.user.name}</strong><Stars rating={review.rating} /><span className="text-sm text-muted-foreground">{new Date(review.updatedAt).toLocaleDateString("en-US", { dateStyle: "medium" })}</span></p>
              {review.text && <p className="mt-1 max-w-[65ch] break-words whitespace-pre-line">{review.text}</p>}
              <div className="-ml-3 flex">
                {review.user.id === user.id && !editing && <Button variant="ghost" className="h-10 px-3 text-muted-foreground" onClick={() => setEditing(true)}>Edit</Button>}
                {(review.user.id === user.id || can(user.role, "moderator")) && <Button variant="ghost" className="h-10 px-3 text-muted-foreground" onClick={() => remove(review.id)}>Remove<span className="srOnly"> review by {review.user.name}</span></Button>}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
