import { route } from "@/lib/auth";
import { getGenreTiles } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export const GET = route("member", async () => ({ genres: await getGenreTiles() }));
