ALTER TABLE "AccountValue" DROP CONSTRAINT "AccountValue_pkey";--> statement-breakpoint
ALTER TABLE "AccountValue" ADD CONSTRAINT "AccountValue_day_manual_pk" PRIMARY KEY("day","manual");
