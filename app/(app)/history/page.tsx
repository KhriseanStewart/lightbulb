import { pageUser } from "@/lib/auth";
import { Personal } from "../../personal";
export const metadata = { title: "Watch history" };
export default async function Page() {
  await pageUser("/history");
  return <Personal view="history" />;
}
