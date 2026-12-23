import { redirect } from "next/navigation";
import { startPaths } from "@/lib/accounts";
import { pageUser } from "@/lib/auth";

/** Opens the start page chosen under Preferences. */
export default async function Start() {
  redirect(startPaths[(await pageUser("/")).startView]);
}
