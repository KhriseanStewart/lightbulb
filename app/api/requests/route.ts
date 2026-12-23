import { route, titleOf } from "@/lib/auth";
import { addRequest, listRequests } from "@/lib/requests";

export const dynamic = "force-dynamic";

export const GET = route("member", ({ user }) => listRequests(user));
export const POST = route("member", ({ user, body }) => {
  const { mediaType, id } = titleOf(body.mediaType, body.id);
  return addRequest(user, mediaType, id, body.seasons);
});
