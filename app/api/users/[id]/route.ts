import { listUsers, removeUser, route, updateUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const PATCH = route("admin", async ({ params, body }) => {
  await updateUser(Number(params.id), body);
  return listUsers();
});
export const DELETE = route("admin", ({ params, user }) => {
  removeUser(Number(params.id), user);
  return listUsers();
});
