import { route } from "@/lib/auth";
import { diskSpace } from "@/lib/status";
import { all, run } from "@/lib/db";
export const GET = route("member", async ({ user }) => {
  if (user.role === "admin") {
    const disk = await diskSpace().catch(() => null);
    if (disk && disk.free < disk.total * 0.1)
      run(
        "INSERT INTO notices(userId,message,created) SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM notices WHERE userId=? AND message LIKE 'Low storage%' AND created>?)",
        user.id,
        "Low storage · " + (disk.free / 1e9).toFixed(1) + " GB free",
        Date.now(),
        user.id,
        Date.now() - 86400000,
      );
  }
  return all("SELECT id,message,seen FROM notices WHERE userId=? ORDER BY id DESC LIMIT 30", user.id);
});
export const PATCH = route("member", ({ user, body }) => {
  run("UPDATE notices SET seen=1 WHERE userId=? AND id<=?", user.id, Number(body.id));
});
