import assert from "node:assert/strict";
import { test } from "node:test";
import type { OrderData } from "./orders.ts";
import { buildTrades } from "./trades.ts";

const day = 86_400_000;
const t0 = Date.UTC(2026, 9, 1, 12);

function order(id: string, side: "buy" | "sell", size: number, avgPrice: number, fee: number, feeCcy: string, at: number, entryOrderId: string | null = null): OrderData {
  return {
    id, instId: "BTC-USDC", side, ordType: side === "buy" ? "limit" : "market", state: "filled", price: avgPrice, avgPrice, size, notional: size * avgPrice,
    fee, feeCcy, rebate: 0, rebateCcy: null, createdAt: new Date(at), filledAt: new Date(at), tpPrice: side === "buy" ? 100_000 : 99_000, entryOrderId,
    source: side === "sell" ? "7" : null, algoId: null,
  };
}

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

test("a buy and its take profit make one trade, with fees in BTC and USDC", () => {
  const buy = order("B1", "buy", 0.1, 90_000, 0.0001, "BTC", t0); // receive 0.0999 BTC for 9,000
  const tp = order("S1", "sell", 0.0999, 99_000, 9.89, "USDC", t0 + 2 * day, "B1");
  const { trades, summary } = buildTrades([buy, tp], new Map([["B1", { lessons: "Patience", tags: ["dip"] }]]), "BTC", "USDC");

  assert.equal(trades.length, 1);
  const t = trades[0];
  close(t.entryPrice, 9_000 / 0.0999);
  close(t.invested, 9_000);
  close(t.size, 0.0999);
  close(t.profit, 0.0999 * 99_000 - 9.89 - 9_000);
  close(t.fees, 0.0001 * 90_000 + 9.89);
  assert.equal(t.durationMs, 2 * day);
  assert.equal(t.tpPrice, 99_000);
  assert.deepEqual(t.tags, ["dip"]);
  assert.equal(summary.trades, 1);
  assert.equal(summary.byTag[0].tag, "dip");
  assert.equal(summary.byMonth[0].month, "2026-10");
});

test("several take profit sells of one buy are one trade", () => {
  const buy = order("B1", "buy", 0.2, 50_000, 0, "BTC", t0);
  const tp1 = order("S1", "sell", 0.1, 55_000, 0, "USDC", t0 + day, "B1");
  const tp2 = order("S2", "sell", 0.1, 60_000, 0, "USDC", t0 + 3 * day, "B1");
  const { trades } = buildTrades([buy, tp1, tp2], new Map(), "BTC", "USDC");
  assert.equal(trades.length, 1);
  close(trades[0].invested, 10_000); // the whole buy, once
  close(trades[0].profit, 500 + 1_000);
  close(trades[0].exitPrice, 57_500);
  assert.equal(trades[0].durationMs, 3 * day);
});

test("a buy fee in USDC is part of what was invested", () => {
  const buy = order("B1", "buy", 0.1, 50_000, 5, "USDC", t0);
  const tp = order("S1", "sell", 0.1, 55_000, 0, "USDC", t0 + day, "B1");
  close(buildTrades([buy, tp], new Map(), "BTC", "USDC").trades[0].invested, 5_005);
});

test("a TP that was not hit is open, a TP without profit is left out, other sells are ignored", () => {
  const open = order("B1", "buy", 0.1, 90_000, 0, "BTC", t0);
  const lossBuy = order("B2", "buy", 0.1, 90_000, 0, "BTC", t0);
  const lossTp = order("S2", "sell", 0.1, 89_000, 0, "USDC", t0 + day, "B2");
  const otherSell = order("S3", "sell", 0.1, 120_000, 0, "USDC", t0 + day);
  const { trades, summary } = buildTrades([open, lossBuy, lossTp, otherSell], new Map(), "BTC", "USDC");
  assert.equal(trades.length, 0);
  assert.equal(summary.open, 1);
  assert.equal(summary.withoutProfit, 1);
  assert.equal(summary.avgProfit, null);
});
