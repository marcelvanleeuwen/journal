// Turns OKX orders into rows for the journal. No server code here, so the tests can use it.

/** The fields of an OKX order that the journal uses. OKX sends all numbers as text. */
export type OkxOrder = {
  ordId: string;
  instId: string;
  side: string;
  ordType: string;
  state: string;
  px: string;
  avgPx: string;
  accFillSz: string;
  fee: string;
  feeCcy: string;
  rebate: string;
  rebateCcy: string;
  cTime: string;
  uTime: string;
  fillTime?: string;
  /** "7" = made by a TP/SL order */
  source?: string;
  /** For an order made by an algo order (e.g. a TP): the id of that algo order */
  algoId?: string;
  /** TP and SL set on the order form when the order was placed */
  attachAlgoOrds?: { tpTriggerPx?: string; tpTriggerRatio?: string; slTriggerPx?: string }[];
};

/** An OKX algo order (TP/SL) that was triggered. */
export type OkxAlgo = {
  algoId: string;
  instId: string;
  ordType: string;
  state: string;
  /** "tp" if the take profit was hit, "sl" if the stop loss was hit */
  actualSide: string;
  tpTriggerPx: string;
  /** When OKX made the algo order: for a TP set on a buy, the moment that buy was filled */
  cTime: string;
  ordId?: string;
  ordIdList?: string[];
};

export type OrderData = {
  id: string;
  instId: string;
  side: "buy" | "sell";
  ordType: string;
  state: string;
  /** Limit price; null for a market order */
  price: number | null;
  avgPrice: number;
  /** Filled amount in the base currency (BTC) */
  size: number;
  /** size × avgPrice, in the quote currency (USDC) */
  notional: number;
  /** Fee paid, as a positive number, in feeCcy */
  fee: number;
  feeCcy: string | null;
  /** Rebate received, as a positive number, in rebateCcy */
  rebate: number;
  rebateCcy: string | null;
  createdAt: Date;
  filledAt: Date;
  /** Buy: TP price from the order form. TP sell: the TP price that was hit. */
  tpPrice: number | null;
  /** TP sell: the buy it belongs to */
  entryOrderId: string | null;
  /** OKX order source: "7" = made by a TP/SL order */
  source: string | null;
  /** Sell made by an algo order: the id of that algo order */
  algoId: string | null;
};

const num = (text: string | undefined) => {
  const value = Number(text);
  return text && Number.isFinite(value) ? value : 0;
};
const time = (text: string | undefined) => (text && Number(text) > 0 ? new Date(Number(text)) : null);

/** The TP price set on the order form. A TP can also be a share of the price: 0.1 is 10% above the buy. */
function takeProfitPrice(o: OkxOrder, avgPrice: number) {
  for (const a of o.attachAlgoOrds ?? []) {
    if (num(a.tpTriggerPx) > 0) return num(a.tpTriggerPx);
    if (num(a.tpTriggerRatio) > 0) return avgPrice * (1 + num(a.tpTriggerRatio));
  }
  return null;
}

/** Null for an order without fills (a canceled order that never traded is not part of the journal). */
export function toOrderData(o: OkxOrder): OrderData | null {
  const size = num(o.accFillSz);
  const avgPrice = num(o.avgPx);
  if (!(size > 0) || !(avgPrice > 0) || (o.side !== "buy" && o.side !== "sell")) return null;
  const createdAt = time(o.cTime) ?? new Date(0);
  const fee = num(o.fee); // OKX: negative means you paid, positive means you received
  const rebate = num(o.rebate);
  return {
    id: o.ordId,
    instId: o.instId,
    side: o.side,
    ordType: o.ordType,
    state: o.state,
    price: num(o.px) > 0 ? num(o.px) : null,
    avgPrice,
    size,
    notional: size * avgPrice,
    fee: -fee,
    feeCcy: o.feeCcy || null,
    rebate,
    rebateCcy: o.rebateCcy || null,
    createdAt,
    filledAt: time(o.fillTime) ?? time(o.uTime) ?? createdAt,
    tpPrice: takeProfitPrice(o, avgPrice),
    entryOrderId: null,
    source: o.source || null,
    algoId: o.algoId || null,
  };
}

/** Whether a buy had a take profit on the order form. */
export function hasTakeProfit(o: OkxOrder) {
  return (o.attachAlgoOrds ?? []).some((a) => num(a.tpTriggerPx) > 0 || num(a.tpTriggerRatio) > 0);
}

/** OKX makes the TP order at the moment the buy is filled. A little room for rounding. */
const LINK_MS = 2000;

/**
 * Links each triggered take profit to the buy it was set on, and to the sell it made.
 * OKX gives no id from the TP back to the buy, so the link is the time: the TP order is made when the buy is filled.
 * Returns the TP sells (with entryOrderId and the TP price that was hit) and the TPs that could not be linked.
 */
export function linkTakeProfits(algos: OkxAlgo[], buys: Pick<OrderData, "id" | "filledAt">[], sells: OrderData[]) {
  const linked: OrderData[] = [];
  const unlinked: string[] = [];
  for (const algo of algos) {
    if (algo.actualSide !== "tp" || algo.state !== "effective") continue;
    const created = Number(algo.cTime);
    const entry = buys
      .map((b) => ({ b, dt: Math.abs(b.filledAt.getTime() - created) }))
      .filter((x) => x.dt <= LINK_MS)
      .sort((x, y) => x.dt - y.dt)[0]?.b;
    const ids = new Set([...(algo.ordIdList ?? []), algo.ordId].filter(Boolean));
    const made = sells.filter((s) => s.side === "sell" && ids.has(s.id));
    if (!entry || made.length === 0) {
      unlinked.push(algo.algoId);
      continue;
    }
    for (const sell of made) linked.push({ ...sell, entryOrderId: entry.id, tpPrice: num(algo.tpTriggerPx) || sell.tpPrice });
  }
  return { linked, unlinked };
}

/** Net fee of an order in one currency: paid minus received. */
export function feeIn(order: Pick<OrderData, "fee" | "feeCcy" | "rebate" | "rebateCcy">, ccy: string) {
  return (order.feeCcy === ccy ? order.fee : 0) - (order.rebateCcy === ccy ? order.rebate : 0);
}

/** "BTC-USDC" → ["BTC", "USDC"] */
export function splitPair(instId: string): [string, string] {
  const [base = "", quote = ""] = instId.split("-");
  return [base, quote];
}

/** Tags typed as "breakout, Fomo ,  dca" → ["breakout", "fomo", "dca"], without doubles. */
export function parseTags(text: string) {
  const tags = text
    .split(/[,\n]/)
    .map((t) => t.trim().toLowerCase().replace(/\s+/g, "-"))
    .filter((t) => t.length > 0 && t.length <= 40);
  return [...new Set(tags)].slice(0, 20);
}
