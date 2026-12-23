import { route } from "@/lib/auth";
import { one } from "@/lib/db";
import { episodeStates } from "@/lib/arr";
export const GET = route("member", ({ query }) => {
  const row = one<{ externalId: number; seasons: string }>(
    "SELECT externalId,seasons FROM requests WHERE id=? AND mediaType='tv' AND status IN ('available','approved')",
    Number(query.get("request")),
  );
  return row?.externalId ? episodeStates(row.externalId, JSON.parse(row.seasons)) : [];
});
