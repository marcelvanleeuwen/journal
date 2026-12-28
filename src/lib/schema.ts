// Data model of the journal.
// After a change here: `npm run db:generate` writes a migration to drizzle/, `npm run db:migrate` applies it.
import { sql } from "drizzle-orm";
import { doublePrecision, index, integer, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const orderSide = pgEnum("OrderSide", ["buy", "sell"]);

const time = () => timestamp({ precision: 3, mode: "date" });

/** An order at OKX that was (partly) filled, with your own journal notes. */
export const orderTable = pgTable(
  "OkxOrder",
  {
    /** OKX order id */
    id: text().primaryKey(),
    instId: text().notNull(),
    side: orderSide().notNull(),
    /** market, limit, post_only, ioc, ... */
    ordType: text().notNull(),
    /** filled, canceled (partly filled), ... */
    state: text().notNull(),
    /** Limit price; null for a market order */
    price: doublePrecision(),
    avgPrice: doublePrecision().notNull(),
    /** Filled amount in BTC */
    size: doublePrecision().notNull(),
    /** Value in USDC */
    notional: doublePrecision().notNull(),
    /** Fee paid (positive) in feeCcy */
    fee: doublePrecision().notNull().default(0),
    feeCcy: text(),
    rebate: doublePrecision().notNull().default(0),
    rebateCcy: text(),
    createdAt: time().notNull(),
    filledAt: time().notNull(),
    syncedAt: time().notNull(),
    // ---- Your journal ----
    lessons: text(),
    tags: text().array().notNull().default(sql`'{}'::text[]`),
    journalUpdatedAt: time(),
  },
  (t) => [index("OkxOrder_filledAt_idx").on(t.filledAt), index("OkxOrder_tags_idx").using("gin", t.tags)],
);

/** State of the last sync with OKX (one row). */
export const syncTable = pgTable("Sync", {
  id: text().primaryKey(),
  lastSyncAt: time(),
  lastSuccessAt: time(),
  lastError: text(),
  /** Permission of the API key as OKX reported it */
  permission: text(),
  /** Orders received from OKX in the last successful sync */
  received: integer(),
});
