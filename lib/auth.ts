// Server-only: accounts, sessions and permission checks.
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { cache } from "react";
import { MIN_PASSWORD, type Role, type User, can, colorNames, roles, startViewNames } from "./accounts";
import { all, one, run } from "./db";
import { AppError } from "./errors";
import type { VideoRef } from "./watch";
import { checkPassword, hashPassword } from "./passwords.mjs";
import { fromThisApp } from "./same-origin";

const COOKIE = "lightblub_session";
const SESSION_MS = 30 * 24 * 60 * 60_000;
const columns = "id, username, name, role, color, startView, createdAt, temporary";
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export const needsSetup = () => !one("SELECT 1 FROM users LIMIT 1");

/** The signed-in person, or null. Looked up once per page. */
export const currentUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const user = one<User>(`SELECT ${columns} FROM users WHERE id = (SELECT userId FROM sessions WHERE tokenHash = ? AND expiresAt > ?)`, hash(token), Date.now());
  return user ? { ...user } : null;
});

type Query = Record<string, string | string[] | undefined>;
/**
 * Every page calls this first. Layouts are not enough, because Next.js does not run them again when moving between pages.
 * Signed-out people go to the sign-in page and come back afterwards. People without the role see "not found".
 */
export async function pageUser(path: string, needed: Role = "member", query: Query = {}): Promise<User> {
  const user = await currentUser();
  if (!user) {
    if (needsSetup()) redirect("/setup");
    const search = new URLSearchParams(Object.entries(query).flatMap(([name, value]) => (typeof value === "string" ? [[name, value]] : [])));
    redirect(`/login?${new URLSearchParams({ next: search.size ? `${path}?${search}` : path })}`);
  }
  if (user.temporary && path !== "/profile") redirect("/profile");
  if (!can(user.role, needed)) notFound();
  return user;
}

/** Where to go after signing in. Only pages of this app, so a crafted link cannot send people elsewhere. */
export function localPath(value: unknown) {
  if (typeof value !== "string" || !value.startsWith("/") || !URL.canParse(value, "http://app.invalid")) return "/";
  const url = new URL(value, "http://app.invalid");
  if (url.origin !== "http://app.invalid" || url.pathname.startsWith("//") || /^\/(login|setup|api)(\/|$)/.test(url.pathname)) return "/";
  return url.pathname + url.search;
}

async function startSession(request: Request, userId: number) {
  const token = randomBytes(32).toString("base64url");
  run("INSERT INTO sessions (tokenHash, userId, expiresAt) VALUES (?, ?, ?)", hash(token), userId, Date.now() + SESSION_MS);
  // Home servers often run without HTTPS, where a "secure" cookie would never be sent back.
  const secure = (request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol).startsWith("https");
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: SESSION_MS / 1000 });
}

export async function signOut() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) run("DELETE FROM sessions WHERE tokenHash = ?", hash(token));
  jar.delete(COOKIE);
}

export const text = (value: unknown, label: string, max: number, required = true) => {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (required && !trimmed) throw new AppError(`${label} is required`);
  if (trimmed.length > max) throw new AppError(`${label} must be ${max} characters or fewer`);
  return trimmed;
};
function validPassword(value: unknown) {
  if (typeof value !== "string" || value.length < MIN_PASSWORD) throw new AppError(`Passwords need at least ${MIN_PASSWORD} characters`);
  if (value.length > 200) throw new AppError("Passwords can have up to 200 characters");
  return value;
}
const oneOf = <T extends string>(value: unknown, options: readonly T[], label: string): T => {
  if (!options.includes(value as T)) throw new AppError(`${label} is not valid`);
  return value as T;
};
const roleNames = roles.map((role) => role.value);

type Input = Record<string, unknown>;

async function insertUser(input: Input, role: Role, onlyIfFirst = false) {
  const username = text(input.username, "Username", 32);
  if (!/^[\p{L}\p{N}._-]{2,}$/u.test(username)) throw new AppError("Usernames need 2 or more letters, numbers, dots, dashes or underscores");
  const name = text(input.name, "Name", 40, false) || username;
  const password = await hashPassword(validPassword(input.password));
  try {
    const result = run(
      `INSERT INTO users (username, name, password, role, createdAt, temporary) SELECT ?, ?, ?, ?, ?, ? ${onlyIfFirst ? "WHERE NOT EXISTS (SELECT 1 FROM users)" : ""}`,
      username, name, password, role, Date.now(), onlyIfFirst ? 0 : 1,
    );
    if (!result.changes) throw new AppError("This server already has an admin. Sign in instead", 409);
    return Number(result.lastInsertRowid);
  } catch (error) {
    if (error instanceof Error && error.message.includes("UNIQUE")) throw new AppError("That username is taken", 409);
    throw error;
  }
}

export async function setUp(request: Request, input: Input) {
  if (!needsSetup()) throw new AppError("This server already has an admin. Sign in instead", 409);
  await startSession(request, await insertUser(input, "admin", true));
}

// Slows down password guessing. Held in memory, so a restart clears it.
const failures = new Map<string, { count: number; until: number }>();

