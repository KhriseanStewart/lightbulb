import { pageUser } from "@/lib/auth";
import { DashboardPage } from "../../../dashboard-page";

export const metadata = { title: "Dashboard" };

export default async function Page() {
  await pageUser("/admin", "admin");
  return <DashboardPage />;
}
