import { route, titleOf } from "@/lib/auth";
import { clearList, getList, setListed } from "@/lib/requests";

export const dynamic = "force-dynamic";

export const GET = route("member", ({ user }) => getList(user));
export const PUT = route("member", async ({ user, body }) => {
  const { mediaType, id } = titleOf(body.mediaType, body.id);
  await setListed(user, mediaType, id, body.listed === true);
  return getList(user);
});
export const DELETE = route("member", ({ user }) => {
  clearList(user);
  return [];
});
