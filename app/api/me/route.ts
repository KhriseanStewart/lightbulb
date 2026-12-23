import { changePassword, route, updateProfile } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const GET = route("member", ({ user }) => user);
export const PATCH = route("member", async ({ request, user, body }) => {
  if (body.newPassword !== undefined) await changePassword(request, user, body);
  return updateProfile(body.newPassword !== undefined ? { ...user, temporary: 0 } : user, body);
});
