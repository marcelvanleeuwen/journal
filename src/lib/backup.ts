// Backup file of the journal: the stored orders (with the take profit links), your notes and the account values.
// Pure code, so it can be tested without a database.

import type { AccountValue } from "./account-value.ts";
import { isDate } from "./format.ts";

export const BACKUP_FORMAT = "okx-journal-backup";
export const BACKUP_VERSION = 1;
/** Largest backup file the import accepts. */
export const MAX_BACKUP_BYTES = 4 * 1024 * 1024;

export type BackupOrder = {
  id: string;
  instId: string;
  side: "buy" | "sell";
  ordType: string;
  state: string;
  price: number | null;
  avgPrice: number;
  size: number;
  notional: number;
  fee: number;
  feeCcy: string | null;
  rebate: number;
  rebateCcy: string | null;
  createdAt: Date;
  filledAt: Date;
  syncedAt: Date;
  source: string | null;
  algoId: string | null;
  tpPrice: number | null;
  entryOrderId: string | null;
};

export type BackupJournal = { entryOrderId: string; lessons: string | null; tags: string[]; updatedAt: Date };

export type Backup = { orders: BackupOrder[]; journals: BackupJournal[]; accountValues: AccountValue[] };

export class BackupError extends Error {}

/** Whether the journal uses an order: a buy with a take profit (TP), or a sell linked to such a buy. */
export function isTradeOrder(o: Pick<BackupOrder, "side" | "tpPrice" | "entryOrderId">) {
  return o.side === "buy" ? o.tpPrice !== null : o.entryOrderId !== null;
}

/** The text of a backup file. Dates are written as ISO text. */
export function toBackupText(backup: Backup, exportedAt = new Date()): string {
  const orders = backup.orders.filter(isTradeOrder).map((o) => ({
    id: o.id, instId: o.instId, side: o.side, ordType: o.ordType, state: o.state, price: o.price, avgPrice: o.avgPrice,
    size: o.size, notional: o.notional, fee: o.fee, feeCcy: o.feeCcy, rebate: o.rebate, rebateCcy: o.rebateCcy,
    createdAt: o.createdAt, filledAt: o.filledAt, syncedAt: o.syncedAt, source: o.source, algoId: o.algoId,
    tpPrice: o.tpPrice, entryOrderId: o.entryOrderId,
  }));
  const journals = backup.journals.map((j) => ({ entryOrderId: j.entryOrderId, lessons: j.lessons, tags: j.tags, updatedAt: j.updatedAt }));
  const accountValues = backup.accountValues.map((v) => ({ day: v.day, value: v.value, manual: v.manual }));
  return JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt, orders, journals, accountValues }, null, 2) + "\n";
}

/** Reads and checks a backup file. Throws a BackupError with a readable message when something is wrong. */
export function parseBackup(text: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BackupError("This is not a backup file of the journal (no valid JSON).");
  }
  if (!isObject(data) || data.format !== BACKUP_FORMAT) throw new BackupError("This is not a backup file of the journal.");
  if (data.version !== BACKUP_VERSION) throw new BackupError(`This backup has version ${String(data.version)}; this app reads version ${BACKUP_VERSION}.`);
  if (!Array.isArray(data.orders) || !Array.isArray(data.journals)) throw new BackupError("The backup has no list of orders or notes.");

  // Orders that are not part of a trade (from older backups) are left out.
  const orders = data.orders.map((o, i) => readOrder(o, `order ${i + 1}`)).filter(isTradeOrder);
  const journals = data.journals.map((j, i) => readJournal(j, `note ${i + 1}`));
  if (new Set(orders.map((o) => o.id)).size !== orders.length) throw new BackupError("The backup has the same order twice.");
  if (new Set(journals.map((j) => j.entryOrderId)).size !== journals.length) throw new BackupError("The backup has notes for the same trade twice.");
  // Not in backups from before the account values.
  const values = data.accountValues ?? [];
  if (!Array.isArray(values)) throw new BackupError("The account values in the backup are not a list.");
  const accountValues = values.map((v, i) => readAccountValue(v, `account value ${i + 1}`));
  if (new Set(accountValues.map((v) => `${v.day} ${v.manual}`)).size !== accountValues.length) throw new BackupError("The backup has two account values for the same day.");
  return { orders, journals, accountValues };
}

function readOrder(value: unknown, where: string): BackupOrder {
  if (!isObject(value)) throw new BackupError(`${where} is not an order.`);
  const r = reader(value, where);
  const side = r.text("side");
  if (side !== "buy" && side !== "sell") throw new BackupError(`${where}: side must be "buy" or "sell".`);
  return {
    id: r.text("id"), instId: r.text("instId"), side, ordType: r.text("ordType"), state: r.text("state"),
    price: r.number("price", true), avgPrice: r.number("avgPrice"), size: r.number("size"), notional: r.number("notional"),
    fee: r.number("fee"), feeCcy: r.text("feeCcy", true), rebate: r.number("rebate"), rebateCcy: r.text("rebateCcy", true),
    createdAt: r.date("createdAt"), filledAt: r.date("filledAt"), syncedAt: r.date("syncedAt"),
    source: r.text("source", true), algoId: r.text("algoId", true), tpPrice: r.number("tpPrice", true), entryOrderId: r.text("entryOrderId", true),
  };
}

function readJournal(value: unknown, where: string): BackupJournal {
  if (!isObject(value)) throw new BackupError(`${where} is not a note.`);
  const r = reader(value, where);
  const tags = value.tags;
  if (!Array.isArray(tags) || !tags.every((t) => typeof t === "string" && t.length <= 100) || tags.length > 50) {
    throw new BackupError(`${where}: tags must be a list of short texts.`);
  }
  const lessons = r.text("lessons", true, 20_000);
  return { entryOrderId: r.text("entryOrderId"), lessons, tags, updatedAt: r.date("updatedAt") };
}

function readAccountValue(value: unknown, where: string): AccountValue {
  if (!isObject(value)) throw new BackupError(`${where} is not an account value.`);
  const r = reader(value, where);
  const day = r.text("day");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !isDate(day)) throw new BackupError(`${where}: day must be a date like 2026-12-31.`);
  const amount = r.number("value");
  if (!(amount > 0)) throw new BackupError(`${where}: value must be more than 0.`);
  return { day, value: amount, manual: value.manual === true };
}

function reader(o: Record<string, unknown>, where: string) {
  function text(key: string): string;
  function text(key: string, nullable: true, max?: number): string | null;
  function text(key: string, nullable = false, max = 200) {
    const v = o[key];
    if (nullable && (v === null || v === undefined)) return null;
    if (typeof v !== "string" || (!nullable && v === "") || v.length > max) throw new BackupError(`${where}: ${key} is missing or wrong.`);
    return v;
  }
  function number(key: string): number;
  function number(key: string, nullable: true): number | null;
  function number(key: string, nullable = false) {
    const v = o[key];
    if (nullable && (v === null || v === undefined)) return null;
    if (typeof v !== "number" || !Number.isFinite(v)) throw new BackupError(`${where}: ${key} must be a number.`);
    return v;
  }
  function date(key: string) {
    const v = o[key];
    const d = typeof v === "string" ? new Date(v) : null;
    if (!d || Number.isNaN(d.getTime())) throw new BackupError(`${where}: ${key} must be a date.`);
    return d;
  }
  return { text, number, date };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
