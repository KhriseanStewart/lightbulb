"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useRef } from "react";
import { FolderIcon, InboxIcon, LayoutDashboardIcon, type LucideIcon, PlugIcon, SlidersHorizontalIcon, UserIcon, UsersIcon } from "lucide-react";
import { type Role, can } from "@/lib/accounts";
import { cn } from "@/lib/utils";
import { useApp } from "./app-context";

type Item = { href: string; label: string; icon: LucideIcon };
const groups: { title: string; needs: Role; items: Item[] }[] = [
  {
    title: "Account",
    needs: "member",
    items: [
      { href: "/requests", label: "Requests", icon: InboxIcon },
      { href: "/profile", label: "Profile", icon: UserIcon },
      { href: "/preferences", label: "Preferences", icon: SlidersHorizontalIcon },
    ],
  },
  {
    title: "Server",
    needs: "admin",
    items: [
      { href: "/admin", label: "Dashboard", icon: LayoutDashboardIcon },
      { href: "/admin/folders", label: "Media folders", icon: FolderIcon },
      { href: "/admin/connections", label: "Connections", icon: PlugIcon },
      { href: "/admin/people", label: "People", icon: UsersIcon },
    ],
  },
];

/** The side menu around every account and server page. On phones it is a row that scrolls sideways. */
export function AccountShell({ children }: { children: ReactNode }) {
  const { profile, path } = useApp();
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const row = nav.current;
    const current = row?.querySelector<HTMLElement>("[aria-current]");
    if (row && current) row.scrollLeft = current.offsetLeft - (row.clientWidth - current.clientWidth) / 2;
  }, [path]);

  return (
    <div className="mx-auto grid w-full max-w-[1180px] grid-cols-[minmax(0,1fr)] items-start gap-x-14 gap-y-6 px-(--edge) pt-[calc(var(--bar)+20px)] lg:grid-cols-[210px_minmax(0,1fr)] lg:pt-[calc(var(--bar)+44px)]">
      <nav ref={nav} aria-label="Account and server" className="relative -mx-(--edge) flex gap-1 overflow-x-auto px-(--edge) [scrollbar-width:none] lg:sticky lg:top-[calc(var(--bar)+44px)] lg:mx-0 lg:grid lg:gap-7 lg:overflow-visible lg:px-0">
        {groups.filter((group) => can(profile.role, group.needs)).map((group) => (
          <div key={group.title} className="flex gap-1 lg:grid lg:gap-0.5">
            <h2 className="hidden px-3 pb-1.5 text-sm font-medium text-muted-foreground lg:block">{group.title}</h2>
            {group.items.map((item) => (
              <Link key={item.href} href={item.href} aria-current={path === item.href ? "page" : undefined} className={cn("flex h-10 shrink-0 items-center gap-3 rounded-full px-3.5 text-[15px] font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground lg:rounded-lg lg:px-3", path === item.href && "bg-secondary text-foreground")}>
                <item.icon className="hidden size-[18px] lg:block" aria-hidden="true" />{item.label}
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <div className="grid min-h-[70svh] w-full max-w-[820px] grid-cols-[minmax(0,1fr)] content-start gap-9">{children}</div>
    </div>
  );
}

export function PageHeading({ title, description, children }: { title: string; description?: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
        {description && <p className="mt-1.5 text-base text-muted-foreground" role="status">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </header>
  );
}

/** A titled block of rows. */
export function Group({ title, description, children }: { title?: string; description?: ReactNode; children: ReactNode }) {
  return (
    <section>
      {title && <h2 className="text-lg font-semibold">{title}</h2>}
      {description && <p className="mt-0.5 text-muted-foreground">{description}</p>}
      <div className={cn("divide-y overflow-hidden rounded-2xl bg-card", (title || description) && "mt-3.5")}>{children}</div>
    </section>
  );
}

/** One line in a group: what it is on the left, what to do about it on the right. */
export function Row({ icon, title, description, children, className }: { icon?: ReactNode; title: ReactNode; description?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 sm:px-5", className)}>
      {icon && <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground [&>svg]:size-5" aria-hidden="true">{icon}</span>}
      <div className="min-w-0 flex-1 basis-44">
        <div className="font-medium [overflow-wrap:anywhere]">{title}</div>
        {description && <div className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{description}</div>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
