// Data model of the journal.
// After a change here: `npm run db:generate` writes a migration to drizzle/, `npm run db:migrate` applies it.
import { sql } from "drizzle-orm";
import { boolean, doublePrecision, index, integer, pgEnum, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

export const orderSide = pgEnum("OrderSide", ["buy", "sell"]);

const time = () => timestamp({ precision: 3, mode: "date" });

/** A filled order at OKX that is part of a trade: a buy with a take profit (TP), or the sell made by that TP. */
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
    /** OKX order source: "7" = made by a TP/SL order */
    source: text(),
    /** Sell made by an algo order: the id of that algo order */
    algoId: text(),
    /** Buy: TP price on the order form. TP sell: the TP price that was hit. */
    tpPrice: doublePrecision(),
    /** TP sell: the id of the buy it belongs to */
    entryOrderId: text(),
  },
  (t) => [index("OkxOrder_filledAt_idx").on(t.filledAt), index("OkxOrder_entryOrderId_idx").on(t.entryOrderId)],
);

/** Your notes on a trade. The trade itself is worked out from the orders; the id is the id of its buy. */
export const tradeJournalTable = pgTable("TradeJournal", {
  entryOrderId: text().primaryKey(),
  lessons: text(),
  tags: text().array().notNull().default(sql`'{}'::text[]`),
  updatedAt: time().notNull(),
});

/** Value of the OKX trading account per day, saved by the sync. OKX does not give old values. */
export const accountValueTable = pgTable(
  "AccountValue",
  {
    /** yyyy-mm-dd, Amsterdam time */
    day: text().notNull(),
    /** In USD */
    value: doublePrecision().notNull(),
    /** Typed in on the statistics page. Kept next to the value from OKX, so removing it brings that one back. */
    manual: boolean().notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.day, t.manual] })],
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
