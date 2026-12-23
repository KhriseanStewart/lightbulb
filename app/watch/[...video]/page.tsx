import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { currentUser, pageUser } from "@/lib/auth";
import { ownedFiles } from "@/lib/library";
import { titleFromPath } from "@/lib/movies";
import { inOrder } from "@/lib/progress";
import type { VideoRef } from "@/lib/watch";
import { Player } from "../../player";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ video: string[] }> };

/** Reads /watch/movies/603-the-matrix or /watch/shows/1396-breaking-bad/s1e2. */
async function find({ params }: Props) {
  const [type, title, part, ...rest] = (await params).video;
  const ref = titleFromPath(`/${type}/${title}`);
  const numbers = /^s(\d{1,4})e(\d{1,5})$/.exec(part ?? "");
  if (!ref || rest.length || (ref.mediaType === "tv" ? !numbers : part !== undefined)) return null;
  const video: VideoRef = { ...ref, season: Number(numbers?.[1] ?? 0), episode: Number(numbers?.[2] ?? 0) };
  const owned = await ownedFiles(video.mediaType, video.id);
  return owned && inOrder(owned.files).some((item) => item.season === video.season && item.episode === video.episode) ? { video, movie: owned.movie } : null;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const found = (await currentUser()) && (await find(props));
  return found ? { title: found.movie.title } : {};
}

export default async function Watch(props: Props) {
  await pageUser(`/watch/${(await props.params).video.join("/")}`);
  const found = await find(props);
  if (!found) notFound();
  return <Player movie={found.movie} first={found.video} />;
}
