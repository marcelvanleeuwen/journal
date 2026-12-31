"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { createHash, timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isMonth } from "@/lib/account-value";
import { BackupError, MAX_BACKUP_BYTES, parseBackup } from "@/lib/backup";
import { restoreBackup } from "@/lib/backup-store";
import { db } from "@/lib/db";
import { money } from "@/lib/format";
import { parseTags } from "@/lib/orders";
import { verifyPassword } from "@/lib/password";
import { verifyCode } from "../../scripts/totp.mjs";
import { accountValueTable, orderTable, tradeJournalTable } from "@/lib/schema";
import { getSession, requireLogin, secureCookie } from "@/lib/session";
import { syncOrders } from "@/lib/sync";

export type FormState = { error?: string; ok?: boolean; message?: string; at?: number };

// ---------- Login ----------

const failedLogins = { count: 0, last: 0 };
// The step of the last 2FA code that was used, so the same code cannot log in twice (per server instance).
let lastCodeStep = 0;

/** Compares without leaking through timing how much of the text was right. */
function sameText(a: string, b: string) {
  const digest = (text: string) => createHash("sha256").update(text.normalize("NFC")).digest();
  return timingSafeEqual(digest(a), digest(b));
}

export async function login(_prev: FormState, formData: FormData): Promise<FormState> {
  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const code = String(formData.get("code") ?? "");
  const { APP_USERNAME: expectedUser, APP_PASSWORD_HASH: hash, APP_TOTP_SECRET: secret } = process.env;
  if (!expectedUser || !hash || !secret) {
    return { error: "The login is not set up on the server. Run npm run setup-login (on Proxmox: in the app container)." };
  }

  // A browser does not keep a secure cookie from a page opened over plain http (except on localhost).
  // Without this check the login seems to work, but every next click goes back to the login page.
  const origin = (await headers()).get("origin");
  const host = origin ? new URL(origin).hostname : "";
  if (secureCookie() && origin?.startsWith("http://") && host !== "localhost" && host !== "127.0.0.1") {
    return { error: "Open the app over HTTPS (through your reverse proxy). Over http the login cookie is not kept. To test without HTTPS, set COOKIE_SECURE=false on the server." };
  }

  // Slow down repeated wrong guesses (per server instance).
  if (Date.now() - failedLogins.last > 15 * 60 * 1000) failedLogins.count = 0;
  // Count this attempt before checking it, so that many guesses at the same time do not all skip the wait.
  const earlier = failedLogins.count++;
  failedLogins.last = Date.now();
  if (earlier > 0) await new Promise((r) => setTimeout(r, Math.min(earlier, 10) * 1000));

  // Check all three before answering, and do not say which one was wrong.
  const userOk = sameText(username, expectedUser);
  const passwordOk = await verifyPassword(password, hash);
  const step = verifyCode(secret, code);
  const codeOk = step !== null && step > lastCodeStep;
  if (!(userOk && passwordOk && codeOk)) {
    const used = userOk && passwordOk && step !== null;
    return { error: used ? "This code was already used. Wait for the next code." : "Wrong username, password or code." };
  }

  lastCodeStep = step;
  failedLogins.count = 0;
  const session = await getSession();
  session.loggedIn = true;
  await session.save();
  redirect("/");
}

export async function logout() {
  const session = await getSession();
  session.destroy();
  redirect("/login");
}

// ---------- OKX ----------

export async function sync(): Promise<FormState> {
  await requireLogin();
  let result;
  try {
    result = await syncOrders();
  } catch (error) {
    // Errors outside the OKX part (e.g. the database): show them instead of failing the page.
    console.error("OKX sync crashed", error);
    return { error: `Sync failed: ${error instanceof Error ? error.message : String(error)}`, at: Date.now() };
  }
  revalidatePath("/", "layout");
  return result.ok ? { ok: true, message: result.message, at: Date.now() } : { error: result.message, at: Date.now() };
}

// ---------- Journal ----------

/** Saves lessons and tags of a trade. `tradeId` is the id of the trade's buy. */
export async function saveJournal(tradeId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireLogin();
  const lessons = String(formData.get("lessons") ?? "").trim().slice(0, 20_000) || null;
  const tags = parseTags(String(formData.get("tags") ?? ""));
  const [buy] = await db.select({ id: orderTable.id }).from(orderTable).where(and(eq(orderTable.id, tradeId), eq(orderTable.side, "buy")));
  if (!buy) return { error: "This trade no longer exists.", at: Date.now() };
  const values = { lessons, tags, updatedAt: new Date() };
  await db.insert(tradeJournalTable).values({ entryOrderId: tradeId, ...values }).onConflictDoUpdate({ target: tradeJournalTable.entryOrderId, set: values });
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved.", at: Date.now() };
}

// ---------- Statistics ----------

/** Saves the account value at the start of a month, for months from before the app saved it. Empty removes it again. */
export async function saveOpeningValue(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireLogin();
  const month = String(formData.get("month") ?? "");
  const text = String(formData.get("value") ?? "").trim();
  if (!isMonth(month)) return { error: "Choose a month.", at: Date.now() };
  const day = `${month}-01`;
  if (text === "") {
    const removed = await db.delete(accountValueTable).where(and(eq(accountValueTable.day, day), eq(accountValueTable.manual, true))).returning({ day: accountValueTable.day });
    revalidatePath("/", "layout");
    return removed.length ? { ok: true, message: `Your value for ${month} was removed.`, at: Date.now() } : { error: "Fill in an amount.", at: Date.now() };
  }
  // "10.000" is ten thousand in Dutch, but JavaScript reads it as 10.
  if (/^\d{1,3}(\.\d{3})+$/.test(text)) return { error: "Write the amount without thousands separators, for example 10000.", at: Date.now() };
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0) return { error: "Fill in an amount above 0.", at: Date.now() };
  await db.insert(accountValueTable).values({ day, value, manual: true }).onConflictDoUpdate({ target: [accountValueTable.day, accountValueTable.manual], set: { value } });
  revalidatePath("/", "layout");
  return { ok: true, message: `Saved for ${month}: ${money(value, "USD")}.`, at: Date.now() };
}

// ---------- Backup ----------

/** Adds the orders, notes and account values from a backup file. Nothing is removed; see restoreBackup. */
export async function importBackup(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireLogin();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a backup file first.", at: Date.now() };
  if (file.size > MAX_BACKUP_BYTES) return { error: "This file is too large for a backup of the journal.", at: Date.now() };
  try {
    const backup = parseBackup(await file.text());
    const r = await restoreBackup(backup);
    console.log(`Backup imported: ${r.ordersAdded} orders added, ${r.ordersKnown} already there, ${r.notesSaved} notes saved, ${r.notesKept} notes kept (same or newer here), ${r.valuesAdded} account values added`);
    revalidatePath("/", "layout");
    const kept = r.notesKept ? ` ${r.notesKept} ${r.notesKept === 1 ? "note was" : "notes were"} kept, because the journal has the same or a newer version.` : "";
    return {
      ok: true,
      message: `${r.ordersAdded} orders added (${r.ordersKnown} were already there), ${r.notesSaved} ${r.notesSaved === 1 ? "note" : "notes"} saved, ${r.valuesAdded} account ${r.valuesAdded === 1 ? "value" : "values"} added.${kept}`,
      at: Date.now(),
    };
  } catch (error) {
    if (error instanceof BackupError) return { error: error.message, at: Date.now() };
    console.error("Backup import failed", error);
    return { error: `Import failed: ${error instanceof Error ? error.message : String(error)}`, at: Date.now() };
  }
}
