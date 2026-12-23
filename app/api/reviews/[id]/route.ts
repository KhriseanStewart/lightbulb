import { route } from "@/lib/auth";
import { removeReview } from "@/lib/requests";

export const dynamic = "force-dynamic";

export const DELETE = route("member", ({ user, params }) => removeReview(user, Number(params.id)));
