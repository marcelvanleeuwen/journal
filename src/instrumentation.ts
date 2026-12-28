// Runs once when the server starts.
export async function register() {
  // Only in the Node.js server, not while building and not in the Edge runtime.
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  const { startAutoSync } = await import("./lib/auto-sync");
  startAutoSync();
}
