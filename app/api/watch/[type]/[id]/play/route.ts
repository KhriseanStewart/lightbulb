import { route, videoOf } from "@/lib/auth";
import { getSeason } from "@/lib/catalog";
import { audioLabel, probe } from "@/lib/probe";
import { ownedVideo, positionOf } from "@/lib/progress";
import { startStream } from "@/lib/stream";
import { type PlayInfo, episodeCode } from "@/lib/watch";

export const dynamic = "force-dynamic";

/** What the player needs to know about a movie or an episode. */
export const GET = route("member", async ({ user, params, query }): Promise<PlayInfo> => {
  const video = videoOf(params, { season: query.get("season"), episode: query.get("episode") });
  const { movie, parts, index, part } = await ownedVideo(video);
  const media = await probe(part.file);
  // One file can hold two episodes, so skip to the next file.
  const next = parts.slice(index + 1).find((item) => item.file !== part.file);
  const previous = parts.slice(0, index).findLast((item) => item.file !== part.file);
  const nameOf = async (item: { season: number; episode: number }) => (await getSeason(video.id, item.season).catch(() => null))?.get(item.episode)?.name ?? null;
  const isShow = video.mediaType === "tv";
  const [name, nextName] = await Promise.all([isShow ? nameOf(video) : null, next && isShow ? nameOf(next) : null]);
  return {
    chapters: media.chapters,
    title: movie.title,
    episodeName: isShow ? [episodeCode(video), name].filter(Boolean).join(": ") : null,
    duration: media.duration,
    position: positionOf(user, video),
    directType: media.directType,
    videoType: media.videoType,
    height: media.video.height ?? 0,
    audio: media.audio.map((stream, track) => ({ track, label: audioLabel(stream, track) })),
    subtitles: media.subtitles.map(({ track, label }) => ({ track, label })),
    previous: previous ? { season: previous.season, episode: previous.episode } : null,
    next: next ? { season: next.season, episode: next.episode, name: nextName } : null,
  };
});

/** Starts preparing a stream. */
export const POST = route("member", async ({ user, params, body }) => startStream(user, (await ownedVideo(videoOf(params, body))).part.file, body));
