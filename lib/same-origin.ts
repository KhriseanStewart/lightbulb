/**
 * Stops other websites from using this app through the visitor's browser.
 * Who the visitor is gets checked separately, in lib/auth.ts.
 */
export function fromThisApp(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site === "same-origin") return true;
  if (site && site !== "same-origin" && site !== "none") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  return URL.canParse(origin) && [request.headers.get("host"), request.headers.get("x-forwarded-host")].includes(new URL(origin).host);
}
