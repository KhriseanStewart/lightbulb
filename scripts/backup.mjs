import { DatabaseSync, backup } from "node:sqlite";
import { mkdir, copyFile, readdir, rm, rename } from "node:fs/promises";
import path from "node:path";
process.umask(0o077);
const data = process.env.APP_DATA_DIR || "data";
const root = process.env.BACKUP_DIR || "backups";
const stamp = new Date().toISOString().replaceAll(":", "-");
const folder = path.join(root, stamp);
await mkdir(folder + ".part", { recursive: true, mode: 0o700 });
const db = new DatabaseSync(path.join(data, "lightblub.db"), { readOnly: true });
await backup(db, path.join(folder + ".part", "lightblub.db"));
db.close();
const check = new DatabaseSync(path.join(folder + ".part", "lightblub.db"), { readOnly: true });
if (check.prepare("PRAGMA integrity_check").get().integrity_check !== "ok") throw Error("Backup integrity check failed");
check.close();
await copyFile(path.join(data, "library.json"), path.join(folder + ".part", "library.json")).catch((e) => {
  if (e.code !== "ENOENT") throw e;
});
await rename(folder + ".part", folder);
for (const old of (await readdir(root))
  .filter((s) => /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z$/.test(s))
  .sort()
  .slice(0, -14)) {
  await rm(path.join(root, old), { recursive: true });
}
console.log("Verified backup", stamp);
