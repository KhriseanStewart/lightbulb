import { pageUser } from "@/lib/auth";
import { PeoplePage } from "../../../../people-page";

export const metadata = { title: "People" };

export default async function Page() {
  await pageUser("/admin/people", "admin");
  return <PeoplePage />;
}
