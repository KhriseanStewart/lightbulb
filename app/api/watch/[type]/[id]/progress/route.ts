import { route, videoOf } from "@/lib/auth";
import { ownedVideo, saveProgress } from "@/lib/progress";
import { live, viewers } from "@/lib/active";
import { keepStream } from "@/lib/stream";

export const dynamic = "force-dynamic";

/** Saves where someone is, and keeps their stream open. */
export const PUT = route("member", async ({ request, user, params, body }) => {
  const video = videoOf(params, body);
  keepStream(user, body.stream);
  const { movie } = await ownedVideo(video);
  const agent = request.headers.get("user-agent") ?? "";
  const device = agent.match(/iPhone|iPad|Android|Windows|Macintosh|Linux/i)?.[0] ?? "Browser";
  live();
  const key = [
    user.id,
    video.mediaType,
    video.id,
    video.season,
    video.episode,
    typeof body.stream === "string" && /^[a-f0-9]{32}$/.test(body.stream) ? body.stream : agent,
  ].join("/");
  if (body.active === true)
    viewers.set(key, {
      name: user.name,
      title: movie.title + (video.season ? " S" + video.season + " E" + video.episode : ""),
      device,
      quality: Number(body.quality) > 0 ? Number(body.quality) + "p" : "Original",
      at: Date.now(),
    });
  else viewers.delete(key);
  saveProgress(user, video, body);
});
