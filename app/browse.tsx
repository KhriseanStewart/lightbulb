"use client";

import Link from "next/link";
import { type CSSProperties, type ReactNode, Suspense, use, useCallback, useEffect, useRef, useState } from "react";
import { type HomeData, type Movie, type Row } from "@/lib/movies";
import { useApp } from "./app-context";
import { Icon } from "./icons";
import { useLibrary } from "./library";
import { SearchPage } from "./search-page";
import { ContinueCard, useContinue } from "./watching";
import { Ambience, Art, Backdrop, Facts, Grid, ListButton, Poster, TitleLink, titleKey } from "./titles";

const shelfId = (row: Row) => `shelf-${row.title.toLowerCase().replace(/[^a-z]+/g, "-")}`;

/** Waits for the movies and shows from TMDb, which arrive after the rest of the page. */
function WithHome({ children }: { children: (data: HomeData) => ReactNode }) {
  return <Suspense fallback={<Loading />}><Ready>{children}</Ready></Suspense>;
}
function Ready({ children }: { children: (data: HomeData) => ReactNode }) {
  const home = use(useApp().home);
  if ("rows" in home) return children(home);
  return (
    <div className="failure">
      <h1>Movies didn’t load</h1>
      <p>{home.error}. Check the server’s internet connection and TMDb key, then try again.</p>
      <button type="button" className="button primary" onClick={() => window.location.reload()}>Try again</button>
    </div>
  );
}
const Loading = () => (
  <div className="loading" aria-busy="true">
    <p className="srOnly" role="status">Loading movies and shows…</p>
    <div /><div /><div />
  </div>
);

function OwnedShelf({ title, type }: { title: string; type?: Movie["mediaType"] }) {
  const { library } = useLibrary();
  const movies = (library?.titles ?? []).map((item) => item.movie).filter((movie) => !type || movie.mediaType === type);
  return movies.length > 0 && <Shelf row={{ title, mediaType: "movie", movies: movies.slice(0, 20) }} seeAll={type ? `/library?type=${type}` : "/library"} />;
}
function ContinueShelf() {
  const items = useContinue();
  return items.length > 0 && (
    <Rail title="Continue watching" className="wide">
      {items.map((item) => <li key={titleKey(item.movie)}><ContinueCard item={item} /></li>)}
    </Rail>
  );
}
const Shelves = ({ rows }: { rows: Row[] }) => rows.map((row) => <Shelf key={row.title} row={row} />);

function Picks(){
 const [movies,set]=useState<Movie[]>([]);
 useEffect(()=>{fetch("/api/personal").then(r=>r.ok?r.json():[]).then(set).catch(()=>{})},[]);
 return movies.length?<Shelf row={{movies,title:"Picked for you",mediaType:movies[0].mediaType}}/>:null;
}

export const HomeView = () => (
  <>
    <h1 className="srOnly">Home</h1>
    <WithHome>
      {(data) => (
        <>
          {data.shows.length > 0 && <Deck shows={data.shows} />}
          <div className={data.shows.length ? "shelves" : "shelves page"}>
            <ContinueShelf />
            <Picks />
            <OwnedShelf title="Recently added" />
            {data.featured.length > 0 && <TopTen movies={data.featured} />}
            <Shelves rows={data.rows.slice(0, 6)} />
          </div>
        </>
      )}
    </WithHome>
  </>
);

export const TypeView = ({ type }: { type: Movie["mediaType"] }) => (
  <WithHome>
    {(data) => {
      const rows = data.rows.filter((row) => row.mediaType === type);
      return (
        <div className="shelves page">
          <h1>{type === "movie" ? "Movies" : "Shows"}</h1>
          {rows.length > 1 && (
            <nav className="chips" aria-label="Categories">
              {rows.map((row) => <button key={row.title} type="button" onClick={() => document.getElementById(shelfId(row))?.scrollIntoView()}>{row.title}</button>)}
            </nav>
          )}
          <OwnedShelf title={type === "movie" ? "Your movies" : "Your shows"} type={type} />
          {type === "movie" && data.featured.length > 0 && <TopTen movies={data.featured} />}
          {type === "tv" && data.shows.length > 0 && <Shelf row={{ title: "New popular shows", mediaType: "tv", movies: data.shows }} />}
          <Shelves rows={rows} />
        </div>
      );
    }}
  </WithHome>
);

export const SearchView = () => (
  <WithHome>{(data) => <SearchPage popular={data.featured.flatMap((movie, index) => (data.shows[index] ? [movie, data.shows[index]] : [movie]))} />}</WithHome>
);

export function MyListView() {
  const { list } = useApp();
  return (
    <section className="page results">
      <h1>My List</h1>
      {list.length ? <Grid movies={list} /> : (
        <div className="empty">
          <p>Nothing saved yet. Tap “My List” on any movie or show to keep it here.</p>
          <Link className="button primary" href="/home">Find something to watch</Link>
        </div>
      )}
    </section>
  );
}

