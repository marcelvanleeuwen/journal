import assert from "node:assert/strict";
import { test } from "node:test";
import { analyse, type JournalOrder } from "./stats.ts";

let n = 0;
function order(side: "buy" | "sell", size: number, avgPrice: number, fee: number, feeCcy: string, day: number, tags: string[] = []): JournalOrder {
  n++;
  return {
    id: String(n), instId: "BTC-USDC", side, ordType: "limit", state: "filled", price: avgPrice, avgPrice, size, notional: size * avgPrice,
    fee, feeCcy, rebate: 0, rebateCcy: null, createdAt: new Date(Date.UTC(2026, 9, day)), filledAt: new Date(Date.UTC(2026, 9, day)), tags,
  };
}

const close = (a: number | null | undefined, b: number) => assert.ok(a != null && Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

test("average cost with fees in BTC on buys and in USDC on sells", () => {
  const buy1 = order("buy", 1, 40_000, 0.001, "BTC", 1, ["dca"]); // receive 0.999 BTC for 40,000
  const buy2 = order("buy", 1, 60_000, 0.001, "BTC", 2, ["dca"]); // receive 0.999 BTC for 60,000
  const sell = order("sell", 0.999, 70_000, 69.93, "USDC", 3, ["breakout"]);
  const { results, summary } = analyse([sell, buy2, buy1], "BTC", "USDC");

  // Average cost = 100,000 / 1.998 BTC. Selling half the position: cost 50,000, proceeds 69,930 - 69.93.
  close(results.get(sell.id)!.realized, 69_930 - 69.93 - 50_000);
  close(summary.position, 0.999);
  close(summary.avgCost, 100_000 / 1.998);
  close(summary.fees, 40 + 60 + 69.93);
  assert.equal(summary.closed, 1);
  assert.equal(summary.wins, 1);
  assert.equal(summary.winRate, 1);
  assert.equal(summary.byTag.find((t) => t.tag === "breakout")!.trades, 1);
  assert.equal(summary.byMonth[0].month, "2026-10");
});

test("a sell without known buys has an unknown result", () => {
  const sell = order("sell", 0.5, 50_000, 0, "USDC", 1);
  const { results, summary } = analyse([sell], "BTC", "USDC");
  assert.equal(results.get(sell.id)!.realized, null);
  assert.equal(summary.unknown, 1);
  assert.equal(summary.position, 0);
});

test("selling everything closes the position", () => {
  const buy = order("buy", 0.2, 50_000, 0, "BTC", 1);
  const sell = order("sell", 0.2, 45_000, 9, "USDC", 2);
  const { results, summary } = analyse([buy, sell], "BTC", "USDC");
  close(results.get(sell.id)!.realized, 9_000 - 9 - 10_000);
  assert.equal(summary.position, 0);
  assert.equal(summary.avgCost, null);
  assert.equal(summary.losses, 1);
});
