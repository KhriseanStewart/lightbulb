import { pageUser } from "@/lib/auth";
import { ConnectionsPage } from "../../../../connections-page";

export const metadata = { title: "Connections" };

export default async function Page() {
  await pageUser("/admin/connections", "admin");
  return <ConnectionsPage />;
}
