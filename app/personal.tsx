"use client";
import { useEffect, useState } from "react";
import { api, messageOf } from "./api";
import { type Movie, titlePath } from "@/lib/movies";
import { episodeCode, watchApi } from "@/lib/watch";
import Link from "next/link";
type Entry = { movie: Movie; season: number; episode: number; updatedAt: number; watched: number };
type Air = { date: string; title: string; episode: string };
export function Personal({ view }: { view: "history" | "calendar" }) {
  const [items, set] = useState<(Entry | Air)[] | null>(null);
  const [error, fail] = useState("");
  useEffect(() => {
    api<(Entry | Air)[]>("/api/personal?view=" + view)
      .then(set)
      .catch((e) => fail(messageOf(e)));
  }, [view]);
  return (
    <section className="page mx-auto max-w-4xl space-y-4 px-5 py-12">
      <h1 className="text-3xl font-bold">{view === "history" ? "Watch history" : "Episode calendar"}</h1>
      <p className="text-muted-foreground">
        {view === "history" ? "Your latest plays and watched titles" : "Next 30 days · Shows tracked by Sonarr · Local time"}
      </p>
      {error ||
        (!items
          ? "Loading…"
          : !items.length
            ? view === "history"
              ? "Nothing watched yet."
              : "No upcoming episodes scheduled."
            : null)}
      {items?.map((item) =>
        "date" in item ? (
          <article key={item.date + item.title + item.episode} className="rounded-xl bg-card p-5">
            <time className="text-sm text-sky-300">{new Date(item.date).toLocaleString()}</time>
            <h2 className="font-bold">{item.title}</h2>
            {item.episode}
          </article>
        ) : (
          <article
            key={titlePath(item.movie) + episodeCode(item)}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-card p-5"
          >
            <Link href={titlePath(item.movie)}>
              <strong>
                {item.movie.title} {item.season ? episodeCode(item) : ""}
              </strong>
              <p className="text-sm text-muted-foreground">
                {new Date(item.updatedAt).toLocaleString()} · {item.watched ? "Watched" : "In progress"}
              </p>
            </Link>
            <button
              className="button"
              onClick={async () => {
                try {
                  await api(watchApi(item.movie) + "/progress", "PUT", {
                    season: item.season,
                    episode: item.episode,
                    watched: !item.watched,
                  });
                  set(items.map((i) => (i === item ? { ...item, watched: 1 } : i)).filter((i) => i !== item || !item.watched));
                } catch (e) {
                  fail(messageOf(e));
                }
              }}
            >
              {item.watched ? "Mark unwatched" : "Mark watched"}
            </button>
          </article>
        ),
      )}
    </section>
  );
}
export function EpisodeStatus({ id }: { id: number }) {
  const [open, toggle] = useState(false);
  const [rows, set] = useState<{ code: string; title: string; state: string }[] | null>(null);
  useEffect(() => {
    if (!open) return;
    const load = () =>
      api<NonNullable<typeof rows>>("/api/episodes?request=" + id)
        .then(set)
        .catch(() => set([]));
    void load();
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, [id, open]);
  return (
    <details className="w-full text-sm" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary className="cursor-pointer py-1 text-sky-300">Episode status</summary>
      <div className="max-h-64 overflow-auto">
        {!rows
          ? "Loading…"
          : !rows.length
            ? "Episode details unavailable."
            : rows.map((r) => (
                <div key={r.code} className="flex flex-wrap justify-between gap-2 border-b py-2">
                  <span>
                    {r.code} · {r.title}
                  </span>
                  <span className="text-muted-foreground">{r.state}</span>
                </div>
              ))}
      </div>
    </details>
  );
}
