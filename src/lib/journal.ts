import "server-only";
import { getLastPrice, okxConfig } from "./okx.ts";
import { splitPair } from "./orders.ts";
import { analyse } from "./stats.ts";
import { getOrders, getSyncState } from "./sync.ts";

/** Everything the pages show: orders from the database, results, and the current price from OKX. */
export async function loadJournal() {
  const { instId } = okxConfig();
  const [base, quote] = splitPair(instId);
  const [orders, sync, lastPrice] = await Promise.all([getOrders(), getSyncState(), getLastPrice(instId)]);
  const { results, summary } = analyse(orders, base, quote);
  const unrealized = lastPrice && summary.position > 0 ? summary.position * lastPrice - summary.costBasis : null;
  return { instId, base, quote, orders, sync, lastPrice, results, summary, unrealized };
}
