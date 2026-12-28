DROP INDEX "OkxOrder_tags_idx";--> statement-breakpoint
CREATE INDEX "OkxOrder_entryOrderId_idx" ON "OkxOrder" USING btree ("entryOrderId");--> statement-breakpoint
ALTER TABLE "OkxOrder" DROP COLUMN "lessons";--> statement-breakpoint
ALTER TABLE "OkxOrder" DROP COLUMN "tags";--> statement-breakpoint
ALTER TABLE "OkxOrder" DROP COLUMN "journalUpdatedAt";