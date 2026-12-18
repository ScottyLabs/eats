ALTER TABLE "grubhub_refresh_token" ALTER COLUMN "refreshed_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "grubhub_refresh_token" ALTER COLUMN "refreshed_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "grubhub_refresh_token" ALTER COLUMN "expires_at" SET DATA TYPE timestamp with time zone;--> statement-breakpoint
ALTER TABLE "grubhub_refresh_token" ADD COLUMN "id" integer PRIMARY KEY NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "grubhub_refresh_token_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1);