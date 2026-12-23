"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import type { TitleRef } from "@/lib/movies";
import { watchPath } from "@/lib/watch";

let fromApp = false;
/** Whether the player was opened from a page of this app, so Back can return to it. */
export const cameFromApp = () => fromApp;

export function PlayLink({ movie, part, ...props }: { movie: TitleRef & { title: string }; part: { season: number; episode: number } } & Omit<ComponentProps<typeof Link>, "href" | "part">) {
  return <Link {...props} href={watchPath(movie, part)} prefetch={false} onClick={() => { fromApp = true; }} />;
}
