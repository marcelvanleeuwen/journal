import assert from "node:assert/strict";
import { test } from "node:test";
import { feeIn, hasTakeProfit, linkTakeProfits, parseTags, toOrderData, type OkxAlgo, type OkxOrder } from "./orders.ts";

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

test("a buy with a TP on the order form is recognised", () => {
  assert.equal(hasTakeProfit({ ...base, attachAlgoOrds: [{ tpTriggerPx: "99000", slTriggerPx: "" }] }), true);
  assert.equal(hasTakeProfit({ ...base, attachAlgoOrds: [] }), false);
  assert.equal(toOrderData({ ...base, attachAlgoOrds: [{ tpTriggerPx: "99000" }] })!.tpPrice, 99000);
  // A TP as a share of the price also gets a price; without one the backup would leave the buy out.
  assert.ok(Math.abs(toOrderData({ ...base, attachAlgoOrds: [{ tpTriggerPx: "", tpTriggerRatio: "0.1" }] })!.tpPrice! - 55_000) < 1e-6);
  assert.equal(toOrderData(base)!.tpPrice, null);
});

test("a triggered TP is linked to the buy that was filled at the same moment, a stop loss is not", () => {
  const buyA = toOrderData({ ...base, ordId: "A", fillTime: "1766916000400" })!;
  const buyB = toOrderData({ ...base, ordId: "B", fillTime: "1766919000000" })!;
  const sell = (id: string) => toOrderData({ ...base, ordId: id, side: "sell", source: "7", fee: "-1", feeCcy: "USDC" })!;
  const algo = (algoId: string, cTime: string, ordId: string, actualSide = "tp"): OkxAlgo => ({
    algoId, instId: "BTC-USDC", ordType: "conditional", state: "effective", actualSide, tpTriggerPx: "101000", cTime, ordId, ordIdList: [ordId],
  });
  const { linked, unlinked } = linkTakeProfits(
    [algo("X", "1766919000000", "S1"), algo("Y", "1766916000400", "S2"), algo("Z", "1766916000400", "S3", "sl"), algo("Q", "1766000000000", "S4")],
    [buyA, buyB],
    [sell("S1"), sell("S2"), sell("S3"), sell("S4")],
  );
  assert.deepEqual(linked.map((o) => [o.id, o.entryOrderId, o.tpPrice]), [["S1", "B", 101000], ["S2", "A", 101000]]);
  assert.deepEqual(unlinked, ["Q"]);
});
