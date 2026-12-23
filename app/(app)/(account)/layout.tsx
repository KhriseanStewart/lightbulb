import type { ReactNode } from "react";
import { currentUser } from "@/lib/auth";
import { AccountShell } from "../../account-shell";

export default async function AccountLayout({ children }: { children: ReactNode }) {
  // As in the layout above, the page itself sends signed-out people to the sign-in page.
  return (await currentUser()) ? <AccountShell>{children}</AccountShell> : children;
}
