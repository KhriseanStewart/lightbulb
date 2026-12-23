import { pageUser } from "@/lib/auth";
import { SearchView } from "../../browse";

export const metadata = { title: "Search" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await pageUser("/search", "member", await searchParams);
  return <SearchView />;
}
