import "server-only";
import { desc, eq, getTableColumns, sql } from "drizzle-orm";
import { db } from "./db.ts";
import { getFinishedOrders, getKeyPermission, OkxError, okxConfig } from "./okx.ts";
import { isReadOnly } from "./okx-sign.ts";
import { toOrderData, type OrderData } from "./orders.ts";
import { orderTable, syncTable } from "./schema.ts";

const SYNC_ID = "okx";
const LOCK_ID = 727_003; // one sync at a time, also with several servers

// Only the fields from OKX are updated; your lessons and tags stay as they are.
const okxFields = ["instId", "side", "ordType", "state", "price", "avgPrice", "size", "notional", "fee", "feeCcy", "rebate", "rebateCcy", "createdAt", "filledAt", "syncedAt"] as const;

export type SyncResult = { ok: boolean; message: string };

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

      const rows = (await getFinishedOrders(instId))
        .map(toOrderData)
        .filter((o): o is OrderData => o !== null && o.instId === instId)
        .map((o) => ({ ...o, syncedAt: now }));

      const columns = getTableColumns(orderTable);
      const set = Object.fromEntries(okxFields.map((f) => [f, sql.raw(`excluded."${columns[f].name}"`)]));
      for (let i = 0; i < rows.length; i += 500) {
        await tx.insert(orderTable).values(rows.slice(i, i + 500)).onConflictDoUpdate({ target: orderTable.id, set });
      }
      await save({ permission, lastError: null, lastSuccessAt: now, received: rows.length });
      console.log(`OKX sync: ${rows.length} filled ${instId} orders received (key permission: ${permission})`);
      return { ok: true, message: `${rows.length} filled ${rows.length === 1 ? "order" : "orders"} received from OKX.` };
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
