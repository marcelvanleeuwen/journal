CREATE TYPE "public"."OrderSide" AS ENUM('buy', 'sell');--> statement-breakpoint
CREATE TABLE "OkxOrder" (
	"id" text PRIMARY KEY NOT NULL,
	"instId" text NOT NULL,
	"side" "OrderSide" NOT NULL,
	"ordType" text NOT NULL,
	"state" text NOT NULL,
	"price" double precision,
	"avgPrice" double precision NOT NULL,
	"size" double precision NOT NULL,
	"notional" double precision NOT NULL,
	"fee" double precision DEFAULT 0 NOT NULL,
	"feeCcy" text,
	"rebate" double precision DEFAULT 0 NOT NULL,
	"rebateCcy" text,
	"createdAt" timestamp (3) NOT NULL,
	"filledAt" timestamp (3) NOT NULL,
	"syncedAt" timestamp (3) NOT NULL,
	"lessons" text,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"journalUpdatedAt" timestamp (3)
);
--> statement-breakpoint
CREATE TABLE "Sync" (
	"id" text PRIMARY KEY NOT NULL,
	"lastSyncAt" timestamp (3),
	"lastSuccessAt" timestamp (3),
	"lastError" text,
	"permission" text,
	"received" integer
);
--> statement-breakpoint
CREATE INDEX "OkxOrder_filledAt_idx" ON "OkxOrder" USING btree ("filledAt");--> statement-breakpoint
CREATE INDEX "OkxOrder_tags_idx" ON "OkxOrder" USING gin ("tags");