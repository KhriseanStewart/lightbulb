import { route, titleOf } from "@/lib/auth";
import { getWatchTitle } from "@/lib/progress";

export const dynamic = "force-dynamic";

/** What can be watched of one title. */
export const GET = route("member", async ({ user, params }) => ({ watch: await getWatchTitle(user, titleOf(params.type, params.id)) }));
