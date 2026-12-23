import { route } from "@/lib/auth";
import { getMovies } from "@/lib/catalog";
import { AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export const GET = route("member", ({ query: params }) => {
  const page = Number(params.get("page") ?? "1");
  if (!Number.isInteger(page) || page < 1 || page > 500) {
    throw new AppError("page must be an integer from 1 to 500");
  }
  const query = params.get("query")?.trim() ?? "";
  if (query.length > 100) {
    throw new AppError("query must be 100 characters or fewer");
  }
  return getMovies(query, page);
});
