import assert from "node:assert/strict";
import { test } from "node:test";
import { isMonth, openingValue, shareOfAccount } from "./account-value.ts";

const v = (day: string, value: number, manual = false) => ({ day, value, manual });

test("the opening value is the one closest to the first of the month", () => {
  const values = [v("2026-12-30", 900), v("2027-01-01", 1_000), v("2027-01-02", 1_100), v("2027-01-20", 2_000)];
  assert.equal(openingValue("2027-01", values)?.value, 1_000);
  assert.equal(openingValue("2027-01", [values[0], values[3]])?.value, 900); // the server was off on the 1st
});

test("a value typed in by hand goes before the one from OKX, in any order", () => {
  const values = [v("2027-01-01", 1_000), v("2027-01-01", 1_200, true)];
  assert.equal(openingValue("2027-01", values)?.value, 1_200);
  assert.equal(openingValue("2027-01", values.reverse())?.value, 1_200);
});

test("a value later in the month is not used as the opening value", () => {
  assert.equal(openingValue("2026-12", [v("2026-12-31", 1_000)]), null);
  assert.equal(openingValue("2027-01", []), null);
});

test("profit as a share of the account; nothing without a value", () => {
  assert.equal(shareOfAccount(150, v("2027-01-01", 10_000)), 0.015);
  assert.equal(shareOfAccount(150, null), null);
  assert.equal(shareOfAccount(150, v("2027-01-01", 0)), null);
});

test("months", () => {
  assert.ok(isMonth("2026-12"));
  for (const bad of ["2026-13", "2026-1", "2026-12-01", ""]) assert.ok(!isMonth(bad));
});
