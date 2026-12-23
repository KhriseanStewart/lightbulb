// Server-only: accounts, requests, reviews and settings, in one SQLite file.
import { chmodSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

export const dataFolder = () => process.env.APP_DATA_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "data");

// Each entry runs once, in order. Add new ones at the end and never edit an old one.
const migrations = [
  `CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL,
    password TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('member', 'moderator', 'admin')),
    color TEXT NOT NULL DEFAULT 'Mist',
    startView TEXT NOT NULL DEFAULT 'home',
    createdAt INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE sessions (
    tokenHash TEXT PRIMARY KEY,
    userId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expiresAt INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX sessionsByUser ON sessions(userId);
  CREATE TABLE settings (name TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
  CREATE TABLE requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    userId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    mediaType TEXT NOT NULL CHECK (mediaType IN ('movie', 'tv')),
    tmdbId INTEGER NOT NULL,
    movie TEXT NOT NULL,
    seasons TEXT NOT NULL,
    status TEXT NOT NULL,
    error TEXT,
    externalId INTEGER,
    createdAt INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX requestsByTitle ON requests(mediaType, tmdbId);
  CREATE TABLE reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    userId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    mediaType TEXT NOT NULL,
    tmdbId INTEGER NOT NULL,
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    text TEXT NOT NULL,
    updatedAt INTEGER NOT NULL,
    UNIQUE (userId, mediaType, tmdbId)
  ) STRICT;
  CREATE TABLE lists (
    userId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    mediaType TEXT NOT NULL,
    tmdbId INTEGER NOT NULL,
    movie TEXT NOT NULL,
    addedAt INTEGER NOT NULL,
    PRIMARY KEY (userId, mediaType, tmdbId)
  ) STRICT;`,
  // Movies use season 0 and episode 0. Positions are in seconds.
  `CREATE TABLE progress (
    userId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    mediaType TEXT NOT NULL CHECK (mediaType IN ('movie', 'tv')),
    tmdbId INTEGER NOT NULL,
    season INTEGER NOT NULL,
    episode INTEGER NOT NULL,
    position REAL NOT NULL,
    duration REAL NOT NULL,
    watched INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL,
    PRIMARY KEY (userId, mediaType, tmdbId, season, episode)
  ) STRICT;`,
  // Save the show atomically with the request. Later approvals never undo a manual removal.
  `CREATE TRIGGER save_requested_show AFTER INSERT ON requests
    WHEN NEW.mediaType = 'tv'
    BEGIN
      INSERT INTO lists (userId, mediaType, tmdbId, movie, addedAt)
      VALUES (NEW.userId, NEW.mediaType, NEW.tmdbId, NEW.movie, NEW.createdAt)
      ON CONFLICT(userId, mediaType, tmdbId) DO NOTHING;
    END;
    INSERT INTO lists (userId, mediaType, tmdbId, movie, addedAt)
    SELECT userId, mediaType, tmdbId, movie, createdAt FROM requests
    WHERE mediaType = 'tv' AND status IN ('pending', 'approved', 'sending')
    ORDER BY createdAt DESC
    ON CONFLICT(userId, mediaType, tmdbId) DO NOTHING;`,
  `ALTER TABLE users ADD COLUMN temporary INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE notices(id INTEGER PRIMARY KEY,userId INTEGER REFERENCES users(id) ON DELETE CASCADE,message TEXT NOT NULL,created INTEGER NOT NULL,seen INTEGER DEFAULT 0);
  CREATE TRIGGER notify_admin AFTER INSERT ON requests WHEN NEW.status='pending' BEGIN
    INSERT INTO notices(userId,message,created) SELECT id,(SELECT name FROM users WHERE id=NEW.userId)||' requested '||json_extract(NEW.movie,'$.title'), NEW.createdAt FROM users WHERE role='admin' AND id!=NEW.userId;
  END;
  CREATE TRIGGER notify_member AFTER UPDATE OF status ON requests WHEN OLD.status!=NEW.status AND NEW.status IN ('approved','available','declined','failed') BEGIN
    INSERT INTO notices(userId,message,created) VALUES(NEW.userId,json_extract(NEW.movie,'$.title')||' · '||CASE NEW.status WHEN 'available' THEN 'Ready to watch' WHEN 'approved' THEN 'Approved' WHEN 'declined' THEN 'Declined' ELSE 'Needs attention' END,unixepoch()*1000);
  END;`,
];

function open() {
  const folder = dataFolder();
  mkdirSync(folder, { recursive: true });
  const file = path.join(/*turbopackIgnore: true*/ folder, "lightblub.db");
  const database = new DatabaseSync(file);
  // It holds password hashes and API keys, so only this user may read it.
  chmodSync(file, 0o600);
  database.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  const { user_version: version } = database.prepare("PRAGMA user_version").get() as { user_version: number };
  for (let index = version; index < migrations.length; index++) {
    database.exec(`BEGIN; ${migrations[index]} PRAGMA user_version = ${index + 1}; COMMIT;`);
  }
  // A restart in the middle of handing over a request leaves it unsent.
  database.exec("UPDATE requests SET status = 'failed', error = 'The app restarted before this was sent' WHERE status = 'sending'");
  database.prepare("DELETE FROM sessions WHERE expiresAt < ?").run(Date.now());
  return database;
}

const shared = globalThis as typeof globalThis & { appDatabase?: DatabaseSync };
const db = () => (shared.appDatabase ??= open());

export const all = <T>(sql: string, ...values: SQLInputValue[]) => db().prepare(sql).all(...values) as T[];
export const one = <T>(sql: string, ...values: SQLInputValue[]) => db().prepare(sql).get(...values) as T | undefined;
export const run = (sql: string, ...values: SQLInputValue[]) => db().prepare(sql).run(...values);

export function getSetting<T>(name: string): T | null {
  const row = one<{ value: string }>("SELECT value FROM settings WHERE name = ?", name);
  return row ? (JSON.parse(row.value) as T) : null;
}
export const saveSetting = (name: string, value: unknown) =>
  run("INSERT INTO settings (name, value) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value", name, JSON.stringify(value));
export const removeSetting = (name: string) => run("DELETE FROM settings WHERE name = ?", name);
