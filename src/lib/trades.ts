// Trades of the journal: a buy with a take profit, and the sell(s) that take profit made.
// Only trades where the take profit was hit with a profit are part of the journal.
import { today } from "./format.ts";
import { feeIn, type OrderData } from "./orders.ts";

export type Journal = { lessons: string | null; tags: string[] };

export type Trade = {
  /** The id of the buy */
  id: string;
  entry: OrderData;
  exits: OrderData[];
  openedAt: Date;
  closedAt: Date;
  durationMs: number;
  /** What the whole buy cost in the quote currency, fees included */
  invested: number;
  /** BTC sold by the take profit */
  size: number;
  /** Cost of one BTC of the buy, fees included */
  entryPrice: number;
  /** Average price of the take profit sell(s) */
  exitPrice: number;
  /** The TP price that was hit */
  tpPrice: number | null;
  /** Profit in the quote currency, after all fees */
  profit: number;
  /** Profit as a share of what the sold BTC cost */
  returnPct: number;
  /** All fees, in the quote currency (a fee in BTC is valued at the order's price) */
  fees: number;
  volume: number;
  lessons: string | null;
  tags: string[];
};

type Group = { trades: number; profit: number; fees: number; volume: number };

export type Summary = {
  trades: number;
  profit: number;
  avgProfit: number | null;
  avgReturn: number | null;
  avgDurationMs: number | null;
  fees: number;
  volume: number;
  /** Buys with a take profit that was not hit (yet) */
  open: number;
  /** Take profits that were hit without a profit, e.g. after a TP was moved below the buy price */
  withoutProfit: number;
  byMonth: (Group & { month: string })[];
  byTag: (Group & { tag: string })[];
};

function feesInQuote(o: OrderData, base: string, quote: string) {
  return feeIn(o, quote) + feeIn(o, base) * o.avgPrice;
}

/** `orders`: the stored buys with a take profit, and the take profit sells with their entryOrderId. */
export function buildTrades(orders: OrderData[], journals: Map<string, Journal>, base: string, quote: string) {
  const exitsByEntry = new Map<string, OrderData[]>();
  for (const o of orders) {
    if (o.side !== "sell" || !o.entryOrderId) continue;
    exitsByEntry.set(o.entryOrderId, [...(exitsByEntry.get(o.entryOrderId) ?? []), o]);
  }

  const trades: Trade[] = [];
  let open = 0;
  let withoutProfit = 0;
  for (const entry of orders) {
    if (entry.side !== "buy") continue;
    const exits = (exitsByEntry.get(entry.id) ?? []).sort((a, b) => a.filledAt.getTime() - b.filledAt.getTime());
    if (exits.length === 0) {
      open++;
      continue;
    }
    const received = entry.size - feeIn(entry, base);
    const invested = entry.notional + feeIn(entry, quote);
    const entryPrice = invested / received;
    const size = exits.reduce((sum, o) => sum + o.size + feeIn(o, base), 0);
    const proceeds = exits.reduce((sum, o) => sum + o.notional - feeIn(o, quote), 0);
    const cost = entryPrice * size;
    const profit = proceeds - cost;
    if (!(profit > 0)) {
      withoutProfit++;
      continue;
    }
    const closedAt = exits[exits.length - 1].filledAt;
    const journal = journals.get(entry.id);
    trades.push({
      id: entry.id,
      entry,
      exits,
      openedAt: entry.filledAt,
      closedAt,
      durationMs: closedAt.getTime() - entry.filledAt.getTime(),
      invested,
      size,
      entryPrice,
      exitPrice: exits.reduce((sum, o) => sum + o.notional, 0) / exits.reduce((sum, o) => sum + o.size, 0),
      tpPrice: exits[0].tpPrice ?? entry.tpPrice,
      profit,
      returnPct: profit / cost,
      fees: [entry, ...exits].reduce((sum, o) => sum + feesInQuote(o, base, quote), 0),
      volume: [entry, ...exits].reduce((sum, o) => sum + o.notional, 0),
      lessons: journal?.lessons ?? null,
      tags: journal?.tags ?? [],
    });
  }
  trades.sort((a, b) => b.closedAt.getTime() - a.closedAt.getTime());
  return { trades, summary: summarize(trades, open, withoutProfit) };
}

function summarize(trades: Trade[], open: number, withoutProfit: number): Summary {
  const months = new Map<string, Group>();
  const tags = new Map<string, Group>();
  const add = (map: Map<string, Group>, key: string, t: Trade) => {
    const g = map.get(key) ?? { trades: 0, profit: 0, fees: 0, volume: 0 };
    g.trades++;
    g.profit += t.profit;
    g.fees += t.fees;
    g.volume += t.volume;
    map.set(key, g);
  };
  for (const t of trades) {
    add(months, today(t.closedAt).slice(0, 7), t);
    for (const tag of t.tags) add(tags, tag, t);
  }
  const n = trades.length;
  const sum = (f: (t: Trade) => number) => trades.reduce((s, t) => s + f(t), 0);
  return {
    trades: n,
    profit: sum((t) => t.profit),
    avgProfit: n ? sum((t) => t.profit) / n : null,
    avgReturn: n ? sum((t) => t.returnPct) / n : null,
    avgDurationMs: n ? sum((t) => t.durationMs) / n : null,
    fees: sum((t) => t.fees),
    volume: sum((t) => t.volume),
    open,
    withoutProfit,
    byMonth: [...months].map(([month, g]) => ({ month, ...g })).sort((a, b) => b.month.localeCompare(a.month)),
    byTag: [...tags].map(([tag, g]) => ({ tag, ...g })).sort((a, b) => b.profit - a.profit),
  };
}
