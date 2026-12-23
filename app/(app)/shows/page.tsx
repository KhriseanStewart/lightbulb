import { pageUser } from "@/lib/auth";
import { TypeView } from "../../browse";

export const metadata = { title: "Shows" };

export default async function Page() {
  await pageUser("/shows");
  return <TypeView type="tv" />;
}
