/** Runs once when the server starts, so the library is watched before anyone opens the app. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startLibrary } = await import("./lib/library");
    void startLibrary();
    const { cleanUpStreams } = await import("./lib/stream");
    void cleanUpStreams();
    if (process.env.NEXT_PHASE !== "phase-production-build") {
      const { checkDownloads } = await import("./lib/requests");
      const poll = async () => {
        try { await checkDownloads(); } catch { console.error("Download check failed"); }
        setTimeout(poll, 60000).unref();
      };
      setTimeout(poll, 15000).unref();
    }
  }
}
