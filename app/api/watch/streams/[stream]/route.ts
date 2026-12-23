import { route } from "@/lib/auth";
import { stopStream } from "@/lib/stream";

export const dynamic = "force-dynamic";

export const DELETE = route("member", ({ user, params }) => stopStream(user, params.stream));
