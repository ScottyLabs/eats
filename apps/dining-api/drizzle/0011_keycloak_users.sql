ALTER TABLE "users" ALTER COLUMN "google_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "keycloak_id" text;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_keycloak_id_unique" UNIQUE("keycloak_id");--> statement-breakpoint
-- Emails become the key that links legacy (Google) users to their Keycloak accounts, so merge users sharing an
-- email (in any letter case) into the oldest one first. Their reviews, reports and sessions move over, and when
-- both reviewed the same thing, the oldest user's review stays (otherwise the most recently updated one).
CREATE TEMPORARY TABLE "user_merges" AS
SELECT "id" AS "duplicate_id", "keeper_id" FROM (
	SELECT "id", min("id") OVER (PARTITION BY lower("email")) AS "keeper_id" FROM "users"
) AS "grouped"
WHERE "id" <> "keeper_id";--> statement-breakpoint
DELETE FROM "star_reviews" WHERE "id" IN (
	SELECT "id" FROM (
		SELECT "star_reviews"."id", row_number() OVER (
			PARTITION BY "location_id", coalesce("keeper_id", "user_id")
			ORDER BY ("keeper_id" IS NULL) DESC, "updated_at" DESC
		) AS "rank"
		FROM "star_reviews" LEFT JOIN "user_merges" ON "duplicate_id" = "user_id"
	) AS "ranked"
	WHERE "rank" > 1
);--> statement-breakpoint
UPDATE "star_reviews" SET "user_id" = "keeper_id" FROM "user_merges" WHERE "user_id" = "duplicate_id";--> statement-breakpoint
DELETE FROM "tag_reviews" WHERE "id" IN (
	SELECT "id" FROM (
		SELECT "tag_reviews"."id", row_number() OVER (
			PARTITION BY "location_id", "tag_id", coalesce("keeper_id", "user_id")
			ORDER BY ("keeper_id" IS NULL) DESC, "updated_at" DESC
		) AS "rank"
		FROM "tag_reviews" LEFT JOIN "user_merges" ON "duplicate_id" = "user_id"
	) AS "ranked"
	WHERE "rank" > 1
);--> statement-breakpoint
UPDATE "tag_reviews" SET "user_id" = "keeper_id" FROM "user_merges" WHERE "user_id" = "duplicate_id";--> statement-breakpoint
UPDATE "reports" SET "user_id" = "keeper_id" FROM "user_merges" WHERE "user_id" = "duplicate_id";--> statement-breakpoint
UPDATE "sessions" SET "user_id" = "keeper_id" FROM "user_merges" WHERE "user_id" = "duplicate_id";--> statement-breakpoint
DELETE FROM "users" WHERE "id" IN (SELECT "duplicate_id" FROM "user_merges");--> statement-breakpoint
DROP TABLE "user_merges";--> statement-breakpoint
UPDATE "users" SET "email" = lower("email") WHERE "email" <> lower("email");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_email_unique" UNIQUE("email");
