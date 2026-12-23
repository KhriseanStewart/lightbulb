// Server-only: gathers what the dashboard shows.
import { execFile } from "node:child_process";
import { statfs } from "node:fs/promises";
import { promisify } from "node:util";
import packageJson from "@/package.json";
import { pingService, serviceUrl } from "./arr";
import type { ServiceStatus, SystemStatus } from "./movies";

type Service = { name: string; role: string; url: string; path: string; matches: (body: string) => boolean };

const pingOk = (body: string) => /"status":\s*"OK"/i.test(body);

// Each check looks for the service's own reply, so another app on the same port does not count.
const services: Service[] = [
  { name: "Jellyfin", role: "Plays your library", url: process.env.JELLYFIN_URL ?? "http://127.0.0.1:8096", path: "/System/Info/Public", matches: (body) => /Jellyfin/i.test(body) },
  { name: "Prowlarr", role: "Manages indexers", url: process.env.PROWLARR_URL ?? "http://127.0.0.1:9696", path: "/ping", matches: pingOk },
  { name: "qBittorrent", role: "Handles downloads", url: process.env.QBITTORRENT_URL ?? "http://127.0.0.1:8080", path: "/", matches: (body) => /qBittorrent/i.test(body) },
];

async function check({ name, role, url, path, matches }: Service): Promise<ServiceStatus> {
  let address = url;
  try {
    address = new URL(url).origin; // Leaves out any username or password.
    const started = performance.now();
    const response = await fetch(new URL(path, url), { cache: "no-store", signal: AbortSignal.timeout(2500) });
    const running = matches(await response.text());
    return { name, role, address, running, responseMs: running ? Math.round(performance.now() - started) : null };
  } catch {
    return { name, role, address: URL.canParse(url) ? address : "Invalid address", running: false, responseMs: null };
  }
}

/** Radarr and Sonarr count as connected only when the saved API key works. */
async function checkConnection(service: "radarr" | "sonarr"): Promise<ServiceStatus> {
  const started = performance.now();
  const running = await pingService(service);
  const facts = service === "radarr" ? { name: "Radarr", role: "Manages movies" } : { name: "Sonarr", role: "Manages shows" };
  return { ...facts, address: new URL(serviceUrl(service)).origin, running, responseMs: running ? Math.round(performance.now() - started) : null };
}

export async function diskSpace(): Promise<SystemStatus["storage"]> {
  const mediaFolder = process.env.MEDIA_DATA_DIR;
  const read = async (path: string, isMediaFolder: boolean) => {
    // Node's statfs gives wrong sizes for some network and shared drives, so prefer df.
    const output = await promisify(execFile)("df", ["-kP", path], { timeout: 5000 }).then((result) => result.stdout, () => "");
    const sizes = /\s(\d+)\s+(\d+)\s+(\d+)\s+\d+%/.exec(output);
    if (sizes) return { free: Number(sizes[3]) * 1024, total: Number(sizes[1]) * 1024, isMediaFolder };
    const disk = await statfs(path);
    return { free: disk.bavail * disk.bsize, total: disk.blocks * disk.bsize, isMediaFolder };
  };
  // Until a media folder exists, report the disk the app itself runs on.
  return (mediaFolder ? read(mediaFolder, true) : Promise.reject(new Error("No media folder")))
    .catch(() => read(process.cwd(), false))
    .catch(() => null);
}

export async function getStatus(): Promise<SystemStatus> {
  const [checked, storage] = await Promise.all([Promise.all([checkConnection("radarr"), checkConnection("sonarr"), ...services.map(check)]), diskSpace()]);
  return {
    services: checked,
    storage,
    server: { version: packageJson.version, node: process.versions.node, platform: process.platform, uptimeSeconds: Math.floor(process.uptime()) },
  };
}
