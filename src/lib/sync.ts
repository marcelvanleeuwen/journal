import "server-only";
import { desc, eq, getTableColumns, sql } from "drizzle-orm";
import { db } from "./db.ts";
import { today } from "./format.ts";
import { getAccountValue, getFinishedOrders, getKeyPermission, getTriggeredAlgos, OkxError, okxConfig } from "./okx.ts";
import { isReadOnly } from "./okx-sign.ts";
import { hasTakeProfit, linkTakeProfits, toOrderData, type OrderData } from "./orders.ts";
import { accountValueTable, orderTable, syncTable, tradeJournalTable } from "./schema.ts";

const SYNC_ID = "okx";
const LOCK_ID = 727_003; // one sync at a time, also with several servers

// The fields that come from OKX. They are updated on every sync.
const okxFields = [
  "instId", "side", "ordType", "state", "price", "avgPrice", "size", "notional", "fee", "feeCcy", "rebate", "rebateCcy",
  "createdAt", "filledAt", "syncedAt", "source", "algoId", "tpPrice", "entryOrderId",
] as const;

export type SyncResult = { ok: boolean; message: string };

/**
 * Imports only what the journal needs: buys with a take profit (TP) on the order form, and the sells made by
 * those take profits. Other orders are not stored. A buy is kept even before its TP is hit, so that a TP that is
 * hit later can still be linked when the buy is older than the 3 months OKX gives.
 */
export async function syncOrders(): Promise<SyncResult> {
  const { instId, credentials } = okxConfig();
  if (!credentials) return { ok: false, message: "Set OKX_API_KEY, OKX_API_SECRET and OKX_API_PASSPHRASE on the server first." };

  return db.transaction(async (tx) => {
    const [{ locked }] = (await tx.execute<{ locked: boolean }>(sql`SELECT pg_try_advisory_xact_lock(${LOCK_ID}) AS locked`)).rows;
    if (!locked) return { ok: false, message: "A sync is already running. Try again in a moment." };

    const now = new Date();
    const save = (values: Partial<typeof syncTable.$inferInsert>) =>
      tx.insert(syncTable).values({ id: SYNC_ID, lastSyncAt: now, ...values }).onConflictDoUpdate({ target: syncTable.id, set: { lastSyncAt: now, ...values } });

    try {
      const permission = await getKeyPermission();
      if (!isReadOnly(permission)) {
        const message = `This API key has the permission "${permission || "unknown"}". Use a key with only "Read". Nothing was synced.`;
        await save({ permission, lastError: message });
        console.error(`OKX sync refused: ${message}`);
        return { ok: false, message };
      }

      const [orders, algos, accountValue] = await Promise.all([
        getFinishedOrders(instId),
        getTriggeredAlgos(instId),
        // Trades are more important: without the account value the sync goes on.
        getAccountValue().catch((error) => {
          console.error("OKX account value not available:", error instanceof Error ? error.message : error);
          return null;
        }),
      ]);
      const ours = orders.filter((o) => o.instId === instId);
      const buys = ours.filter((o) => o.side === "buy" && hasTakeProfit(o)).map(toOrderData).filter((o): o is OrderData => o !== null);
      const sells = ours.filter((o) => o.side === "sell").map(toOrderData).filter((o): o is OrderData => o !== null);
      const stored = await tx.select({ id: orderTable.id, filledAt: orderTable.filledAt }).from(orderTable).where(eq(orderTable.side, "buy"));
      const { linked, unlinked } = linkTakeProfits(
        algos.filter((a) => a.instId === instId),
        [...new Map([...stored, ...buys].map((b) => [b.id, b])).values()],
        sells,
      );

      const rows = [...buys, ...linked].map((o) => ({ ...o, syncedAt: now }));
      const columns = getTableColumns(orderTable);
      const set = Object.fromEntries(okxFields.map((f) => [f, sql.raw(`excluded."${columns[f].name}"`)]));
      // Nested transactions: after a database error in one of them, the rest (and saving the error) still works.
      await tx.transaction(async (part) => {
        for (let i = 0; i < rows.length; i += 500) {
          await part.insert(orderTable).values(rows.slice(i, i + 500)).onConflictDoUpdate({ target: orderTable.id, set });
        }
      });
      if (accountValue !== null) {
        try {
          // The first value of a day stays: it is the closest to the start of the month.
          await tx.transaction((part) => part.insert(accountValueTable).values({ day: today(now), value: accountValue }).onConflictDoNothing());
        } catch (error) {
          console.error("Account value not saved:", error);
        }
      }
      await save({ permission, lastError: null, lastSuccessAt: now, received: rows.length });

      const note = unlinked.length ? ` ${unlinked.length} take ${unlinked.length === 1 ? "profit" : "profits"} could not be linked to a buy.` : "";
      console.log(`OKX sync: ${buys.length} buys with a take profit, ${linked.length} take profit sells linked, ${unlinked.length} not linked (${unlinked.join(", ") || "none"})`);
      return { ok: true, message: `${buys.length} buys with a take profit and ${linked.length} take profit sells received from OKX.${note}` };
    } catch (error) {
      const message = `OKX sync failed: ${error instanceof Error ? error.message : String(error)}`;
      console.error(message, error instanceof OkxError && error.code ? `(OKX code ${error.code})` : "");
      await save({ lastError: message });
      return { ok: false, message };
    }
  });
}

export async function getSyncState() {
  const [state] = await db.select().from(syncTable).where(eq(syncTable.id, SYNC_ID));
  return state ?? null;
}

export async function getOrders() {
  return db.select().from(orderTable).orderBy(desc(orderTable.filledAt));
}

export async function getAccountValues() {
  return db.select().from(accountValueTable).orderBy(accountValueTable.day);
}

export async function getJournals() {
  const rows = await db.select().from(tradeJournalTable);
  return new Map(rows.map((r) => [r.entryOrderId, { lessons: r.lessons, tags: r.tags }]));
}
