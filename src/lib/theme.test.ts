import assert from "node:assert/strict";
import { test } from "node:test";
import { parseTheme } from "./theme.ts";

test("an unknown or missing theme follows the device", () => {
  assert.equal(parseTheme("dark"), "dark");
  assert.equal(parseTheme("light"), "light");
  for (const text of [undefined, "", "auto", "<script>"]) assert.equal(parseTheme(text), "auto");
});
