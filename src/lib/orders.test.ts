import assert from "node:assert/strict";
import { test } from "node:test";
import { feeIn, parseTags, toOrderData, type OkxOrder } from "./orders.ts";

const base: OkxOrder = {
  ordId: "1", instId: "BTC-USDC", side: "buy", ordType: "market", state: "filled", px: "", avgPx: "50000",
  accFillSz: "0.1", fee: "-0.0001", feeCcy: "BTC", rebate: "0", rebateCcy: "USDC", cTime: "1766916000000", uTime: "1766916000500", fillTime: "1766916000400",
};

test("an OKX order becomes a journal row with a positive fee", () => {
  const o = toOrderData(base)!;
  assert.equal(o.side, "buy");
  assert.equal(o.price, null);
  assert.equal(o.notional, 5000);
  assert.equal(o.fee, 0.0001);
  assert.equal(o.filledAt.getTime(), 1766916000400);
  assert.equal(feeIn(o, "BTC"), 0.0001);
  assert.equal(feeIn(o, "USDC"), 0);
});

test("orders without fills are left out", () => {
  assert.equal(toOrderData({ ...base, accFillSz: "0", avgPx: "", state: "canceled" }), null);
});

test("a rebate lowers the fee", () => {
  const o = toOrderData({ ...base, side: "sell", fee: "-2", feeCcy: "USDC", rebate: "0.5", rebateCcy: "USDC" })!;
  assert.equal(feeIn(o, "USDC"), 1.5);
});

test("tags are cleaned up", () => {
  assert.deepEqual(parseTags("Breakout, fomo ,, buy the dip, fomo"), ["breakout", "fomo", "buy-the-dip"]);
});
