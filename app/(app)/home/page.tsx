import { pageUser } from "@/lib/auth";
import { HomeView } from "../../browse";

export const metadata = { title: "Home" };

export default async function Page() {
  await pageUser("/home");
  return <HomeView />;
}
