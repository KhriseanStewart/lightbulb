import { route, setUp, signIn, signOut } from "@/lib/auth";
import { AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export const POST = route(null, async ({ request, body }) => {
  if (body.action === "setup") await setUp(request, body);
  else if (body.action === "login") await signIn(request, body);
  else if (body.action === "logout") await signOut();
  else throw new AppError("Unknown request");
});
