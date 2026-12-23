import { pageUser } from "@/lib/auth";
import { RequestsPage } from "../../../requests-page";

export const metadata = { title: "Requests" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await pageUser("/requests", "member", await searchParams);
  return <RequestsPage />;
}
