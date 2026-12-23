import { route } from "@/lib/auth";
import { getContinue } from "@/lib/progress";

export const dynamic = "force-dynamic";

export const GET = route("member", ({ user }) => getContinue(user));
