"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { createContext, useContext, useMemo, useState } from "react";
import type { User } from "@/lib/accounts";
import type { HomeData, Movie } from "@/lib/movies";

type AppContext = {
  profile: User;
  updateProfile: (change: Partial<User>) => Promise<void>;
  list: Movie[];
  inList: (movie: Movie) => boolean;
  rememberRequestedShow: (movie: Movie) => void;
  toggleList: (movie: Movie) => void;
  clearList: () => void;
  home: Promise<HomeData | { error: string }>;
  /** The page itself, even while a title is open over it. */
  path: string;
  open: (movie: Movie) => void;
};
export const AppContext = createContext<AppContext | null>(null);
export function useApp() {
  const app = useContext(AppContext);
  if (!app) throw new Error("This needs to be inside the app shell");
  return app;
}

/** The part of a page's address after "?". It stays the same while a title is open over the page. */
export function usePageParams(path: string) {
  const here = usePathname() === path;
  const now = useSearchParams().toString();
  const [kept, setKept] = useState(now);
  if (here && kept !== now) setKept(now);
  const current = here ? now : kept;
  return useMemo(() => new URLSearchParams(current), [current]);
}

/** Changes the part of the address after "?" without loading anything. Null removes a value. */
export function setPageParams(change: Record<string, string | null>, { addToHistory = false } = {}) {
  const params = new URLSearchParams(window.location.search);
  for (const [name, value] of Object.entries(change)) {
    if (value) params.set(name, value);
    else params.delete(name);
  }
  const address = `${window.location.pathname}${params.size ? `?${params}` : ""}`;
  if (addToHistory) window.history.pushState(null, "", address);
  else window.history.replaceState(null, "", address);
}
