import type { ReactNode } from "react";
import { currentUser } from "@/lib/auth";
import { CatalogError, getHome } from "@/lib/catalog";
import { getList } from "@/lib/requests";
import { AppShell } from "../app-shell";

export const dynamic = "force-dynamic";

const loadHome = () => getHome().catch((error) => {
  if (!(error instanceof CatalogError)) console.error(error);
  return { error: error instanceof CatalogError ? error.message : "Something went wrong on the server" };
});

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await currentUser();
  // Each page sends signed-out people to the sign-in page. See pageUser in lib/auth.ts.
  if (!user) return children;
  return <AppShell user={user} savedList={user.temporary ? [] : getList(user)} home={user.temporary ? Promise.resolve({error:"Change your password first"}) : loadHome()}>{children}</AppShell>;
}
