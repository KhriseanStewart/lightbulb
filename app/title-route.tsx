// Server-only: the page behind /movies/… and /shows/….
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { currentUser, pageUser } from "@/lib/auth";
import { CatalogError, getMovie, getShow } from "@/lib/catalog";
import { titleFromPath } from "@/lib/movies";
import { TitlePage } from "./title-details";

async function load(path: string) {
  const title = titleFromPath(path);
  if (!title) notFound();
  try {
    return await (title.mediaType === "tv" ? getShow(title.id) : getMovie(title.id));
  } catch (error) {
    if (!(error instanceof CatalogError)) throw error;
    if (error.status === 404) notFound();
    return error.message;
  }
}

export async function titleMetadata(path: string): Promise<Metadata> {
  if (!(await currentUser())) return {};
  const details = await load(path);
  return typeof details === "string" ? {} : { title: details.title };
}

export async function TitleRoute({ path }: { path: string }) {
  await pageUser(path);
  const details = await load(path);
  if (typeof details !== "string") return <TitlePage key={path} details={details} />;
  return <div className="failure"><h1>This title didn’t load</h1><p>{details}. Check the server’s internet connection, then try again.</p><a className="button primary" href={path}>Try again</a></div>;
}
