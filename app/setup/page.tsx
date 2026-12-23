import { redirect } from "next/navigation";
import { needsSetup } from "@/lib/auth";
import { AuthPage } from "../auth-page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Set up" };

/** Only open until the first admin exists. */
export default function Setup() {
  if (!needsSetup()) redirect("/login");
  return <AuthPage setup />;
}
