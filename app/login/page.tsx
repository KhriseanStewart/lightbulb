import { redirect } from "next/navigation";
import { currentUser, localPath, needsSetup } from "@/lib/auth";
import { AuthPage } from "../auth-page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in" };

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  if (needsSetup()) redirect("/setup");
  const next = localPath((await searchParams).next);
  if (await currentUser()) redirect(next);
  return <AuthPage setup={false} next={next} />;
}
