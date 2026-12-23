// Server-only: finds out what is inside a video file, using ffprobe.
import { execFile } from "node:child_process";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { AppError } from "./errors";
import type { OwnedFile } from "./library";

export const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
const FFPROBE = process.env.FFPROBE_PATH || "ffprobe";
/** The "file:" keeps odd file names from being read as options or web addresses. */
export const asInput = (file: string) => `file:${file}`;

type Stream = {
  index: number;
  codec_type: string;
  codec_name?: string;
  codec_tag_string?: string;
  profile?: string;
  level?: number;
  pix_fmt?: string;
  width?: number;
  height?: number;
  channels?: number;
  color_transfer?: string;
  tags?: Record<string, string>;
  disposition?: Record<string, number>;
};
export type Subtitle = { track: string; label: string; source: { stream: number } | { file: string } };
export type Media = {
  chapters: {start:number;end:number;name:string}[];
  duration: number;
  startTime: number;
  video: Stream;
  hdr: boolean;
  audio: Stream[];
  subtitles: Subtitle[];
  directType: string | null;
  videoType: string | null;
};

export function output(command: string, args: string[], timeout = 60_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(command, args, { timeout, maxBuffer: 32 * 1024 * 1024 }, (error, stdout) => {
      if (!error) return resolve(stdout);
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return reject(new AppError("This server can’t play videos yet, because ffmpeg isn’t installed on it", 503));
      reject(error);
    });
  });
}
export const probeOutput = (args: string[]) => output(FFPROBE, ["-v", "error", ...args]);

const two = (value: number) => value.toString(16).padStart(2, "0").toUpperCase();
/** The name browsers use for a video format, so they can say whether they play it. */
function videoCodec({ codec_name, profile = "", level = 0, pix_fmt = "" }: Stream): string | null {
  const depth = /10(le|be)$/.test(pix_fmt) ? 10 : 8;
  if (!/^yuvj?420p(10le)?$/.test(pix_fmt)) return null;
  if (codec_name === "h264" && depth === 8) {
    const kind = /baseline/i.test(profile) ? "42E0" : profile === "Main" ? "4D40" : profile === "High" ? "6400" : null;
    return kind && `avc1.${kind}${two(level > 0 ? level : 40)}`;
  }
  if (codec_name === "hevc") return `hvc1.${depth === 10 ? "2.4" : "1.6"}.L${level > 0 ? level : 120}.B0`;
  if (codec_name === "av1") return `av01.0.${String(level >= 0 ? level : 8).padStart(2, "0")}M.${depth === 10 ? "10" : "08"}`;
  if (codec_name === "vp9") return `vp09.${depth === 10 ? "02" : "00"}.${level > 0 ? level : 41}.${depth === 10 ? "10" : "08"}`;
  return null;
}
function audioCodec({ codec_name, profile = "" }: Stream): string | null {
  if (codec_name === "aac") return /HE-AAC/.test(profile) ? "mp4a.40.5" : "mp4a.40.2";
  return { mp3: "mp3", opus: "opus", vorbis: "vorbis", flac: "flac", ac3: "ac-3", eac3: "ec-3" }[codec_name ?? ""] ?? null;
}

const languages = new Intl.DisplayNames(["en"], { type: "language" });
function language(code: string | undefined) {
  if (!code || code === "und") return null;
  try {
    const name = languages.of(code);
    return name && name.toLowerCase() !== code.toLowerCase() ? name : null;
  } catch {
    return null;
  }
}
const label = (parts: (string | null | undefined | false)[], fallback: string) => [...new Set(parts.filter(Boolean))].join(", ") || fallback;
export function audioLabel(stream: Stream, index: number) {
  const channels = { 1: "mono", 2: "stereo", 6: "5.1", 8: "7.1" }[stream.channels ?? 0];
  return label([language(stream.tags?.language), stream.tags?.title, channels], `Track ${index + 1}`);
}

/** Subtitle files next to the video, such as "Alien.en.srt" beside "Alien.mkv". */
async function besideFile(file: string): Promise<Subtitle[]> {
  const { dir, name } = path.parse(file);
  const entries = await readdir(dir).catch(() => []);
  return entries.filter((entry) => entry.startsWith(`${name}.`) && /\.(srt|vtt|ass|ssa)$/i.test(entry)).sort().map((entry) => {
    const words = entry.slice(name.length + 1).split(".").slice(0, -1);
    return { track: `file:${entry}`, label: label(words.map((word) => language(word.toLowerCase()) ?? word), "Subtitles"), source: { file: path.join(/*turbopackIgnore: true*/ dir, entry) } };
  });
}

const textSubtitles = new Set(["subrip", "ass", "ssa", "webvtt", "mov_text", "text"]);
const known = new Map<string, Promise<Omit<Media, "subtitles"> & { inside: Subtitle[] }>>();

export async function probe({ path: file, modified }: OwnedFile): Promise<Media> {
  const key = `${modified}:${file}`;
  let found = known.get(key);
  if (!found) {
    if (known.size > 500) known.clear();
    found = read(file);
    known.set(key, found);
    found.catch(() => known.delete(key));
  }
  const { inside, ...media } = await found;
  return { ...media, subtitles: [...inside, ...(await besideFile(file))] };
}

async function read(file: string) {
  let result: { chapters?: {start_time:string;end_time:string;tags?:{title?:string}}[]; streams?: Stream[]; format?: { format_name?: string; duration?: string; start_time?: string } };
  try {
    result = JSON.parse(await probeOutput(["-show_chapters","-show_streams", "-show_format", "-of", "json", asInput(file)]));
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError("This file can’t be read. It may be damaged or still downloading", 422);
  }
  const streams = result.streams ?? [];
  // Cover art also counts as a video stream.
  const video = streams.find((stream) => stream.codec_type === "video" && !stream.disposition?.attached_pic);
  const duration = Number(result.format?.duration);
  if (!video || !(duration > 0)) throw new AppError("There is no video in this file", 422);
  const audio = streams.filter((stream) => stream.codec_type === "audio");
  const codec = videoCodec(video);
  const sound = audio[0] ? audioCodec(audio[0]) : "";
  const format = result.format?.format_name ?? "";
  const container = format.includes("mp4") ? "video/mp4" : /\.webm$/i.test(file) ? "video/webm" : null;
  // Browsers only take HEVC in MP4 when it carries this tag.
  const tagged = video.codec_name !== "hevc" || video.codec_tag_string === "hvc1";
  return {
    chapters: (result.chapters ?? []).map(c=>({start:Number(c.start_time),end:Number(c.end_time),name:c.tags?.title ?? ""})),
    duration,
    startTime: Number(result.format?.start_time) || 0,
    video,
    hdr: ["smpte2084", "arib-std-b67"].includes(video.color_transfer ?? ""),
    audio,
    inside: streams.filter((stream) => stream.codec_type === "subtitle" && textSubtitles.has(stream.codec_name ?? "")).map((stream): Subtitle => ({
      track: String(stream.index),
      label: label([language(stream.tags?.language), stream.tags?.title, Boolean(stream.disposition?.forced) && "forced"], "Subtitles"),
      source: { stream: stream.index },
    })),
    directType: container && codec && tagged && sound !== null ? `${container}; codecs="${[codec, sound].filter(Boolean).join(",")}"` : null,
    videoType: codec && `video/mp4; codecs="${codec}"`,
  };
}
