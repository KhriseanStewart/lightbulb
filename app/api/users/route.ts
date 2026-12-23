import { addUser, listUsers, route } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const GET = route("admin", () => listUsers());
export const POST = route("admin", async ({ body }) => {
  await addUser(body);
  return listUsers();
});
