import { pageUser } from "@/lib/auth";
import { SettingsPage } from "../../../settings-page";

export const metadata = { title: "Preferences" };

export default async function Page() {
  await pageUser("/preferences");
  return <SettingsPage />;
}
