import { pageUser } from "@/lib/auth";
import { FoldersPage } from "../../../../folders-page";

export const metadata = { title: "Media folders" };

export default async function Page() {
  await pageUser("/admin/folders", "admin");
  return <FoldersPage />;
}
