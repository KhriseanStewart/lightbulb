"use client";

import Link from "next/link";
import { FolderPlusIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { can } from "@/lib/accounts";
import { types } from "@/lib/search";
import { cn } from "@/lib/utils";
import { setPageParams, useApp, usePageParams } from "./app-context";
import { plural, useLibrary } from "./library";
import { Grid } from "./titles";

const orders = [{ value: "added", label: "Recently added" }, { value: "name", label: "A to Z" }];
const item = "h-9 rounded-full! px-4! text-[15px] text-muted-foreground aria-pressed:bg-foreground aria-pressed:text-background";
// "The Matrix" files under M.
const sortName = (title: string) => title.replace(/^(the|an?)\s+/i, "");

export function LibraryPage() {
  const manage = can(useApp().profile.role, "admin");
  const { library } = useLibrary();
  const params = usePageParams("/library");
  const type = types.find(({ value }) => value === params.get("type"))?.value ?? "all";
  const order = params.get("order") === "name" ? "name" : "added";
  if (!library) return <section className="page results"><h1>Library</h1><p role="status" className="empty">Loading your library…</p></section>;

  const all = library.titles.map((title) => title.movie);
  const movies = all.filter((movie) => type === "all" || movie.mediaType === type);
  if (order === "name") movies.sort((a, b) => sortName(a.title).localeCompare(sortName(b.title), undefined, { numeric: true }));
  const shows = all.filter((movie) => movie.mediaType === "tv").length;

  return (
    <section className="page results">
      <h1>Library</h1>
      {all.length > 0 ? (
        <>
          <p className="px-(--edge) pt-2 text-muted-foreground" role="status">{plural(all.length - shows, "movie")} and {plural(shows, "show")}{library.scanning && ", still scanning"}</p>
          <div className="filterBar">
            <ToggleGroup aria-label="Type" spacing={0} className="shrink-0 rounded-full bg-card p-1" value={[type]} onValueChange={(value) => { if (value[0]) setPageParams({ type: value[0] === "all" ? null : value[0] }); }}>
              {types.map((option) => <ToggleGroupItem key={option.value} value={option.value} className={item}>{option.label}</ToggleGroupItem>)}
            </ToggleGroup>
            <ToggleGroup aria-label="Order" spacing={0} className="shrink-0 rounded-full bg-card p-1" value={[order]} onValueChange={(value) => { if (value[0]) setPageParams({ order: value[0] === "added" ? null : value[0] }); }}>
              {orders.map((option) => <ToggleGroupItem key={option.value} value={option.value} className={item}>{option.label}</ToggleGroupItem>)}
            </ToggleGroup>
          </div>
          {movies.length ? <Grid movies={movies} /> : <p className="empty">No {type === "tv" ? "shows" : "movies"} in your library yet.</p>}
        </>
      ) : (
        <div className="empty">
          <p role="status">
            {library.scanning ? "Looking through your folders. Titles appear here as they’re found."
              : library.hasFolders ? "No movies or shows found yet. New files appear here by themselves."
              : !manage ? "Nothing here yet. An admin still has to add the media folders."
              : "Choose the folder where you keep your movies or shows, and they’ll appear here by themselves."}
          </p>
          {manage && <Link href="/admin/folders" className={cn(buttonVariants(), "h-11 px-5 text-[15px]")}><FolderPlusIcon />{library.hasFolders ? "Manage folders" : "Add a folder"}</Link>}
        </div>
      )}
    </section>
  );
}
