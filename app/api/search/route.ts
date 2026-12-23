import { route } from "@/lib/auth";
import { searchTitles } from "@/lib/catalog";
import { AppError } from "@/lib/errors";
import { type Filters, eras, genres, noFilters, ratings, sorts, types } from "@/lib/search";

export const dynamic = "force-dynamic";

const allowed: Record<keyof Filters, readonly string[]> = {
  type: types.map((option) => option.value),
  genre: ["any", ...genres.map((genre) => genre.slug)],
  era: eras.map((option) => option.value),
  rating: ratings.map((option) => option.value),
  sort: sorts.map((option) => option.value),
};

export const GET = route("member", ({ query: params }) => {
  const page = Number(params.get("page") ?? "1");
  if (!Number.isInteger(page) || page < 1 || page > 500) {
    throw new AppError("page must be an integer from 1 to 500");
  }
  const query = params.get("query")?.trim() ?? "";
  if (query.length > 100) {
    throw new AppError("query must be 100 characters or fewer");
  }
  const filters: Record<string, string> = { ...noFilters };
  for (const [name, values] of Object.entries(allowed)) {
    const value = params.get(name);
    if (value === null) continue;
    if (!values.includes(value)) {
      throw new AppError(`${name} must be one of: ${values.join(", ")}`);
    }
    filters[name] = value;
  }
  return searchTitles(query, filters as Filters, page);
});
