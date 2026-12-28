import "server-only";
import { okxConfig } from "./okx.ts";
import { splitPair } from "./orders.ts";
import { getJournals, getOrders, getSyncState } from "./sync.ts";
import { buildTrades } from "./trades.ts";

/** Everything the pages show: the trades worked out from the stored orders, with your notes. */
export async function loadJournal() {
  const { instId } = okxConfig();
  const [base, quote] = splitPair(instId);
  const [orders, journals, sync] = await Promise.all([getOrders(), getJournals(), getSyncState()]);
  const { trades, summary } = buildTrades(orders, journals, base, quote);
  return { instId, base, quote, trades, summary, sync };
}
