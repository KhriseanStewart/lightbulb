import { pageUser } from "@/lib/auth";
import { Personal } from "../../personal";
export const metadata = { title: "Episode calendar" };
export default async function Page() {
  await pageUser("/calendar");
  return <Personal view="calendar" />;
}