function Deck({ shows }: { shows: Movie[] }) {
  const { open } = useApp();
  const [active, setActive] = useState(0);
  const hand = useRef<HTMLDivElement>(null);
  const drag = useRef({ x: 0, moved: false });
  const show = shows[active];
  const count = shows.length;
  const step = (amount: number) => setActive((current) => (current + amount + count) % count);
  // The deck is a loop, so each card takes the shorter way round.
  const offset = (index: number) => {
    const distance = (index - active + count) % count;
    return distance > count / 2 ? distance - count : distance;
  };

  return (
    <section
      className="deck"
      aria-labelledby="new-shows"
      onKeyDown={(event) => {
        const amount = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
        if (!amount) return;
        const next = (active + amount + count) % count;
        setActive(next);
        // Keep focus on the front card, so Enter opens the show on display.
        if (event.target instanceof HTMLElement && event.target.classList.contains("card")) hand.current?.querySelectorAll<HTMLElement>(".card")[next]?.focus();
      }}
    >
      <Ambience movie={show} />
      <h2 id="new-shows">New popular shows</h2>
      <div
        className="hand"
        ref={hand}
        onPointerDown={(event) => { drag.current = { x: event.clientX, moved: false }; }}
        onPointerUp={(event) => {
          const distance = event.clientX - drag.current.x;
          if (Math.abs(distance) < 40) return;
          drag.current.moved = true;
          step(distance < 0 ? 1 : -1);
        }}
      >
        {shows.map((item, index) => {
          const position = offset(index);
          const away = Math.abs(position);
          return (
            <button
              key={item.id}
              type="button"
              className="card"
              style={{ "--at": position, "--away": away, zIndex: 10 - away } as CSSProperties}
              data-hidden={away > 3 || undefined}
              tabIndex={away > 3 ? -1 : undefined}
              aria-hidden={away > 3 || undefined}
              aria-label={position === 0 ? `Open ${item.title}` : `Show ${item.title}`}
              onClick={() => {
                if (drag.current.moved) drag.current.moved = false;
                else if (position === 0) open(item);
                else setActive(index);
              }}
            >
              <Art movie={item} eager={away < 4} />
            </button>
          );
        })}
      </div>
      <div className="deckCopy">
        <div aria-live="polite">
          <h3 className={show.title.length > 22 ? "long" : undefined}>{show.title}</h3>
          <Facts movie={show} />
        </div>
        <p className="deckOverview">{show.overview}</p>
        <div className="actions">
          <button type="button" className="arrow" onClick={() => step(-1)} aria-label="Previous show"><Icon name="left" /></button>
          <TitleLink movie={show} className="button primary">View details</TitleLink>
          <ListButton movie={show} />
          <button type="button" className="arrow" onClick={() => step(1)} aria-label="Next show"><Icon name="right" /></button>
        </div>
      </div>
    </section>
  );
}

function TopTen({ movies }: { movies: Movie[] }) {
  return (
    <Rail title="Top 10 movies this week" className="wide">
      {movies.map((movie, index) => (
        <li key={movie.id}>
          <TitleLink movie={movie} className="wideCard">
            <span className="wideArt"><Backdrop movie={movie} sizes="(max-width: 760px) 78vw, 400px" lazy /></span>
            <span className="wideCopy">
              <span className="rank"><span className="srOnly">Number </span>{index + 1}</span>
              <span>
                <span className="wideTitle">{movie.title}</span>
                <Facts movie={movie} />
              </span>
            </span>
          </TitleLink>
        </li>
      ))}
    </Rail>
  );
}

function Shelf({ row, seeAll }: { row: Row; seeAll?: string }) {
  return (
    <Rail title={row.title} id={shelfId(row)} seeAll={seeAll}>
      {row.movies.map((movie) => <li key={titleKey(movie)}><Poster movie={movie} /></li>)}
    </Rail>
  );
}

function Rail({ title, id, className = "", seeAll, children }: { title: string; id?: string; className?: string; seeAll?: string; children: ReactNode }) {
  const track = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });
  const measure = useCallback(() => {
    const el = track.current;
    if (el) setEdges({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth > el.scrollWidth - 8 });
  }, []);

  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);

  const page = (direction: number) => track.current?.scrollBy({ left: direction * track.current.clientWidth * 0.85 });

  return (
    <section className={`shelf ${className}`} id={id}>
      <div className="shelfHead">
        <h2>{title}</h2>
        {seeAll && <Link className="seeAll" href={seeAll}>See all<span className="srOnly">, {title}</span></Link>}
        {!(edges.start && edges.end) && (
          <div className="shelfArrows">
            <button type="button" className="arrow" disabled={edges.start} onClick={() => page(-1)} aria-label={`Scroll ${title} back`}><Icon name="left" /></button>
            <button type="button" className="arrow" disabled={edges.end} onClick={() => page(1)} aria-label={`Scroll ${title} forward`}><Icon name="right" /></button>
          </div>
        )}
      </div>
      <ul className="track" ref={track} onScroll={measure}>
        {children}
      </ul>
    </section>
  );
}
