import { route } from "@/lib/auth";
import { listFolders } from "@/lib/library";

export const dynamic = "force-dynamic";

export const GET = route("admin", ({ query }) => listFolders(query.get("path")));
