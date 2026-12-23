import { route } from "@/lib/auth";
import { streamFile } from "@/lib/stream";

export const dynamic = "force-dynamic";

/** The playlist and pieces of a stream. Only the person who started it can read them. */
export const GET = route("member", ({ user, params }) => streamFile(user, params.stream, params.file));
