import { APP_NAME, type User } from "./accounts";
import { getSetting } from "./db";
import { currentUser } from "./auth";
import { cache } from "react";

export function branding(user: User | null) {
  const server = getSetting<string>("brand:server") || APP_NAME;
  const personal = user ? getSetting<string>("brand:user:" + user.id) || "" : "";
  return { server, personal, name: personal || server };
}

export const currentBrand = cache(async () => branding(await currentUser()));
