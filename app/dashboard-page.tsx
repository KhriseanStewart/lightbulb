"use client";
import { Operations } from "./operations";

import Link from "next/link";
import { useEffect, useState } from "react";
import { FileQuestionIcon, FolderPlusIcon, HardDriveIcon, InboxIcon, type LucideIcon, PlugIcon, RefreshCwIcon } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import type { Connection, MediaRequest, User } from "@/lib/accounts";
import type { SystemStatus } from "@/lib/movies";
import { cn } from "@/lib/utils";
import { Group, PageHeading, Row } from "./account-shell";
import { api, messageOf } from "./api";
import { plural, useLibrary } from "./library";

const platforms: Record<string, string> = { darwin: "macOS", linux: "Linux", win32: "Windows" };

function size(bytes: number) {
  const gigabytes = bytes / 1e9;
  if (gigabytes < 10) return `${gigabytes.toFixed(1)} GB`;
  return gigabytes >= 1000 ? `${(gigabytes / 1000).toFixed(1)} TB` : `${Math.round(gigabytes)} GB`;
}

function duration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (days) return `${days}d ${hours % 24}h`;
  if (hours) return `${hours}h ${minutes % 60}m`;
  return minutes ? `${minutes}m` : "under a minute";
}

type Data = { status: SystemStatus; connections: Connection[]; people: number; waiting: number };
type Todo = { icon: LucideIcon; title: string; description: string; action: string; href: string };

export function DashboardPage() {
  const { library } = useLibrary();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    const get = <T,>(path: string) => api<T>(path, "GET", undefined, controller.signal);
    setChecking(true);
    setError("");
    Promise.all([get<SystemStatus>("/api/status"), get<Connection[]>("/api/connections"), get<User[]>("/api/users"), get<MediaRequest[]>("/api/requests")])
      .then(([status, connections, people, requests]) => setData({ status, connections, people: people.length, waiting: requests.filter((request) => request.status === "pending" || request.status === "failed").length }))
      .catch((reason) => { if (!controller.signal.aborted) setError(messageOf(reason)); })
      .finally(() => { if (!controller.signal.aborted) setChecking(false); });
    return () => controller.abort();
  }, [attempt]);

  const heading = (
    <PageHeading title="Dashboard" description={data ? `Version ${data.status.server.version} on ${platforms[data.status.server.platform] ?? data.status.server.platform}, up for ${duration(data.status.server.uptimeSeconds)}` : "Checking the server"}>
      <Button variant="secondary" className="h-10 px-4 text-[15px]" disabled={checking} onClick={() => setAttempt(attempt + 1)}><RefreshCwIcon className={cn(checking && "animate-spin")} />Refresh</Button>
    </PageHeading>
  );
  if (error && !data) return <>{heading}<p role="alert" className="text-destructive">{error}</p></>;
  if (!data || !library) return <>{heading}<Skeleton className="h-24 rounded-2xl" /><Skeleton className="h-60 rounded-2xl" /></>;

  const { storage, services } = data.status;
  const low = storage ? storage.free / storage.total < 0.1 : false;
  const shows = library.titles.filter((title) => title.movie.mediaType === "tv").length;
  const todos: Todo[] = [];
  if (!library.hasFolders) todos.push({ icon: FolderPlusIcon, title: "Add your media folders", description: "So the app knows which movies and shows you have", action: "Add folders", href: "/admin/folders" });
  for (const { service, saved } of data.connections) {
    if (!saved) todos.push({ icon: PlugIcon, title: service === "radarr" ? "Connect Radarr" : "Connect Sonarr", description: service === "radarr" ? "Movie requests need it" : "Show requests need it", action: "Connect", href: "/admin/connections" });
  }
  if (data.waiting) todos.push({ icon: InboxIcon, title: `${plural(data.waiting, "request")} waiting`, description: "Approve or decline what people asked for", action: "Review", href: "/requests?show=waiting" });
  if (library.unmatched.length) todos.push({ icon: FileQuestionIcon, title: `${plural(library.unmatched.length, "file")} not recognized`, description: "Tell the app what they are", action: "Identify", href: "/admin/folders" });

  return (
    <>
      {heading}
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <dl className="grid grid-cols-2 gap-y-5 border-y py-5 sm:grid-cols-4 sm:divide-x">
        {[["Movies", library.titles.length - shows], ["Shows", shows], ["People", data.people], ["Open requests", data.waiting]].map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse sm:px-5 sm:first:pl-0"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-3xl font-bold tracking-tight tabular-nums">{value.toLocaleString("en-US")}</dd></div>
        ))}
      </dl>
      {todos.length > 0 && (
        <Group title="To do">
          {todos.map((todo) => <Row key={todo.title} icon={<todo.icon />} title={todo.title} description={todo.description}><Link href={todo.href} className={cn(buttonVariants(), "h-10 px-4")}>{todo.action}<span className="srOnly">: {todo.title}</span></Link></Row>)}
        </Group>
      )}
      <Operations />
      <details className="rounded-xl bg-card p-4"><summary className="cursor-pointer font-semibold">Media files and sizes</summary><div className="mt-3 max-h-80 overflow-auto">{library.titles.flatMap(t=>t.files.map((file,i)=><div key={t.movie.title+file.name+i} className="flex justify-between gap-4 border-b py-2 text-sm"><span className="break-all">{file.name}</span><span className="shrink-0">{file.size===null?"Unknown":size(file.size)}</span></div>))}</div></details>
      {storage && (
        <Group title="Storage">
          <Row icon={<HardDriveIcon />} title={`${size(storage.free)} free`} description={`${low ? "Running low. " : ""}${size(storage.total - storage.free)} used of ${size(storage.total)}`}>
            <Progress value={((storage.total - storage.free) / storage.total) * 100} aria-label="Storage used" className={cn("w-44 max-sm:w-full **:data-[slot=progress-track]:h-2", low && "**:data-[slot=progress-indicator]:bg-destructive")} />
          </Row>
        </Group>
      )}
      <Group title="Services">
        {services.map((service) => (
          <Row key={service.name} title={service.name} description={service.role} className="py-3.5">
            <span className={cn("flex items-center gap-2 text-[15px]", service.running ? "text-[#8fe3b0]" : "text-muted-foreground")}><span className={cn("size-2 rounded-full", service.running ? "bg-current" : "border border-current")} aria-hidden="true" />{service.running ? "Connected" : "Not connected"}</span>
          </Row>
        ))}
      </Group>
    </>
  );
}
