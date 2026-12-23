"use client";
import { EpisodeStatus } from "./personal";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { type MediaRequest, can } from "@/lib/accounts";
import { imageUrl } from "@/lib/movies";
import { cn } from "@/lib/utils";
import { PageHeading } from "./account-shell";
import { api, messageOf } from "./api";
import { setPageParams, useApp, usePageParams } from "./app-context";
import { DownloadBar, RequestStatus, seasonText } from "./request-status";
import { TitleLink, year } from "./titles";

const filters: { value: string; label: string; statuses: MediaRequest["status"][] }[] = [
  { value: "all", label: "All", statuses: [] },
  { value: "waiting", label: "Waiting", statuses: ["pending", "failed"] },
  { value: "active", label: "In progress", statuses: ["sending", "approved"] },
  { value: "available", label: "Available", statuses: ["available"] },
];

export function RequestsPage() {
  const user = useApp().profile;
  const [requests, setRequests] = useState<MediaRequest[] | null>(null);
  const show = usePageParams("/requests").get("show");
  const filter = filters.some(({ value }) => value === show) ? show! : "all";
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState("");
  const admin = can(user.role, "admin");
  const moderator = can(user.role, "moderator");

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const load = async () => {
      try {
        const next = await api<MediaRequest[]>("/api/requests");
        if (!stopped) setRequests(next);
      } catch (reason) {
        if (!stopped) setError(messageOf(reason));
      }
      if (!stopped) timer = setTimeout(load, 10_000);
    };
    load();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);

  const act = async (request: MediaRequest, action: "approve" | "decline" | "remove") => {
    setBusy(request.id);
    setError("");
    try {
      if (action === "remove") await api(`/api/requests/${request.id}`, "DELETE");
      else await api(`/api/requests/${request.id}`, "POST", { action });
    } catch (reason) {
      setError(messageOf(reason));
    }
    await api<MediaRequest[]>("/api/requests").then(setRequests).catch(() => {});
    setBusy(0);
  };

  const shown = requests?.filter((request) => filter === "all" || filters.find(({ value }) => value === filter)?.statuses.includes(request.status));
  return (
    <>
      <PageHeading title="Requests" description={moderator ? "Everything people have asked for." : "Everything you’ve asked for."} />
      <ToggleGroup aria-label="Show" spacing={0} className="-mb-3 max-w-full overflow-x-auto rounded-full bg-card p-1" value={[filter]} onValueChange={(value) => { if (value[0]) setPageParams({ show: value[0] === "all" ? null : value[0] }); }}>
        {filters.map((option) => <ToggleGroupItem key={option.value} value={option.value} className="h-9 rounded-full! px-4! text-[15px] text-muted-foreground aria-pressed:bg-foreground aria-pressed:text-background">{option.label}</ToggleGroupItem>)}
      </ToggleGroup>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {!requests && !error && <Skeleton className="h-72 rounded-xl" />}
      {shown && shown.length > 0 && (
        <div className="-mt-3 overflow-hidden rounded-2xl bg-card">
          <ul className="divide-y">
            {shown.map((request) => (
              <li key={request.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3 px-4 py-4 sm:px-5 md:grid-cols-[auto_minmax(0,1fr)_auto]">
                <TitleLink movie={request.movie} className="h-24 w-16 self-start overflow-hidden rounded-lg bg-muted" aria-label={`Open ${request.movie.title}`}>
                  {request.movie.posterPath && <img src={imageUrl(request.movie.posterPath, "w185")} alt="" className="size-full object-cover" />}
                </TitleLink>
                <div className="grid min-w-0 justify-items-start gap-1.5">
                  <p className="max-w-full truncate font-semibold">{request.movie.title} <span className="font-normal text-muted-foreground">{year(request.movie)}</span></p>
                  <p className="text-sm text-muted-foreground">{[request.seasons.length ? seasonText(request.seasons) : null, moderator ? `by ${request.user.name}` : null, new Date(request.createdAt).toLocaleDateString("en-US", { dateStyle: "medium" })].filter(Boolean).join(", ")}</p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><RequestStatus request={request} />{request.detail && <span className="text-sm text-muted-foreground">{request.detail}</span>}</div>
                  {request.seasons.length>0 && ["approved","available"].includes(request.status) && <EpisodeStatus id={request.id}/>}
                  <DownloadBar request={request} title={request.movie.title} />
                  {request.error && <p className="text-sm text-destructive">{request.error}.</p>}
                </div>
                <div className="col-start-2 flex flex-wrap gap-2 md:col-start-auto">
                  {admin && (request.status === "pending" || request.status === "failed") && (
                    <>
                      <Button className="h-10 px-4" disabled={busy === request.id} onClick={() => act(request, "approve")}>{request.status === "failed" ? "Try again" : "Approve"}</Button>
                      <Button variant="secondary" className="h-10 px-4" disabled={busy === request.id} onClick={() => act(request, "decline")}>Decline</Button>
                    </>
                  )}
                  {(admin ? !["pending", "failed", "sending"].includes(request.status) : request.user.id === user.id && request.status === "pending") && <Button variant="ghost" className="h-10 px-3 text-muted-foreground" disabled={busy === request.id} onClick={() => act(request, "remove")}>{admin ? "Clear" : "Cancel request"}<span className="srOnly"> for {request.movie.title}</span></Button>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
      {shown?.length === 0 && (
        <div className="grid justify-items-start gap-5 text-muted-foreground">
          <p>{requests?.length ? "Nothing here right now." : "No requests yet. Open any movie or show that isn’t in the library and choose “Request”."}</p>
          {!requests?.length && <Link href="/home" className={cn(buttonVariants(), "h-11 px-5 text-[15px]")}>Find something</Link>}
        </div>
      )}
    </>
  );
}
