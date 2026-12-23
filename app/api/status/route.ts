import { route } from "@/lib/auth";
import { getStatus } from "@/lib/status";

export const dynamic = "force-dynamic";

export const GET = route("admin", () => getStatus());
