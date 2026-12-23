import { route, videoOf } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { probe } from "@/lib/probe";
import { ownedVideo } from "@/lib/progress";
import { sendFile } from "@/lib/stream";

export const dynamic = "force-dynamic";

/** The video file itself, for browsers that can play it as it is. */
export const GET = route("member", async ({ request, params, query }) => {
  const { part } = await ownedVideo(videoOf(params, { season: query.get("season"), episode: query.get("episode") }));
  const { directType } = await probe(part.file);
  if (!directType) throw new AppError("This video can’t be played as it is");
  return sendFile(part.file.path, directType.split(";")[0], request.headers.get("range"));
});
