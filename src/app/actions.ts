"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { parseTags } from "@/lib/orders";
import { verifyPassword } from "@/lib/password";
import { orderTable, tradeJournalTable } from "@/lib/schema";
import { getSession, requireLogin, secureCookie } from "@/lib/session";
import { syncOrders } from "@/lib/sync";

export type FormState = { error?: string; ok?: boolean; message?: string; at?: number };

// ---------- Login ----------

const failedLogins = { count: 0, last: 0 };

export async function login(_prev: FormState, formData: FormData): Promise<FormState> {
  const password = String(formData.get("password") ?? "");
  const hash = process.env.APP_PASSWORD_HASH;
  if (!hash) return { error: "APP_PASSWORD_HASH is not set on the server." };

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

  if (!(await verifyPassword(password, hash))) return { error: "Wrong password." };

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
