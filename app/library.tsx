"use client";

import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { FolderKind, LibraryStatus, LibraryTitle, Movie, TitleRef } from "@/lib/movies";
import { sessionEnded } from "./api";

type Action =
  | { action: "scan" }
  | { action: "add"; path: string; kind: FolderKind }
  | { action: "remove"; path: string }
  | { action: "identify"; path: string; mediaType: Movie["mediaType"]; id: number };
type LibraryContext = {
  /** null until the first answer arrives. */
  library: LibraryStatus | null;
  find: (movie: TitleRef) => LibraryTitle | undefined;
  /** Throws an error with a message for the person when it fails. */
  act: (action: Action) => Promise<void>;
};

const Context = createContext<LibraryContext>({ library: null, find: () => undefined, act: async () => {} });
export const useLibrary = () => useContext(Context);

/** Keeps the page up to date as files come and go. */
export function LibraryProvider({ children }: { children: ReactNode }) {
  const [library, setLibrary] = useState<LibraryStatus | null>(null);
  const latest = useRef<LibraryStatus | null>(null);
  const receive = useCallback((next: LibraryStatus) => {
    // Answers can arrive out of order.
    if (latest.current && next.version < latest.current.version) return;
    latest.current = next;
    setLibrary(next);
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const check = async () => {
      clearTimeout(timer);
      if (document.visibilityState === "visible") {
        try {
          const response = await fetch(`/api/library?version=${latest.current?.version ?? ""}`);
          if (response.status === 401) return sessionEnded();
          if (response.status === 200) receive(await response.json());
        } catch {
          // The server may be restarting. The next check tries again.
        }
      }
      clearTimeout(timer);
      if (!stopped) timer = setTimeout(check, latest.current?.scanning ? 1200 : 6000);
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [receive]);

  const value = useMemo<LibraryContext>(() => {
    const titles = new Map(library?.titles.map((title) => [`${title.movie.mediaType}-${title.movie.id}`, title]));
    return {
      library,
      find: (movie) => titles.get(`${movie.mediaType}-${movie.id}`),
      act: async (action) => {
        const response = await fetch("/api/library", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(action) }).catch(() => null);
        const body = await response?.json().catch(() => null);
        if (!response?.ok) throw new Error(body?.error ?? "The server did not answer");
        receive(body);
      },
    };
  }, [library, receive]);
  return <Context value={value}>{children}</Context>;
}

export const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

export function fileSize(bytes: number) {
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`;
}

/** One line on what is on disk, such as "1080p, 8.2 GB" or "12 episodes in 2 seasons". */
export function librarySummary({ movie, files, seasons }: LibraryTitle) {
  const size = files.reduce((sum, file) => sum + (file.size ?? 0), 0);
  const details = [...new Set(files.map((file) => file.quality).filter(Boolean)), size ? fileSize(size) : null];
  if (movie.mediaType === "tv") {
    const episodes = seasons.reduce((sum, season) => sum + season.episodes, 0);
    details.unshift(seasons.length > 1 ? `${plural(episodes, "episode")} in ${seasons.length} seasons` : seasons.length ? `${plural(episodes, "episode")} of ${seasons[0].season ? `season ${seasons[0].season}` : "specials"}` : plural(files.length, "file"));
  } else if (files.length > 1) details.unshift(plural(files.length, "file"));
  return details.filter(Boolean).join(", ") || "Available";
}
