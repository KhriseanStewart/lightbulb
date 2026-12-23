import { route, titleOf } from "@/lib/auth";
import { getActivity } from "@/lib/requests";

export const dynamic = "force-dynamic";

/** The requests and reviews for one title. */
export const GET = route("member", ({ params }) => {
  const { mediaType, id } = titleOf(params.type, params.id);
  return getActivity(mediaType, id);
});
