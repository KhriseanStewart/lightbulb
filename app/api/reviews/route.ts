import { route, text, titleOf } from "@/lib/auth";
import { getActivity, saveReview } from "@/lib/requests";

export const dynamic = "force-dynamic";

export const PUT = route("member", ({ user, body }) => {
  const { mediaType, id } = titleOf(body.mediaType, body.id);
  saveReview(user, mediaType, id, body.rating, text(body.text, "Review", 2000, false));
  return getActivity(mediaType, id);
});
