import { pageUser } from "@/lib/auth";
import { ProfilePage } from "../../../profile-page";

export const metadata = { title: "Profile" };

export default async function Page() {
  await pageUser("/profile");
  return <ProfilePage />;
}
