import "server-only";
import { inArray, sql } from "drizzle-orm";
import type { Backup } from "./backup.ts";
import { db } from "./db.ts";
import { accountValueTable, orderTable, tradeJournalTable } from "./schema.ts";

/** Everything the journal cannot get back from OKX: the stored orders with their links, your notes and the account values. */
export async function readBackup(): Promise<Backup> {
  const [orders, journals, accountValues] = await Promise.all([
    db.select().from(orderTable).orderBy(orderTable.filledAt, orderTable.id),
    db.select().from(tradeJournalTable).orderBy(tradeJournalTable.entryOrderId),
    db.select().from(accountValueTable).orderBy(accountValueTable.day, accountValueTable.manual),
  ]);
  return { orders, journals, accountValues };
}

export type RestoreResult = { ordersAdded: number; ordersKnown: number; notesSaved: number; notesKept: number; valuesAdded: number };

/**
 * Adds a backup to the database without removing anything and without duplicates:
 * - an order that is not there yet is added; an order that is already there keeps its data from OKX, and only
 *   gets the take profit link from the backup when it has none;
 * - a note is written when the trade has no note yet, or when the note in the backup is newer;
 * - an account value is added when there is none of the same kind for that day yet.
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
    let valuesAdded = 0;
    for (let i = 0; i < backup.accountValues.length; i += 500) {
      const added = await tx.insert(accountValueTable).values(backup.accountValues.slice(i, i + 500)).onConflictDoNothing().returning({ day: accountValueTable.day });
      valuesAdded += added.length;
    }
    return { ordersAdded: ids.length - known.size, ordersKnown: known.size, notesSaved, notesKept: backup.journals.length - notesSaved, valuesAdded };
  });
}
