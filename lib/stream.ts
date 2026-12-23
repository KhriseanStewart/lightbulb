// Server-only: turns a video file into a stream the browser can play, using ffmpeg.
// It works like Jellyfin: play the file as it is if possible, otherwise repackage it, otherwise convert it.
import { type ChildProcess, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { access, mkdir, readFile, rename, rm, stat, statfs, utimes } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import type { User } from "./accounts";
import { dataFolder } from "./db";
import { AppError } from "./errors";
import type { OwnedFile } from "./library";
import { FFMPEG, type Media, type Subtitle, asInput, output, probe, probeOutput } from "./probe";
import type { StreamMode, StreamStart } from "./watch";

type Session = { id: string; userId: number; folder: string; process: ChildProcess | null; mode: StreamMode; seen: number; closed: boolean };
const shared = globalThis as typeof globalThis & { videoStreams?: Map<string, Session>; videoHardware?: Promise<boolean> };
const sessions = (shared.videoStreams ??= new Map<string, Session>());

const cacheFolder = () => path.join(/*turbopackIgnore: true*/ dataFolder(), "cache");
const streamFolder = () => path.join(/*turbopackIgnore: true*/ cacheFolder(), "streams");
const GPU = process.env.VAAPI_DEVICE || "/dev/dri/renderD128";
/** The player checks in every 10 seconds, but browsers slow that down to a minute for tabs in the background. */
const IDLE_MS = 3 * 60_000;
const PER_USER = 3;
const CONVERSIONS = 4;
const SPARE_BYTES = 2e9;

/** Removes what an earlier run left behind, then closes streams nobody is watching. */
export async function cleanUpStreams() {
  await rm(streamFolder(), { recursive: true, force: true }).catch(() => {});
  setInterval(() => {
    for (const session of sessions.values()) if (Date.now() - session.seen > IDLE_MS) void close(session);
  }, 15_000).unref();
  process.once("exit", () => { for (const session of sessions.values()) session.process?.kill("SIGKILL"); });
}

async function close(session: Session) {
  session.closed = true;
  sessions.delete(session.id);
  const { process: child } = session;
  if (child && child.exitCode === null && child.signalCode === null) {
    await new Promise<void>((resolve) => {
      child.once("close", () => resolve());
      child.kill("SIGKILL");
    });
  }
  await rm(session.folder, { recursive: true, force: true }).catch(() => {});
}

/** Whether the graphics chip can do the converting. Tried once, with a tiny test. */
const hasHardware = () => (shared.videoHardware ??= access(GPU)
  .then(() => output(FFMPEG, ["-v", "error", "-nostdin", "-init_hw_device", `vaapi=va:${GPU}`, "-f", "lavfi", "-i", "color=s=640x360:d=0.2", "-vf", "format=nv12,hwupload", "-c:v", "h264_vaapi", "-f", "null", "-"], 20_000))
  .then(() => true, () => false));

function convertArgs(media: Media, wanted: number, hardware: boolean) {
  // Converting on the processor is slow, so it aims lower.
  const height = Math.min(wanted || 1080, hardware ? 1080 : 720);
  const { width: w = 1920, height: h = 1080 } = media.video;
  const scale = Math.min(1, (height * 16) / 9 / w, height / h);
  const even = (value: number) => Math.max(2, Math.round((value * scale) / 2) * 2);
  const size = `w=${even(w)}:h=${even(h)}`;
  const rate = height > 720 ? 6 : height > 480 ? 3.5 : 1.5;
  const rates = ["-maxrate", `${rate * 1.5}M`, "-bufsize", `${rate * 3}M`, "-force_key_frames", "expr:gte(t,n_forced*4)"];
  // HDR colors look washed out on ordinary screens unless they are mapped down.
  const plainColors = "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p";
  if (!hardware) return { input: [], video: ["-vf", media.hdr ? `scale=${size},${plainColors}` : `scale=${size},format=yuv420p`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-profile:v", "high", ...rates] };
  const device = ["-init_hw_device", `vaapi=va:${GPU}`, "-filter_hw_device", "va"];
  return {
    input: media.hdr ? device : [...device, "-hwaccel", "vaapi", "-hwaccel_device", "va", "-hwaccel_output_format", "vaapi"],
    // Formats the chip cannot read arrive as ordinary pictures, which "hwupload" sends to it.
    video: ["-vf", media.hdr ? `scale=${size},${plainColors},format=nv12,hwupload` : `format=nv12|p010|vaapi,hwupload,scale_vaapi=${size}:format=nv12`, "-c:v", "h264_vaapi", "-rc_mode", "VBR", "-b:v", `${rate}M`, "-profile:v", "high", ...rates],
  };
}

/** Repackaged video can only begin at a complete picture, so find the one at or before this moment. */
async function pictureBefore(file: string, media: Media, at: number) {
  if (at < 1) return 0;
  const found = await probeOutput(["-select_streams", String(media.video.index), "-read_intervals", `${at.toFixed(3)}%+#1`, "-show_entries", "packet=pts_time", "-of", "csv=p=0", asInput(file)]).catch(() => "");
  const time = Number.parseFloat(found) - media.startTime;
  return time >= 0 && time <= at + 0.1 ? time : at;
}

export async function startStream(user: User, file: OwnedFile, input: Record<string, unknown>): Promise<StreamStart> {
  const mode: StreamMode = input.mode === "copy" ? "copy" : "convert";
  const media = await probe(file);
  if (mode === "copy" && !media.videoType) throw new AppError("This video has to be converted first");
  const wantedStart = Number(input.start ?? 0);
  const wantedHeight = Number(input.height ?? 0);
  const track = Number(input.audio ?? 0);
  if (![wantedStart, wantedHeight].every((value) => Number.isFinite(value) && value >= 0) || !Number.isInteger(track) || (media.audio.length > 0 && !media.audio[track])) throw new AppError("The video request is not valid");
  const at = Math.min(wantedStart, Math.max(0, media.duration - 5));

  const mine = [...sessions.values()].filter((session) => session.userId === user.id).sort((a, b) => a.seen - b.seen);
  await Promise.all(mine.slice(0, Math.max(0, mine.length - PER_USER + 1)).map(close));
  if (mode === "convert" && [...sessions.values()].filter((session) => session.mode === "convert" && session.process).length >= CONVERSIONS) throw new AppError("Too many people are watching converted videos right now. Try again in a few minutes", 503);

  const id = randomBytes(16).toString("hex");
  const folder = path.join(/*turbopackIgnore: true*/ streamFolder(), id);
  await mkdir(folder, { recursive: true });
  const { bavail, bsize } = await statfs(folder);
  if (bavail * bsize < SPARE_BYTES) {
    await rm(folder, { recursive: true, force: true });
    throw new AppError("The server’s disk is almost full, so it can’t prepare this video", 507);
  }
  const session: Session = { id, userId: user.id, folder, process: null, mode, seen: Date.now(), closed: false };
  sessions.set(id, session);

  try {
    const offset = mode === "copy" ? await pictureBefore(file.path, media, at) : at;
    const hardware = mode === "convert" && (await hasHardware());
    let ready = await launch(session, file.path, media, { offset, track, height: wantedHeight, hardware });
    // The chip turns some files down. The processor takes anything.
    if (!ready && hardware && !session.closed) ready = await launch(session, file.path, media, { offset, track, height: wantedHeight, hardware: false });
    if (!ready) throw new AppError(session.closed ? "This video was closed" : "The server couldn’t prepare this video. The file may be damaged", 422);
    return { stream: id, url: `/api/watch/streams/${id}/index.m3u8`, offset };
  } catch (error) {
    await close(session);
    throw error;
  }
}

/** Starts ffmpeg. Resolves to true once there is something to play, or to false if it gave up first. */
function launch(session: Session, file: string, media: Media, { offset, track, height, hardware }: { offset: number; track: number; height: number; hardware: boolean }): Promise<boolean> {
  if (session.closed) return Promise.resolve(false);
  const converted = session.mode === "convert" ? convertArgs(media, height, hardware) : null;
  const sound = media.audio[track];
  const args = [
    "-hide_banner", "-v", "error", "-nostdin", "-y",
    ...(converted?.input ?? []),
    ...(offset ? ["-ss", offset.toFixed(6)] : []),
    ...(converted ? [] : ["-noaccurate_seek"]),
    // Works a little ahead of the viewer instead of racing through the whole file.
    "-readrate", converted ? "3" : "10", "-readrate_initial_burst", "60",
    "-i", asInput(file),
    "-map", `0:${media.video.index}`, ...(sound ? ["-map", `0:${sound.index}`] : []), "-sn", "-dn", "-map_metadata", "-1", "-map_chapters", "-1",
    ...(converted ? converted.video : ["-c:v", "copy", ...(media.video.codec_name === "hevc" ? ["-tag:v", "hvc1"] : [])]),
    ...(sound ? ["-c:a", "aac", "-ac", "2", "-b:a", "192k", "-ar", "48000", "-af", "aresample=async=1"] : []),
    "-max_muxing_queue_size", "2048",
    "-f", "hls", "-hls_time", "4", "-hls_playlist_type", "event", "-hls_segment_type", "fmp4", "-hls_fmp4_init_filename", "init.mp4",
    "-hls_flags", "temp_file+independent_segments", "-hls_segment_filename", path.join(/*turbopackIgnore: true*/ session.folder, "s%05d.m4s"), path.join(/*turbopackIgnore: true*/ session.folder, "index.m3u8"),
  ];
  return new Promise((resolve) => {
    const child = spawn(FFMPEG, args, { cwd: session.folder, stdio: ["ignore", "ignore", "pipe"] });
    session.process = child;
    let problem = "";
    child.stderr.on("data", (text: Buffer) => { problem = (problem + text).slice(-1000); });
    const list = path.join(/*turbopackIgnore: true*/ session.folder, "index.m3u8");
    // HLS clients can wait a whole segment before refreshing the playlist.
    // Keep a spare segment for playback, especially after a seek into the first one.
    const deadline = Date.now() + 3000;
    const looking = setInterval(() => {
      readFile(list, "utf8").then((playlist) => {
        if (playlist.includes("s00001.m4s") || Date.now() >= deadline) finish(true);
      }, () => {});
    }, 100);
    const tooLong = setTimeout(() => { child.kill("SIGKILL"); }, 45_000);
    const finish = (ready: boolean) => {
      clearInterval(looking);
      clearTimeout(tooLong);
      resolve(ready);
    };
    child.once("error", (error) => { problem = error.message; finish(false); });
    child.once("close", (code) => {
      session.process = null;
      if (code && !session.closed) console.error(`Video problem with ${path.basename(file)}${hardware ? " on the graphics chip" : ""}: ${problem.trim()}`);
      // A very short stream can end before anyone looked.
      access(list).then(() => finish(!code), () => finish(false));
    });
  });
}

function sessionFor(user: User, id: string) {
  const session = sessions.get(id);
  if (!session || session.userId !== user.id) throw new AppError("This stream has ended", 404);
  session.seen = Date.now();
  return session;
}
export function keepStream(user: User, id: unknown) {
  const session = typeof id === "string" ? sessions.get(id) : undefined;
  if (session?.userId === user.id) session.seen = Date.now();
}
export async function stopStream(user: User, id: string) {
  const session = sessions.get(id);
  if (session?.userId === user.id) await close(session);
}

export async function streamFile(user: User, id: string, name: string): Promise<Response> {
  const session = sessionFor(user, id);
  if (name === "index.m3u8") {
    const list = await readFile(path.join(/*turbopackIgnore: true*/ session.folder, name), "utf8").catch(() => { throw new AppError("This stream has ended", 404); });
    // Without this, some players jump to the newest part.
    return new Response(list.replace("#EXTM3U\n", "#EXTM3U\n#EXT-X-START:TIME-OFFSET=0,PRECISE=YES\n"), { headers: { "Content-Type": "application/vnd.apple.mpegurl", "Cache-Control": "no-store" } });
  }
  if (!/^(init\.mp4|s\d{5,7}\.m4s)$/.test(name)) throw new AppError("Not found", 404);
  return sendFile(path.join(/*turbopackIgnore: true*/ session.folder, name), "video/mp4", null, "private, max-age=3600");
}

/** Sends a file, or the part of it a browser asked for. */
export async function sendFile(file: string, type: string, range: string | null, cache = "private, no-cache"): Promise<Response> {
  const info = await stat(file).catch(() => { throw new AppError("This file is no longer here", 404); });
  const headers: Record<string, string> = { "Content-Type": type, "Cache-Control": cache, "Accept-Ranges": "bytes", "X-Accel-Buffering": "no" };
  let start = 0;
  let end = info.size - 1;
  const asked = range && /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (asked && (asked[1] || asked[2])) {
    if (asked[1]) {
      start = Number(asked[1]);
      if (asked[2]) end = Math.min(end, Number(asked[2]));
    } else start = Math.max(0, info.size - Number(asked[2]));
    if (start > end) return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${info.size}` } });
    headers["Content-Range"] = `bytes ${start}-${end}/${info.size}`;
  }
  headers["Content-Length"] = String(end - start + 1);
  const body = info.size ? (Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream) : null;
  return new Response(body, { status: headers["Content-Range"] ? 206 : 200, headers });
}

const making = new Map<string, Promise<string>>();
/** Subtitles as WebVTT. Taking them out of a video means reading all of it, so the result is kept. */
export async function getSubtitles(file: OwnedFile, subtitle: Subtitle): Promise<string> {
  const { source } = subtitle;
  const modified = "file" in source ? (await stat(source.file)).mtimeMs : file.modified;
  const key = createHash("sha256").update(JSON.stringify([file.path, modified, subtitle.track])).digest("hex");
  const folder = path.join(/*turbopackIgnore: true*/ cacheFolder(), "subtitles");
  const target = path.join(/*turbopackIgnore: true*/ folder, `${key}.vtt`);
  const saved = await readFile(target, "utf8").catch(() => null);
  if (saved !== null) {
    await utimes(target, new Date(), new Date()).catch(() => {});
    return saved;
  }
  let work = making.get(key);
  if (!work) {
    work = (async () => {
      await mkdir(folder, { recursive: true });
      const part = path.join(/*turbopackIgnore: true*/ folder, `${key}.part`);
      const from = "file" in source ? ["-i", asInput(source.file)] : ["-i", asInput(file.path), "-map", `0:${source.stream}`];
      await output(FFMPEG, ["-v", "error", "-nostdin", "-y", ...from, "-f", "webvtt", part], 10 * 60_000);
      await rename(part, target);
      return readFile(target, "utf8");
    })().finally(() => making.delete(key));
    making.set(key, work);
  }
  return work.catch((error) => {
    if (error instanceof AppError) throw error;
    throw new AppError("These subtitles can’t be read", 422);
  });
}
