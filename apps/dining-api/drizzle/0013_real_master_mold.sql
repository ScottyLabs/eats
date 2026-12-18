-- redundant, but whatever :P
-- the pk on (external_id, external_id_source) implicitly sets external_id_source to 
-- be NOT NULL, but drizzle doesn't know that so this is just to let it know
ALTER TABLE "external_id_to_internal_id" ALTER COLUMN "external_id_source" SET NOT NULL;