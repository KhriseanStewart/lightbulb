import { getConnections, removeConnection, saveConnection, testConnection } from "@/lib/arr";
import { route } from "@/lib/auth";
import { AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export const GET = route("admin", () => getConnections());
export const POST = route("admin", async ({ body }) => {
  const { service, action } = body;
  if (service !== "radarr" && service !== "sonarr") throw new AppError("Unknown service");
  if (action === "test") return testConnection(service, body);
  if (action === "save") await saveConnection(service, body);
  else if (action === "remove") removeConnection(service);
  else throw new AppError("Unknown request");
  return getConnections();
});
