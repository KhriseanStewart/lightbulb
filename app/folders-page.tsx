"use client";

import { useEffect, useState } from "react";
import { ArrowUpIcon, ChevronRightIcon, ClapperboardIcon, FolderIcon, FolderPlusIcon, RefreshCwIcon, SearchIcon, TvIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { type FolderKind, type FolderListing, type LibraryStatus, type Movie, imageUrl } from "@/lib/movies";
import { cn } from "@/lib/utils";
import { Group, PageHeading, Row } from "./account-shell";
import { plural, useLibrary } from "./library";
import { titleKey, year } from "./titles";

const kinds: { value: FolderKind; label: string; icon: typeof TvIcon }[] = [
  { value: "movie", label: "Movies", icon: ClapperboardIcon },
  { value: "tv", label: "Shows", icon: TvIcon },
  { value: "mixed", label: "Both", icon: FolderIcon },
];
const dialog = "max-h-[calc(100dvh-2rem)] grid-rows-[auto_auto_minmax(0,1fr)_auto] gap-4 p-5 text-base sm:max-w-lg";
const message = (reason: unknown) => (reason instanceof Error ? reason.message : "Something went wrong");

export function FoldersPage() {
  const { library, act } = useLibrary();
  const [adding, setAdding] = useState(false);
  const [identifying, setIdentifying] = useState<LibraryStatus["unmatched"][number] | null>(null);
  const [removing, setRemoving] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [error, setError] = useState("");
  const run = (action: Parameters<typeof act>[0]) => {
    setError("");
    act(action).catch((reason) => setError(message(reason)));
  };
  if (!library) return <><PageHeading title="Media folders" /><Skeleton className="h-44 rounded-2xl" /></>;

  const { scanning, folders, unmatched } = library;
  const shows = library.titles.filter((title) => title.movie.mediaType === "tv").length;
  const offline = unmatched.some((file) => file.reason === "offline");
  const visible = showAll ? unmatched : unmatched.slice(0, 5);

  return (
    <>
      <PageHeading
        title="Media folders"
        description={scanning ? (scanning.total ? `Identifying ${scanning.done} of ${scanning.total} new files` : "Looking for new files")
          : folders.length ? `${plural(library.titles.length - shows, "movie")} and ${plural(shows, "show")}. New files are found automatically.`
          : "Add the folders where you keep your movies and shows."}
      >
        {folders.length > 0 && <Button variant="secondary" className="h-10 px-4 text-[15px]" disabled={Boolean(scanning)} onClick={() => run({ action: "scan" })}><RefreshCwIcon className={cn(scanning && "animate-spin")} />{scanning ? "Scanning" : "Scan now"}</Button>}
        <Button className="h-10 px-4 text-[15px]" onClick={() => setAdding(true)}><FolderPlusIcon />Add folder</Button>
      </PageHeading>
      {scanning && scanning.total > 0 && <Progress value={(scanning.done / scanning.total) * 100} aria-label="Files identified" className="**:data-[slot=progress-track]:h-2" />}
      {error && <p role="alert" className="text-destructive">{error}.</p>}

      {folders.length > 0 && (
        <Group>
          {folders.map((folder) => {
            const kind = kinds.find(({ value }) => value === folder.kind)!;
            return (
              <Row key={folder.path} icon={<kind.icon />} title={folder.path} description={<span className={cn(folder.error && "text-destructive")}>{folder.error ?? `${kind.value === "mixed" ? "Movies and shows" : kind.label}, ${plural(folder.files, "file")}`}</span>}>
                {removing === folder.path ? (
                  <>
                    <Button variant="ghost" className="h-10 px-3" onClick={() => setRemoving("")}>Cancel</Button>
                    <Button variant="destructive" className="h-10 px-3" onClick={() => { setRemoving(""); run({ action: "remove", path: folder.path }); }}>Remove, keep files</Button>
                  </>
                ) : <Button variant="ghost" className="h-10 px-3 text-muted-foreground" onClick={() => setRemoving(folder.path)}>Remove<span className="srOnly"> {folder.path}</span></Button>}
              </Row>
            );
          })}
        </Group>
      )}

      {unmatched.length > 0 && !scanning && (
        <Group title={offline ? "Still waiting" : "Not recognized"} description={offline ? "TMDB couldn’t be reached. Check the server’s internet connection, then choose “Scan now”." : "These names didn’t match a title. Tell the app what they are."}>
          {visible.map((file) => <Row key={file.path} title={file.name} className="py-3"><Button variant="secondary" className="h-10 px-3.5" onClick={() => setIdentifying(file)}>Identify<span className="srOnly"> {file.name}</span></Button></Row>)}
          {unmatched.length > 5 && <div className="px-2 py-2"><Button variant="ghost" className="h-10 px-3" onClick={() => setShowAll(!showAll)}>{showAll ? "Show fewer" : `Show all ${unmatched.length}`}</Button></div>}
        </Group>
      )}

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className={dialog}>{adding && <FolderPicker done={() => setAdding(false)} />}</DialogContent>
      </Dialog>
      <Dialog open={identifying !== null} onOpenChange={(open) => { if (!open) setIdentifying(null); }}>
        <DialogContent className={dialog}>{identifying && <Identify file={identifying} done={() => setIdentifying(null)} />}</DialogContent>
      </Dialog>
    </>
  );
}

function FolderPicker({ done }: { done: () => void }) {
  const { act } = useLibrary();
  const [path, setPath] = useState("");
  const [listing, setListing] = useState<FolderListing | null>(null);
  const [kind, setKind] = useState<FolderKind>("movie");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    fetch(`/api/library/folders${path ? `?${new URLSearchParams({ path })}` : ""}`, { signal: controller.signal })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error);
        setListing(body);
      })
      .catch((reason) => { if (!controller.signal.aborted) setError(message(reason)); });
    return () => controller.abort();
  }, [path]);

  const add = async () => {
    if (!listing) return;
    setSaving(true);
    setError("");
    try {
      await act({ action: "add", path: listing.path, kind });
      done();
    } catch (reason) {
      setError(message(reason));
      setSaving(false);
    }
  };
  const isHome = listing?.path === listing?.places[0]?.path;
  const row = "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none";

  return (
    <>
      <DialogHeader className="pr-8">
        <DialogTitle className="text-xl font-semibold">Add a folder</DialogTitle>
        <DialogDescription className="text-[15px]">Pick a folder on the computer running this app. Your files are only read, never changed.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3">
        <div className="flex flex-wrap gap-2">
          {listing?.places.map((place) => <Button key={place.path} variant="secondary" className="h-10 px-3.5" onClick={() => setPath(place.path)}>{place.name}</Button>)}
        </div>
        <p className="truncate text-sm text-muted-foreground [direction:rtl] text-left" title={listing?.path}><bdi>{listing?.path ?? "Loading folders…"}</bdi></p>
      </div>
      <div className="min-h-48 overflow-y-auto rounded-xl bg-background p-1.5">
        {listing?.parent && <button type="button" className={cn(row, "text-muted-foreground")} onClick={() => setPath(listing.parent!)}><ArrowUpIcon className="size-5" aria-hidden="true" />Up one folder</button>}
        {listing?.folders.map((folder) => (
          <button key={folder.path} type="button" className={row} onClick={() => setPath(folder.path)}>
            <FolderIcon className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" /><span className="min-w-0 flex-1 truncate">{folder.name}</span><ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        ))}
        {listing && !listing.folders.length && <p className="px-3 py-3 text-muted-foreground">No folders inside this one.</p>}
      </div>
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span id="folder-kind">This folder holds</span>
          <ToggleGroup aria-labelledby="folder-kind" spacing={0} className="rounded-full bg-background p-1" value={[kind]} onValueChange={(value) => { if (value[0]) setKind(value[0] as FolderKind); }}>
            {kinds.map((option) => <ToggleGroupItem key={option.value} value={option.value} className="h-9 rounded-full! px-4! text-[15px] text-muted-foreground aria-pressed:bg-foreground aria-pressed:text-background">{option.label}</ToggleGroupItem>)}
          </ToggleGroup>
        </div>
        {error && <p role="alert" className="text-destructive">{error.replace(/\.$/, "")}.</p>}
        <Button className="h-12 min-w-0 text-base" disabled={!listing || isHome || saving} onClick={add}><span className="truncate">{!listing || isHome ? "Open the folder you want" : `Add “${listing.path.split(/[\\/]/).at(-1) || listing.path}”`}</span></Button>
      </div>
    </>
  );
}

function Identify({ file, done }: { file: LibraryStatus["unmatched"][number]; done: () => void }) {
  const { act } = useLibrary();
  const [query, setQuery] = useState(() => file.name.replace(/\.[^.]+$/, "").replace(/[._]/g, " "));
  const [results, setResults] = useState<Movie[] | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const wanted = query.trim();

  useEffect(() => {
    if (!wanted) return setResults(null);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setError("");
      fetch(`/api/search?${new URLSearchParams({ query: wanted.slice(0, 100) })}`, { signal: controller.signal })
        .then(async (response) => {
          const body = await response.json();
          if (!response.ok) throw new Error(body.error);
          setResults(body.results);
        })
        .catch((reason) => { if (!controller.signal.aborted) setError(message(reason)); });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [wanted]);

  const choose = async (movie: Movie) => {
    setSaving(true);
    setError("");
    try {
      await act({ action: "identify", path: file.path, mediaType: movie.mediaType, id: movie.id });
      done();
    } catch (reason) {
      setError(message(reason));
      setSaving(false);
    }
  };

  return (
    <>
      <DialogHeader className="min-w-0 pr-8">
        <DialogTitle className="text-xl font-semibold">What is this?</DialogTitle>
        <DialogDescription className="text-[15px] break-all">{file.name}</DialogDescription>
      </DialogHeader>
      <label className="relative block">
        <span className="sr-only">Search for the title</span>
        <SearchIcon className="absolute top-3.5 left-3.5 size-5 text-muted-foreground" aria-hidden="true" />
        <Input type="search" className="h-12 pl-11 text-base" value={query} maxLength={100} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <ul className="-mx-2 min-h-60 overflow-y-auto">
        {results?.map((movie) => (
          <li key={titleKey(movie)}>
            <button type="button" disabled={saving} className="flex w-full items-center gap-4 rounded-lg p-2 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none disabled:opacity-60" onClick={() => choose(movie)}>
              <span className="h-18 w-12 shrink-0 overflow-hidden rounded-md bg-muted">{movie.posterPath && <img src={imageUrl(movie.posterPath, "w92")} alt="" className="size-full object-cover" />}</span>
              <span className="min-w-0"><span className="block font-semibold">{movie.title}</span><span className="block text-sm text-muted-foreground">{movie.mediaType === "tv" ? "Show" : "Movie"}, {year(movie)}</span></span>
            </button>
          </li>
        ))}
        {results?.length === 0 && <li className="p-2 text-muted-foreground">Nothing found. Try just the title, without the extra words.</li>}
      </ul>
      {error && <p role="alert" className="text-destructive">{error.replace(/\.$/, "")}.</p>}
    </>
  );
}
