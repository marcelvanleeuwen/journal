CREATE TABLE "AccountValue" (
	"day" text PRIMARY KEY NOT NULL,
	"value" double precision NOT NULL,
	"manual" boolean DEFAULT false NOT NULL
);
