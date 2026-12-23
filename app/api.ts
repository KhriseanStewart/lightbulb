let leaving = false;
/** Signs out with a full page load, so nothing of this account stays in the browser's memory. */
export function signOut() {
  leaving = true;
  return api("/api/auth", "POST", { action: "logout" }).finally(() => window.location.assign("/login"));
}
/** The session ended by itself. Loading the page again leads to the sign-in page, and back here afterwards. */
export function sessionEnded() {
  if (!leaving) window.location.reload();
}

/** Calls the app's own server. Throws an error whose message can be shown to the person. */
export async function api<T>(path: string, method = "GET", body?: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { method, signal, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error("The server did not answer");
  }
  const result = await response.json().catch(() => null);
  if (response.status === 401 && path !== "/api/auth") sessionEnded();
  if (!response.ok) throw new Error(result?.error ?? "Something went wrong");
  return result as T;
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong").replace(/\.$/, "") + ".";
