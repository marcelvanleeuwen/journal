import "server-only";
import { okxConfig } from "./okx.ts";
import { syncDue } from "./sync-due.ts";
import { getSyncState, syncOrders } from "./sync.ts";

const HOUR = 60 * 60 * 1000;

/** Whether the server syncs by itself. Set AUTO_SYNC=false to turn it off. */
export function autoSyncEnabled() {
  return process.env.AUTO_SYNC !== "false" && okxConfig().credentials !== null;
}

/**
 * Checks every hour whether a sync is due and runs it. With several servers (Flux Orbit) each one checks, but the
 * lock in syncOrders and the time of the last sync make sure it runs about once a day.
 */
export function startAutoSync() {
  if (!autoSyncEnabled()) {
    console.log("Automatic sync is off (AUTO_SYNC=false or no OKX API key).");
    return;
  }
  const check = async () => {
    try {
      const state = await getSyncState();
      if (!syncDue(state?.lastSuccessAt, state?.lastSyncAt)) return;
      const result = await syncOrders();
      console.log(`Automatic sync: ${result.ok ? "" : "failed: "}${result.message}`);
    } catch (error) {
      console.error("Automatic sync crashed", error);
    }
  };
  // Give the server (and the database) a moment after start.
  setTimeout(check, 2 * 60 * 1000).unref();
  setInterval(check, HOUR).unref();
  console.log("Automatic sync is on: once a day.");
}
