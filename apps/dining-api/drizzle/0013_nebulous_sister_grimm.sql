-- only non-kc users should have unique emails (for linking purposes). multiple keycloak users could share the same email, if somehow by email changes or whatnot. we don't want to overwrite one account with another just because of a shared email.
-- in other words, when an account gets upgraded to a keycloak account, the primary identifier changes from email to keycloak id.

ALTER TABLE "users" DROP CONSTRAINT "users_email_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "unique_emails_for_non_kc_users" ON "users" USING btree ("email") WHERE "users"."keycloak_id" is null;