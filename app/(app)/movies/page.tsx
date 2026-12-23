import { pageUser } from "@/lib/auth";
import { TypeView } from "../../browse";

export const metadata = { title: "Movies" };

export default async function Page() {
  await pageUser("/movies");
  return <TypeView type="movie" />;
}
