"use client";

import { Menu } from "@base-ui/react/menu";
import Link from "next/link";
import { useEffect, useState } from "react";
import { type MediaRequest, type User, can } from "@/lib/accounts";
import { cn } from "@/lib/utils";
import { api } from "./api";
import { Icon } from "./icons";
import { useLibrary } from "./library";

export const avatarColors = {
  Mist: "#dfe3ee",
  Amber: "#f7c65b",
  Coral: "#ff9a86",
  Rose: "#f5a3c7",
  Violet: "#bdaeff",
  Sky: "#8fc9ff",
  Mint: "#8fe3b0",
} satisfies Record<User["color"], string>;
export type AvatarColor = User["color"];

export function ProfileAvatar({ profile, className }: { profile: Pick<User, "name" | "color">; className?: string }) {
  return (
    <span className={cn("grid size-10 shrink-0 place-items-center rounded-full text-base leading-none font-bold text-[#0b0c10]", className)} style={{ background: avatarColors[profile.color] ?? avatarColors.Mist }} aria-hidden="true">
      {[...profile.name.trim()][0]?.toUpperCase() ?? "?"}
    </span>
  );
}

export function ProfileMenu({ profile, signOut }: { profile: User; signOut: () => void }) {
  const [open, setOpen] = useState(false);
  const { library } = useLibrary();
  const [waiting, setWaiting] = useState(0);
  const admin = can(profile.role, "admin");

  useEffect(() => {
    if (!admin) return;
    // The count is a hint. The requests page itself reports a failed check.
    api<MediaRequest[]>("/api/requests").then((requests) => setWaiting(requests.filter((request) => request.status === "pending" || request.status === "failed").length)).catch(() => {});
  }, [open, admin]);

  return (
    // Non-modal, so opening it does not lock scrolling or shift the page.
    <Menu.Root open={open} onOpenChange={setOpen} modal={false}>
      <Menu.Trigger className="profileButton" aria-label={`Account menu for ${profile.name}`}><ProfileAvatar profile={profile} />{waiting > 0 && <span className="waitingDot"><span className="srOnly">{waiting} requests waiting</span></span>}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className="menuPosition" align="end" sideOffset={10} collisionPadding={12}>
          <Menu.Popup className="menu">
            <Menu.LinkItem className="menuProfile" closeOnClick render={<Link href="/profile" />}>
              <ProfileAvatar profile={profile} />
              <span className="menuName"><strong>{profile.name}</strong><span>View profile</span></span>
              <Icon name="right" />
            </Menu.LinkItem>
            <Menu.Separator className="menuLine" />
            <Menu.LinkItem className="menuItem" closeOnClick render={<Link href="/library" />}>
              <Icon name="folder" />Library
              {library && library.titles.length > 0 && <span className="menuHint">{library.titles.length} {library.titles.length === 1 ? "title" : "titles"}</span>}
            </Menu.LinkItem>
            <Menu.LinkItem className="menuItem" closeOnClick render={<Link href="/requests" />}>
              <Icon name="inbox" />Requests
              {waiting > 0 && <span className="menuHint">{waiting} waiting</span>}
            </Menu.LinkItem>
            <Menu.LinkItem className="menuItem" closeOnClick render={<Link href="/history" />}><Icon name="play" />Watch history</Menu.LinkItem>
            <Menu.LinkItem className="menuItem" closeOnClick render={<Link href="/calendar" />}><Icon name="folder" />Episode calendar</Menu.LinkItem>
            {admin && (
              <Menu.LinkItem className="menuItem" closeOnClick render={<Link href="/admin" />}><Icon name="dashboard" />Dashboard</Menu.LinkItem>
            )}
            <Menu.LinkItem className="menuItem" closeOnClick render={<Link href="/preferences" />}><Icon name="sliders" />Preferences</Menu.LinkItem>
            <Menu.Separator className="menuLine" />
            <Menu.Item className="menuItem danger" onClick={signOut}><Icon name="signOut" />Sign out</Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
