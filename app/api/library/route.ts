import { can } from "@/lib/accounts";
import { route } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { addFolder, getLibrary, identifyFile, libraryVersion, removeFolder, scan, startLibrary } from "@/lib/library";

export const dynamic = "force-dynamic";

export const GET = route("member", async ({ user, query }) => {
  await startLibrary();
  // Browsers ask often, so say when nothing has changed.
  if (query.get("version") === String(libraryVersion())) return new Response(null, { status: 204 });
  const library = await getLibrary();
  // Only admins see where files are kept.
  return can(user.role, "admin") ? library : { ...library, folders: [], unmatched: [], titles: library.titles.map((title) => ({ ...title, files: title.files.map((file) => ({ ...file, name: "" })) })) };
});

export const POST = route("admin", async ({ body }) => {
  const { action, path, kind, mediaType, id } = body;
  if (action === "scan") {
    await startLibrary();
    void scan();
  } else if (action === "add" && typeof path === "string" && (kind === "movie" || kind === "tv" || kind === "mixed")) {
    await addFolder(path, kind);
  } else if (action === "remove" && typeof path === "string") {
    await removeFolder(path);
  } else if (action === "identify" && typeof path === "string" && (mediaType === "movie" || mediaType === "tv") && Number.isInteger(id) && Number(id) > 0) {
    await identifyFile(path, mediaType, Number(id));
  } else throw new AppError("Unknown request");
  return getLibrary();
});
