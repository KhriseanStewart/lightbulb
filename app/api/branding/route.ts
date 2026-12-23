import { route } from "@/lib/auth";
import { branding } from "@/lib/branding";
import { removeSetting, saveSetting } from "@/lib/db";
import { AppError } from "@/lib/errors";

export const PATCH = route("member", ({ user, body }) => {
  const server = body.scope === "server";
  if (server && user.role !== "admin") throw new AppError("Admin access required", 403);
  if (!server && body.scope !== "personal") throw new AppError("Invalid scope");
  if (typeof body.name !== "string") throw new AppError("Enter a name");
  const name = body.name.trim().normalize();
  if (name.length > 32 || /[\p{Cc}\u202a-\u202e\u2066-\u2069]|%s/u.test(name)) {
    throw new AppError("Use up to 32 characters without control codes or %s");
  }
  const key = server ? "brand:server" : "brand:user:" + user.id;
  if (name) saveSetting(key, name);
  else removeSetting(key);
  return branding(user);
});
