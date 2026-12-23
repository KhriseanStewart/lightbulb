import { route, videoOf } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { probe } from "@/lib/probe";
import { ownedVideo } from "@/lib/progress";
import { getSubtitles } from "@/lib/stream";

export const dynamic = "force-dynamic";

export const GET = route("member", async ({ params, query }) => {
  const { part } = await ownedVideo(videoOf(params, { season: query.get("season"), episode: query.get("episode") }));
  // Only tracks found by the server are used, never a name straight from the address.
  const subtitle = (await probe(part.file)).subtitles.find(({ track }) => track === query.get("track"));
  if (!subtitle) throw new AppError("Those subtitles don’t exist", 404);
  return new Response(await getSubtitles(part.file, subtitle), { headers: { "Content-Type": "text/vtt; charset=utf-8", "Cache-Control": "private, no-cache" } });
});
