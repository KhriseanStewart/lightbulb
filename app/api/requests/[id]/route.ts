import { route } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { approve, decline, removeRequest } from "@/lib/requests";

export const dynamic = "force-dynamic";

export const POST = route("admin", ({ params, body }) => {
  if (body.action === "approve") return approve(Number(params.id));
  if (body.action === "decline") return decline(Number(params.id));
  throw new AppError("Unknown request");
});
export const DELETE = route("member", ({ user, params }) => removeRequest(user, Number(params.id)));
