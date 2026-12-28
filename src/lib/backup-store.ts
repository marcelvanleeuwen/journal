import "server-only";
import { inArray, sql } from "drizzle-orm";
import type { Backup } from "./backup.ts";
import { db } from "./db.ts";
import { orderTable, tradeJournalTable } from "./schema.ts";

/** Everything the journal cannot get back from OKX: the stored orders with their links, and your notes. */
export async function readBackup(): Promise<Backup> {
  const [orders, journals] = await Promise.all([
    db.select().from(orderTable).orderBy(orderTable.filledAt, orderTable.id),
    db.select().from(tradeJournalTable).orderBy(tradeJournalTable.entryOrderId),
  ]);
  return { orders, journals };
}

export type RestoreResult = { ordersAdded: number; ordersKnown: number; notesSaved: number; notesKept: number };

/**
 * Adds a backup to the database without removing anything and without duplicates:
 * - an order that is not there yet is added; an order that is already there keeps its data from OKX, and only
 *   gets the take profit link from the backup when it has none;
 * - a note is written when the trade has no note yet, or when the note in the backup is newer.
 */
export async function restoreBackup(backup: Backup): Promise<RestoreResult> {
  return db.transaction(async (tx) => {
    const ids = backup.orders.map((o) => o.id);
    const known = new Set<string>();
    for (let i = 0; i < ids.length; i += 1000) {
      const rows = await tx.select({ id: orderTable.id }).from(orderTable).where(inArray(orderTable.id, ids.slice(i, i + 1000)));
      rows.forEach((r) => known.add(r.id));
    }
    for (let i = 0; i < backup.orders.length; i += 500) {
      await tx.insert(orderTable).values(backup.orders.slice(i, i + 500)).onConflictDoUpdate({
        target: orderTable.id,
        set: {
          entryOrderId: sql`coalesce(${orderTable.entryOrderId}, excluded."entryOrderId")`,
          tpPrice: sql`coalesce(${orderTable.tpPrice}, excluded."tpPrice")`,
        },
      });
    }

    let notesSaved = 0;
    for (let i = 0; i < backup.journals.length; i += 500) {
      const saved = await tx
        .insert(tradeJournalTable)
        .values(backup.journals.slice(i, i + 500))
        .onConflictDoUpdate({
          target: tradeJournalTable.entryOrderId,
          set: { lessons: sql`excluded."lessons"`, tags: sql`excluded."tags"`, updatedAt: sql`excluded."updatedAt"` },
          setWhere: sql`${tradeJournalTable.updatedAt} < excluded."updatedAt"`,
        })
        .returning({ id: tradeJournalTable.entryOrderId });
      notesSaved += saved.length;
    }
    return { ordersAdded: ids.length - known.size, ordersKnown: known.size, notesSaved, notesKept: backup.journals.length - notesSaved };
  });
}
