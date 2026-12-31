import assert from "node:assert/strict";
import { test } from "node:test";
import { syncDue } from "./sync-due.ts";

const at = (text: string) => new Date(text);

test("the server syncs once per Dutch day, also when the last sync was late the day before", () => {
  const late = at("2026-12-31T22:30:00Z"); // 23:30 in Amsterdam
  assert.equal(syncDue(late, late, at("2026-12-31T22:59:00Z")), false);
  assert.equal(syncDue(late, late, at("2026-12-31T23:05:00Z")), true); // 00:05 on 1 January
  assert.equal(syncDue(null, null), true);
});

test("after a failed sync it waits 3 hours", () => {
  const ok = at("2026-12-30T01:00:00Z");
  const failed = at("2026-12-31T01:00:00Z");
  assert.equal(syncDue(ok, failed, at("2026-12-31T03:00:00Z")), false);
  assert.equal(syncDue(ok, failed, at("2026-12-31T04:30:00Z")), true);
  assert.equal(syncDue(null, failed, at("2026-12-31T03:00:00Z")), false);
});
