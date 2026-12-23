import { route } from "@/lib/auth";
import { live } from "@/lib/active";
import { transfers, cancelTransfer } from "@/lib/arr";
import { AppError } from "@/lib/errors";
import { readFile } from "node:fs/promises";
import path from "node:path";

export const GET = route("admin", async () => {
  const queues = await Promise.allSettled(
    (["sonarr", "radarr"] as const).map(async (service) =>
      (await transfers(service)).map(({ id, title, status, size, sizeleft }) => ({
        id,
        title,
        status,
        service,
        percent: size ? Math.round(100 * (1 - sizeleft / size)) : null,
      })),
    ),
  );
  return {
    streams: live(),
    downloads: queues.flatMap((q) => (q.status === "fulfilled" ? q.value : [])),
    partial: queues.some((q) => q.status === "rejected"),
  };
});
export const POST = route("admin", async ({ body }) => {
  const { service, id, action } = body;
  if ((service !== "sonarr" && service !== "radarr") || typeof id !== "number" || !Number.isInteger(id))
    throw new AppError("Invalid transfer");
  const item = (await transfers(service)).find((row) => row.id === id);
  if (!item) throw new AppError("Transfer has ended", 404);
  if (action === "cancel") return cancelTransfer(service, id);
  if (action !== "pause" && action !== "resume" && action !== "retry") throw new AppError("Invalid action");
  if (!item.downloadId || !/^([a-f0-9]{40}|[a-f0-9]{64})$/i.test(item.downloadId)) throw new AppError("No torrent for this item");
  const root = process.env.CREDENTIALS_DIRECTORY;
  if (!root || !process.env.QBITTORRENT_URL) throw new AppError("Download controls need a qBittorrent connection");
  const auth = JSON.parse(await readFile(path.join(/*turbopackIgnore: true*/ root, "qbit"), "utf8"));
  const origin = new URL(process.env.QBITTORRENT_URL).origin;
  const post = async (endpoint: string, data: Record<string, string>, cookie = "") => {
    const response = await fetch(origin + "/api/v2/" + endpoint, {
      method: "POST",
      headers: { origin, cookie },
      body: new URLSearchParams(data),
      redirect: "error",
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) throw new AppError("qBittorrent rejected the action");
    return response;
  };
  const cookie = (await post("auth/login", { username: auth.username, password: auth.password })).headers
    .get("set-cookie")
    ?.split(";")[0];
  if (!cookie) throw new AppError("Check the qBittorrent connection");
  try {
    const hashes = item.downloadId.toLowerCase();
    if (action === "retry") await post("torrents/reannounce", { hashes }, cookie);
    await post(action === "pause" ? "torrents/stop" : "torrents/start", { hashes }, cookie);
  } finally {
    await post("auth/logout", {}, cookie).catch(() => {});
  }
});
