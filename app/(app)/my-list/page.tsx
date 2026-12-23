import { pageUser } from "@/lib/auth";
import { MyListView } from "../../browse";

export const metadata = { title: "My List" };

export default async function Page() {
  await pageUser("/my-list");
  return <MyListView />;
}
