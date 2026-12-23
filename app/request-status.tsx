"use client";

import { DownloadIcon } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import type { MediaRequest } from "@/lib/accounts";
import { cn } from "@/lib/utils";

const looks: Record<MediaRequest["status"], { label: string; className: string }> = {
  pending: { label: "Waiting for approval", className: "bg-[#f7c65b]/15 text-[#f7c65b]" },
  sending: { label: "Sending", className: "bg-[#8fc9ff]/15 text-[#8fc9ff]" },
  approved: { label: "Approved", className: "bg-[#8fc9ff]/15 text-[#8fc9ff]" },
  available: { label: "Available", className: "bg-[#8fe3b0]/15 text-[#8fe3b0]" },
  declined: { label: "Declined", className: "bg-muted text-muted-foreground" },
  failed: { label: "Needs attention", className: "bg-destructive/15 text-destructive" },
};

type RequestState = Pick<MediaRequest, "status" | "progress" | "transfer">;

export function RequestStatus({ request }: { request: RequestState }) {
  const { status, progress, transfer } = request;
  const phase = status === "approved" && transfer;
  return (
    <Badge variant="secondary" className={cn("h-7 gap-1.5 px-3 text-[13px] tabular-nums", looks[status].className)}>
      {phase === "Downloading" && <DownloadIcon aria-hidden="true" className="size-4" />}
      {phase || looks[status].label}{phase && progress !== null && ` · ${progress}%`}
    </Badge>
  );
}

export function DownloadBar({ request, title }: { request: RequestState; title: string }) {
  if (request.status !== "approved" || request.progress === null) return null;
  return <Progress value={request.progress} aria-label={`${title} download`} className="mt-1 w-full max-w-72 [&_[data-slot=progress-indicator]]:bg-[#8fc9ff]" />;
}

/** "Season 1", or "Seasons 1–3, 5". */
export function seasonText(seasons: number[]) {
  const runs: number[][] = [];
  for (const season of seasons) {
    const last = runs.at(-1);
    if (last && last.at(-1) === season - 1) last.push(season);
    else runs.push([season]);
  }
  return `${seasons.length === 1 ? "Season" : "Seasons"} ${runs.map((run) => (run.length > 1 ? `${run[0]}–${run.at(-1)}` : run[0])).join(", ")}`;
}
