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
};

const num = (text: string | undefined) => {
  const value = Number(text);
  return text && Number.isFinite(value) ? value : 0;
};
const time = (text: string | undefined) => (text && Number(text) > 0 ? new Date(Number(text)) : null);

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
  };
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
