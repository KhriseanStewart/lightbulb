export const dynamic = "force-dynamic";
/** For Docker's health check. Says nothing about the server's contents. */
export const GET = () => Response.json({ ok: true });
