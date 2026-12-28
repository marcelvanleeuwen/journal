// Results of the journal with the average cost method, the same method as the portfolio app.
import { feeIn, type OrderData } from "./orders.ts";

export type JournalOrder = OrderData & { tags: string[] };

export type OrderResult = {
  /** Profit or loss of a sell in the quote currency, after fees. Null for a buy, or for a sell of coins
   * that were bought before the first order the app knows (OKX only gives the last 3 months). */
  realized: number | null;
  /** All fees of this order, in the quote currency (a fee in BTC is valued at the order's price) */
  feeQuote: number;
  positionAfter: number;
  avgCostAfter: number | null;
};

type Group = { realized: number; trades: number; wins: number; fees: number; volume: number };

export type Summary = {
  orders: number;
  buys: number;
  sells: number;
  position: number;
  avgCost: number | null;
  /** Money still in the position, in the quote currency */
  costBasis: number;
  realized: number;
  /** Sells with a known result */
  closed: number;
  wins: number;
  losses: number;
  winRate: number | null;
  fees: number;
  volume: number;
  /** Sells without a known result, because the buys are older than the history from OKX */
  unknown: number;
  /** Fee currencies other than base and quote; these are not counted in the fees */
  otherFeeCcys: string[];
  byMonth: (Group & { month: string })[];
  byTag: (Group & { tag: string })[];
};

const DUST = 1e-9;

function monthOf(date: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam", year: "numeric", month: "2-digit" }).format(date);
}

function emptyGroup(): Group {
  return { realized: 0, trades: 0, wins: 0, fees: 0, volume: 0 };
}

export function analyse(orders: JournalOrder[], base: string, quote: string) {
  const sorted = [...orders].sort((a, b) => a.filledAt.getTime() - b.filledAt.getTime() || a.id.localeCompare(b.id));
  const results = new Map<string, OrderResult>();
  const months = new Map<string, Group>();
  const tags = new Map<string, Group>();
  const otherFeeCcys = new Set<string>();
  let position = 0;
  let cost = 0;
  const s = { buys: 0, sells: 0, realized: 0, closed: 0, wins: 0, losses: 0, fees: 0, volume: 0, unknown: 0 };

  for (const o of sorted) {
    const feeBase = feeIn(o, base);
    const feeQuote = feeIn(o, quote);
    for (const ccy of [o.feeCcy, o.rebateCcy]) if (ccy && ccy !== base && ccy !== quote) otherFeeCcys.add(ccy);
    const allFees = feeQuote + feeBase * o.avgPrice;
    let realized: number | null = null;

    if (o.side === "buy") {
      s.buys++;
      position += o.size - feeBase;
      cost += o.notional + feeQuote;
    } else {
      s.sells++;
      const sold = o.size + feeBase;
      const proceeds = o.notional - feeQuote;
      if (position + DUST >= sold && position > 0) {
        const share = Math.min(sold / position, 1);
        realized = proceeds - cost * share;
        cost -= cost * share;
        position -= sold;
      } else {
        // Sold more than the known buys: the start of the position is missing, so the result is unknown.
        s.unknown++;
        position = 0;
        cost = 0;
      }
    }
    if (Math.abs(position) < DUST) {
      position = 0;
      cost = 0;
    }

    s.fees += allFees;
    s.volume += o.notional;
    if (realized !== null) {
      s.realized += realized;
      s.closed++;
      if (realized > 0) s.wins++;
      else s.losses++;
    }
    const groups = [monthOf(o.filledAt), ...o.tags.map((t) => `#${t}`)].map((key) => {
      const map = key.startsWith("#") ? tags : months;
      const name = key.startsWith("#") ? key.slice(1) : key;
      if (!map.has(name)) map.set(name, emptyGroup());
      return map.get(name)!;
    });
    for (const g of groups) {
      g.fees += allFees;
      g.volume += o.notional;
      if (realized !== null) {
        g.realized += realized;
        g.trades++;
        if (realized > 0) g.wins++;
      }
    }
    results.set(o.id, { realized, feeQuote: allFees, positionAfter: position, avgCostAfter: position > 0 ? cost / position : null });
  }

  const summary: Summary = {
    orders: sorted.length,
    ...s,
    position,
    avgCost: position > 0 ? cost / position : null,
    costBasis: cost,
    winRate: s.closed > 0 ? s.wins / s.closed : null,
    otherFeeCcys: [...otherFeeCcys],
    byMonth: [...months].map(([month, g]) => ({ month, ...g })).sort((a, b) => b.month.localeCompare(a.month)),
    byTag: [...tags].map(([tag, g]) => ({ tag, ...g })).sort((a, b) => b.realized - a.realized),
  };
  return { results, summary };
}
