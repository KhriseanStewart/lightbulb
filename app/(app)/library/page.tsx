import { pageUser } from "@/lib/auth";
import { LibraryPage } from "../../library-page";

export const metadata = { title: "Library" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await pageUser("/library", "member", await searchParams);
  return <LibraryPage />;
}