export async function signIn(request: Request, input: Input) {
  const username = text(input.username, "Username", 32);
  if (typeof input.password !== "string" || input.password.length > 200) throw new AppError("Password is required");
  const key = username.toLowerCase();
  const failed = failures.get(key);
  if (failed && failed.until > Date.now()) throw new AppError(`Too many tries. Wait ${Math.ceil((failed.until - Date.now()) / 1000)} seconds and try again`, 429);
  // Count the try before checking it, so many at once cannot slip through.
  if (failures.size > 10_000) failures.clear();
  const count = (failed?.count ?? 0) + 1;
  failures.set(key, { count, until: count >= 5 ? Date.now() + Math.min(15 * 60_000, 15_000 * 2 ** (count - 5)) : 0 });

  const user = one<{ id: number; password: string }>("SELECT id, password FROM users WHERE username = ?", username);
  // Do the same work for an unknown name, so the timing does not reveal who exists.
  if (!user) await hashPassword(input.password);
  if (!user || !(await checkPassword(input.password, user.password))) throw new AppError("That username or password isn’t right", 401);
  failures.delete(key);
  await startSession(request, user.id);
}

export function updateProfile(user: User, input: Input) {
  const name = input.name === undefined ? user.name : text(input.name, "Name", 40);
  const color = input.color === undefined ? user.color : oneOf(input.color, colorNames, "Color");
  const startView = input.startView === undefined ? user.startView : oneOf(input.startView, startViewNames, "Start page");
  run("UPDATE users SET name = ?, color = ?, startView = ? WHERE id = ?", name, color, startView, user.id);
  return { ...user, name, color, startView };
}

export async function changePassword(request: Request, user: User, input: Input) {
  const next = validPassword(input.newPassword);
  const stored = one<{ password: string }>("SELECT password FROM users WHERE id = ?", user.id)!.password;
  if (typeof input.currentPassword !== "string" || input.currentPassword.length > 200 || !(await checkPassword(input.currentPassword, stored))) throw new AppError("Your current password isn’t right");
  if (next === input.currentPassword) throw new AppError("Choose a different password");
  run("UPDATE users SET password = ?, temporary = 0 WHERE id = ?", await hashPassword(next), user.id);
  // Signs out every other device.
  run("DELETE FROM sessions WHERE userId = ?", user.id);
  await startSession(request, user.id);
}

export const listUsers = () => all<User>(`SELECT ${columns} FROM users ORDER BY createdAt`);
export const addUser = (input: Input) => insertUser(input, oneOf(input.role, roleNames, "Role"));

const keepAnAdmin = (id: number) => {
  if (!one("SELECT 1 FROM users WHERE role = 'admin' AND id <> ?", id)) throw new AppError("There has to be at least one admin");
};
const find = (id: number) => {
  const user = one<User>(`SELECT ${columns} FROM users WHERE id = ?`, id);
  if (!user) throw new AppError("That person no longer has an account", 404);
  return user;
};

export async function updateUser(id: number, input: Input) {
  find(id);
  if (input.role !== undefined) {
    const role = oneOf(input.role, roleNames, "Role");
    if (role !== "admin") keepAnAdmin(id);
    run("UPDATE users SET role = ? WHERE id = ?", role, id);
  }
  if (input.password !== undefined) {
    const password = await hashPassword(validPassword(input.password));
    run("UPDATE users SET password = ?, temporary = 1 WHERE id = ?", password, id);
    run("DELETE FROM sessions WHERE userId = ?", id);
  }
}

export function removeUser(id: number, by: User) {
  if (id === by.id) throw new AppError("You can’t remove your own account");
  find(id);
  keepAnAdmin(id);
  run("DELETE FROM users WHERE id = ?", id);
}

type Params = Record<string, string>;
export type Call = { request: Request; user: User; params: Params; query: URLSearchParams; body: Input };

/**
 * Wraps an API route: checks where the call came from and who is calling, then
 * turns the result into JSON. Pass null for the few routes open to everyone.
 */
export function route(needed: Role | null, handler: (call: Call) => unknown) {
  return async (request: Request, context: { params: Promise<Params> }) => {
    const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
    if (!fromThisApp(request)) return fail("Not allowed", 403);
    try {
      const user = await currentUser();
      if (user?.temporary && needed && new URL(request.url).pathname !== "/api/me") return fail("Change your temporary password in Profile first", 403);
      if (needed && !user) return fail("Sign in first", 401);
      if (needed && !can(user!.role, needed)) return fail("You don’t have permission to do that", 403);
      const hasBody = request.method !== "GET" && request.headers.get("content-type")?.startsWith("application/json");
      const body = hasBody ? await request.json().catch(() => null) : {};
      if (!body || typeof body !== "object" || Array.isArray(body)) return fail("The request could not be read", 400);
      // Open routes must not rely on `user`.
      const result = await handler({ request, user: user!, params: (await context.params) ?? {}, query: new URL(request.url).searchParams, body });
      return result instanceof Response ? result : NextResponse.json(result ?? { ok: true });
    } catch (error) {
      if (error instanceof AppError) return fail(error.message, error.status);
      console.error(error);
      return fail("Something went wrong on the server", 500);
    }
  };
}

const wholeNumber = (value: unknown) => {
  const number = Number(value ?? 0);
  if (!Number.isInteger(number) || number < 0 || number > 100_000) throw new AppError("The episode is not valid");
  return number;
};
/** A movie, or one episode of a show. Movies have season 0 and episode 0. */
export function videoOf(params: Params, { season, episode }: { season?: unknown; episode?: unknown }): VideoRef {
  const title = titleOf(params.type, params.id);
  return title.mediaType === "movie" ? { ...title, season: 0, episode: 0 } : { ...title, season: wholeNumber(season), episode: wholeNumber(episode) };
}

export function titleOf(mediaType: unknown, id: unknown) {
  if (mediaType !== "movie" && mediaType !== "tv") throw new AppError("The title is not valid");
  const number = Number(id);
  if (!Number.isInteger(number) || number < 1 || number > 1e10) throw new AppError("The title is not valid");
  return { mediaType, id: number } as const;
}
