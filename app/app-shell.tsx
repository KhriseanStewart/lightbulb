"use client";
import { useBrand } from "./brand";
import { Notices } from "./notices";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams, useSelectedLayoutSegments } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { type User } from "@/lib/accounts";
import { type HomeData, type Movie, titleFromPath, titlePath } from "@/lib/movies";
import { ProfileMenu } from "./account";
import { api, signOut } from "./api";
import { AppContext, setPageParams } from "./app-context";
import { Icon } from "./icons";
import { LibraryProvider } from "./library";
import { TitleDialog } from "./title-details";
import { sameTitle, titleKey } from "./titles";

const tabs = [
  { href: "/home", label: "Home", icon: "home" },
  { href: "/movies", label: "Movies", icon: "film" },
  { href: "/shows", label: "Shows", icon: "tv" },
  { href: "/my-list", label: "My List", icon: "bookmark" },
] as const;

/** The bar, menu and footer around every page. */
export function AppShell({ user, savedList, home, children }: { user: User; savedList: Movie[]; home: Promise<HomeData | { error: string }>; children: ReactNode }) {
  const { name: platformName } = useBrand();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  // The page underneath. It differs from the address while a title is open over it.
  const path = `/${useSelectedLayoutSegments().filter((segment) => !segment.startsWith("(")).join("/")}`;
  const [list, setList] = useState(savedList);
  const [profile, setProfile] = useState(user);
  const [known] = useState(() => new Map<string, Movie>());

  const shown = titleFromPath(pathname);
  const page = titleFromPath(path);
  const overlay = shown && !(page && sameTitle(shown, page)) ? shown : null;
  const open = (movie: Movie) => {
    if (shown && sameTitle(shown, movie)) return;
    known.set(titleKey(movie), movie);
    // Counts the titles opened over the page, so Close can skip back past all of them.
    window.history.pushState({ titles: (overlay ? window.history.state?.titles ?? 1 : 0) + 1 }, "", titlePath(movie));
  };
  const close = () => window.history.go(-(window.history.state?.titles ?? 1));

  const searchBox = useRef<HTMLInputElement>(null);
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined);
  const focusSearch = useRef(false);
  const searching = path === "/search";
  // Null while a title covers the search page, because the address has no search in it then.
  const addressQuery = !searching ? "" : overlay ? null : params.get("q") ?? "";
  const [query, setQuery] = useState(addressQuery ?? "");
  useEffect(() => {
    // Back, a recent search or another page changed the address, so the box follows.
    if (addressQuery === null || typing.current) return;
    setQuery((current) => (current.trim() === addressQuery ? current : addressQuery));
  }, [addressQuery]);
  const type = (text: string) => {
    setQuery(text);
    clearTimeout(typing.current);
    // Waits for a pause in typing.
    typing.current = setTimeout(() => {
      typing.current = undefined;
      const q = text.trim();
      if (window.location.pathname === "/search") setPageParams({ q });
      else if (q) router.push(`/search?${new URLSearchParams({ q })}`);
      window.scrollTo(0, 0);
    }, 250);
  };
  useEffect(() => {
    if (searching && focusSearch.current) searchBox.current?.focus();
    focusSearch.current = false;
  }, [searching]);
  useEffect(() => {
    const onSlash = (event: KeyboardEvent) => {
      const busy = event.target instanceof HTMLElement && event.target.closest("input, textarea, select, dialog, [role=dialog], [role=menu], [role=listbox]");
      if (event.key !== "/" || busy || event.metaKey || event.ctrlKey || event.altKey) return;
      event.preventDefault();
      if (window.location.pathname === "/search") return searchBox.current?.focus();
      focusSearch.current = true;
      router.push("/search");
    };
    window.addEventListener("keydown", onSlash);
    return () => window.removeEventListener("keydown", onSlash);
  }, [router]);

  const inList = (movie: Movie) => list.some((item) => sameTitle(item, movie));
  const updateProfile = async (change: Partial<User>) => setProfile(await api<User>("/api/me", "PATCH", change));
  const rememberRequestedShow = (movie: Movie) => {
    setList(current => current.some(item => sameTitle(item, movie)) ? current : [movie, ...current]);
  };
  const toggleList = async (movie: Movie) => {
    const listed = !inList(movie);
    // Show the change at once, then settle on what the server has.
    setList((current) => (listed ? [movie, ...current] : current.filter((item) => !sameTitle(item, movie))));
    try {
      setList(await api<Movie[]>("/api/me/list", "PUT", { mediaType: movie.mediaType, id: movie.id, listed }));
    } catch {
      setList((current) => (listed ? current.filter((item) => !sameTitle(item, movie)) : [movie, ...current]));
    }
  };
  const clearList = () => { api<Movie[]>("/api/me/list", "DELETE").then(setList).catch(() => {}); };
  const current = (href: string) => (path === href || path.startsWith(`${href}/`) ? "page" : undefined);

  return (
    <LibraryProvider>
      <AppContext value={{ profile, updateProfile, list, inList, rememberRequestedShow, toggleList, clearList, home, path, open }}>
        <div className="app" data-view={searching ? "search" : undefined}>
          <header className="topbar">
            <Link href="/home" className="wordmark">{platformName}</Link>
            <nav className="tabs" aria-label="Main">
              {tabs.map((tab) => <Link key={tab.href} href={tab.href} aria-current={current(tab.href)}><Icon name={tab.icon} />{tab.label}</Link>)}
              <Link href="/search" className="searchTab" aria-current={current("/search")} onClick={() => { focusSearch.current = true; }}><Icon name="search" />Search</Link>
            </nav>
            <div className="topEnd">
              <label className="search">
                <Icon name="search" />
                <span className="srOnly">Search movies and shows</span>
                <input ref={searchBox} type="search" enterKeyHint="search" value={query} maxLength={100} placeholder="Titles, people, genres" onChange={(event) => type(event.target.value)} />
              </label>
              {!profile.temporary && <Notices />}
              <ProfileMenu profile={profile} signOut={signOut} />
            </div>
          </header>

          <main>{children}</main>

          <footer className="credits">
            <a href="https://www.themoviedb.org" target="_blank" rel="noreferrer"><img src="/tmdb.svg" alt="TMDB" width="123" height="16" /></a>
            <p>Movie and show details, artwork and ratings come from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
          </footer>

          {overlay && <TitleDialog key={titleKey(overlay)} title={overlay} known={known.get(titleKey(overlay))} close={close} />}
        </div>
      </AppContext>
    </LibraryProvider>
  );
}
