"use client";
import { useEffect, useState } from "react";
import { api, messageOf } from "./api";
type Job = { id: number; title: string; service: string; percent: number | null; status: string };
type Snapshot = { downloads: Job[]; partial: boolean; streams: { name: string; title: string; device: string; quality: string }[] };
export function Operations() {
  const [snapshot, set] = useState<Snapshot | null>(null);
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
  const load = () =>
    api<Snapshot>("/api/operations")
      .then(set)
      .catch((e) => fail(messageOf(e)));
  useEffect(() => {
    void load();
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, []);
  async function act(job: Job, action: string) {
    if (
      action === "cancel" &&
      !confirm(
        "Remove this entire transfer from the download client? This may discard partially downloaded files for the whole season.",
      )
    )
      return;
    lock(true);
    fail("");
    try {
      await api("/api/operations", "POST", { service: job.service, id: job.id, action });
      await load();
    } catch (e) {
      fail(messageOf(e));
    } finally {
      lock(false);
    }
  }
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-semibold">Watching now</h2>
      {snapshot?.streams.map((s, i) => (
        <article key={i} className="rounded-xl bg-card p-4">
          <strong>
            {s.name} · {s.title}
          </strong>
          <p className="text-sm text-muted-foreground">
            {s.device} · {s.quality}
          </p>
        </article>
      ))}
      {snapshot && !snapshot.streams.length && <p className="text-muted-foreground">No active streams</p>}
      <h2 className="pt-3 text-xl font-semibold">Downloads</h2>
      {error && <p role="alert">{error}</p>}
      {snapshot?.partial && <p>Some queues are unavailable.</p>}
      {snapshot && !snapshot.downloads.length && !snapshot.partial && <p className="text-muted-foreground">Queue empty</p>}
      {snapshot?.downloads.map((j) => (
        <article key={j.service + j.id} className="space-y-2 rounded-xl bg-card p-4">
          <p className="break-all">{j.title}</p>
          <p className="text-sm text-sky-300">
            {j.service} · {j.status} {j.percent !== null && j.percent + "%"}
          </p>
          <div className="flex flex-wrap gap-2">
            {["pause", "resume", "retry", "cancel"].map((a) => (
              <button key={a} disabled={busy} className="rounded-lg border px-3 py-2 text-sm capitalize" onClick={() => act(j, a)}>
                {a}
              </button>
            ))}
          </div>
        </article>
      ))}
    </section>
  );
}
