import { route } from "@/lib/auth";
import { all } from "@/lib/db";
import { getShow, getMovie } from "@/lib/catalog";
import { getList } from "@/lib/requests";
import { getLibrary } from "@/lib/library";
import { upcoming } from "@/lib/arr";
import type { TitleRef } from "@/lib/movies";
const key = (t: TitleRef) => t.mediaType + t.id;
export const GET = route("member", async ({ user, query }) => {
  if (query.get("view") === "calendar") return upcoming();
  const recent = all<TitleRef & { season: number; episode: number; updatedAt: number; watched: number }>(
    "SELECT mediaType,tmdbId AS id,season,episode,updatedAt,watched FROM progress WHERE userId=? AND (position>0 OR watched=1) ORDER BY updatedAt DESC LIMIT 200",
    user.id,
  );
  if (query.get("view") === "history") {
    const library = await getLibrary();
    return recent
      .map((row) => ({ ...row, movie: library.titles.find((t) => key(t.movie) === key(row))?.movie }))
      .filter((r) => r.movie);
  }
  const seeds = [...recent, ...getList(user)];
  const seen = new Set(seeds.map(key));
  const unique = seeds.filter((s, i) => seeds.findIndex((other) => key(other) === key(s)) === i).slice(0, 4);
  const picks = await Promise.all(
    unique.map((s) => (s.mediaType === "tv" ? getShow(s.id) : getMovie(s.id)).then((d) => d.similar).catch(() => [])),
  );
  return Array.from({ length: 12 }, (_, i) => picks.map((group) => group[i]))
    .flat()
    .filter((m) => {
      if (!m?.posterPath || seen.has(key(m))) return false;
      seen.add(key(m));
      return true;
    })
    .slice(0, 18);
});
