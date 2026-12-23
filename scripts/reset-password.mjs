// Sets a new random password for someone who is locked out:
//   node scripts/reset-password.mjs <username>
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { hashPassword } from "../lib/passwords.mjs";

const username = process.argv[2];
const file = path.join(process.env.APP_DATA_DIR ?? "data", "lightblub.db");
if (!username || !existsSync(file)) {
  console.error(username ? `No database at ${file}` : "Usage: node scripts/reset-password.mjs <username>");
  process.exit(1);
}
const database = new DatabaseSync(file);
database.exec("PRAGMA busy_timeout = 5000");
const user = database.prepare("SELECT id FROM users WHERE username = ?").get(username);
if (!user) {
  console.error(`There is no user called ${username}`);
  process.exit(1);
}
const password = randomBytes(9).toString("base64url");
database.prepare("UPDATE users SET password = ?, temporary = 1 WHERE id = ?").run(await hashPassword(password), user.id);
database.prepare("DELETE FROM sessions WHERE userId = ?").run(user.id);
console.log(`New password for ${username}: ${password}`);
