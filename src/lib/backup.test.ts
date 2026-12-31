import assert from "node:assert/strict";
import { test } from "node:test";
import { BackupError, parseBackup, toBackupText, type Backup } from "./backup.ts";

const at = new Date("2026-10-01T12:00:00.000Z");
const backup: Backup = {
  orders: [
    {
      id: "B1", instId: "BTC-USDC", side: "buy", ordType: "limit", state: "filled", price: 90_000, avgPrice: 90_000, size: 0.1,
      notional: 9_000, fee: 0.0001, feeCcy: "BTC", rebate: 0, rebateCcy: null, createdAt: at, filledAt: at, syncedAt: at,
      source: null, algoId: null, tpPrice: 99_000, entryOrderId: null,
    },
    {
      id: "S1", instId: "BTC-USDC", side: "sell", ordType: "market", state: "filled", price: null, avgPrice: 99_000, size: 0.0999,
      notional: 9_890.1, fee: 9.89, feeCcy: "USDC", rebate: 0, rebateCcy: null, createdAt: at, filledAt: at, syncedAt: at,
      source: "7", algoId: "A1", tpPrice: 99_000, entryOrderId: "B1",
    },
  ],
  journals: [{ entryOrderId: "B1", lessons: "Patience", tags: ["dip"], updatedAt: at }],
  accountValues: [{ day: "2026-10-01", value: 10_000, manual: false }, { day: "2026-10-01", value: 9_500, manual: true }],
};

test("a backup file reads back the same orders and notes", () => {
  assert.deepEqual(parseBackup(toBackupText(backup)), backup);
});

test("a backup from before the account values can still be imported", () => {
  const old = JSON.parse(toBackupText(backup));
  delete old.accountValues;
  assert.deepEqual(parseBackup(JSON.stringify(old)), { ...backup, accountValues: [] });
});

test("orders that are not part of a trade are left out of the file and of the import", () => {
  const extra = [
    { ...backup.orders[0], id: "B9", tpPrice: null }, // buy without TP
    { ...backup.orders[1], id: "S9", entryOrderId: null }, // sell not made by a TP
  ];
  const text = toBackupText({ ...backup, orders: [...backup.orders, ...extra] });
  assert.deepEqual(parseBackup(text).orders.map((o) => o.id), ["B1", "S1"]);
  const old = JSON.parse(toBackupText(backup));
  old.orders.push(...JSON.parse(JSON.stringify(extra)));
  assert.deepEqual(parseBackup(JSON.stringify(old)).orders.map((o) => o.id), ["B1", "S1"]);
});

test("a file that is not a backup is refused with a readable message", () => {
  assert.throws(() => parseBackup("not json"), BackupError);
  assert.throws(() => parseBackup(JSON.stringify({ hello: 1 })), /not a backup file/);
  const data = JSON.parse(toBackupText(backup));
  assert.throws(() => parseBackup(JSON.stringify({ ...data, version: 2 })), /version 2/);
});

test("a wrong order or note is refused, and nothing is half read", () => {
  const data = JSON.parse(toBackupText(backup));
  const broken = (change: (d: typeof data) => void) => {
    const copy = structuredClone(data);
    change(copy);
    return () => parseBackup(JSON.stringify(copy));
  };
  assert.throws(broken((d) => (d.orders[0].side = "short")), /order 1: side/);
  assert.throws(broken((d) => (d.orders[1].size = "a lot")), /order 2: size/);
  assert.throws(broken((d) => (d.orders[0].filledAt = "yesterday")), /order 1: filledAt/);
  assert.throws(broken((d) => d.orders.push(d.orders[0])), /same order twice/);
  assert.throws(broken((d) => (d.journals[0].tags = "dip")), /note 1: tags/);
  assert.throws(broken((d) => (d.accountValues[0].day = "2026-02-31")), /account value 1: day/);
  assert.throws(broken((d) => (d.accountValues[1].value = 0)), /account value 2: value/);
  assert.throws(broken((d) => d.accountValues.push(d.accountValues[0])), /same day/);
});
