import { route } from "@/lib/auth";
import { getMovie } from "@/lib/catalog";
import { AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export const GET = route("member", ({ params }) => {
  if (!/^\d{1,10}$/.test(params.id)) throw new AppError("id must be a number");
  return getMovie(Number(params.id));
});
