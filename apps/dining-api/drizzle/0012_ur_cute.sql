
-- I had to manually write this file because Drizzle botched the migration :SOB:

ALTER TYPE "public"."externalIdType" RENAME TO "externalSourceType";--> statement-breakpoint
CREATE TABLE "grubhub_refresh_token" (
	"token_value" text NOT NULL,
	"refreshed_at" date NOT NULL,
	"expires_at" date NOT NULL
);
--> statement-breakpoint

-- should drop the column that uses externalSourceType first
ALTER TABLE "external_id_to_internal_id" DROP COLUMN "external_id_type";

-- enum value switch-up
DROP TYPE "public"."externalSourceType";--> statement-breakpoint
CREATE TYPE "public"."externalSourceType" AS ENUM('STUDENT_AFFAIRS_WEBSITE', 'GRUBHUB');--> statement-breakpoint

-- internal ids can be null in the mapping (aka unset)
ALTER TABLE "external_id_to_internal_id" ALTER COLUMN "internal_id" DROP NOT NULL;--> statement-breakpoint


-- pk on both (external_id, external_id_source) instead of just external_id
ALTER TABLE "external_id_to_internal_id" ADD COLUMN "external_id_source" "externalSourceType" DEFAULT 'STUDENT_AFFAIRS_WEBSITE';--> statement-breakpoint
ALTER TABLE "external_id_to_internal_id" DROP CONSTRAINT IF EXISTS "external_id_to_internal_id_external_id_unique";--> statement-breakpoint
ALTER TABLE "external_id_to_internal_id" DROP CONSTRAINT IF EXISTS "concept_id_to_internal_id_pkey";--> statement-breakpoint -- for whatever reason, this key exists in my dev db.
ALTER TABLE "external_id_to_internal_id" ADD CONSTRAINT "external_id_pk" PRIMARY KEY("external_id","external_id_source");--> statement-breakpoint

-- pk on (date,source) instead of just date
ALTER TABLE "time_overwrites_table" DROP CONSTRAINT "time_overwrites_table_location_id_date_pk";--> statement-breakpoint
ALTER TABLE "time_overwrites_table" ADD COLUMN "for_source" "externalSourceType" DEFAULT 'STUDENT_AFFAIRS_WEBSITE' NOT NULL;--> statement-breakpoint
ALTER TABLE "time_overwrites_table" ADD CONSTRAINT "time_overwrites_table_location_id_for_source_date_pk" PRIMARY KEY("location_id","for_source","date");--> statement-breakpoint

-- the grubhub metadata for the other tables
ALTER TABLE "location_data" ADD COLUMN "grubhub_available" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "location_data" ADD COLUMN "grubhub_meal_block_menu_deep_link" text;--> statement-breakpoint
ALTER TABLE "location_data" ADD COLUMN "grubhub_retail_menu_deep_link" text;--> statement-breakpoint
ALTER TABLE "overwrites_table" ADD COLUMN "grubhub_available" boolean;--> statement-breakpoint
ALTER TABLE "overwrites_table" ADD COLUMN "grubhub_meal_block_menu_deep_link" text;--> statement-breakpoint
ALTER TABLE "overwrites_table" ADD COLUMN "grubhub_retail_menu_deep_link" text;--> statement-breakpoint
ALTER TABLE "location_times" ADD COLUMN "source" "externalSourceType" DEFAULT 'STUDENT_AFFAIRS_WEBSITE' NOT NULL;--> statement-breakpoint

-- 0012 (change to actual timestamps and add default and also id)

ALTER TABLE "grubhub_refresh_token" ALTER COLUMN "refreshed_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "grubhub_refresh_token" ALTER COLUMN "refreshed_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "grubhub_refresh_token" ALTER COLUMN "expires_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "grubhub_refresh_token" ADD COLUMN "id" integer PRIMARY KEY NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "grubhub_refresh_token_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1);