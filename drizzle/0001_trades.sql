CREATE TABLE "TradeJournal" (
	"entryOrderId" text PRIMARY KEY NOT NULL,
	"lessons" text,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"updatedAt" timestamp (3) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "OkxOrder" ADD COLUMN "source" text;--> statement-breakpoint
ALTER TABLE "OkxOrder" ADD COLUMN "algoId" text;--> statement-breakpoint
ALTER TABLE "OkxOrder" ADD COLUMN "tpPrice" double precision;--> statement-breakpoint
ALTER TABLE "OkxOrder" ADD COLUMN "entryOrderId" text;