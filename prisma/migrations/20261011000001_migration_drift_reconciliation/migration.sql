-- Reconciles databases built from migrations with schema.prisma (verified via
-- `prisma migrate diff --from-migrations ... --exit-code`, now a CI gate).

-- 1. The 3-column unique index predates multi-model sampling: a second
--    provider model sampling the same (run, query, sample_index) slot collides
--    because model_key is not part of the key. schema.prisma has carried the
--    4-column @@unique for a while, but no migration was generated.
--    Safe unconditionally: wherever the 3-column unique index holds, every
--    4-column group is also unique (adding a column can only split groups).
DROP INDEX "query_samples_run_id_query_id_sample_index_key";
CREATE UNIQUE INDEX IF NOT EXISTS "query_samples_run_id_query_id_model_key_sample_index_key"
  ON "query_samples"("run_id", "query_id", "model_key", "sample_index");

-- 2. The evidence_trust_layer migration added assignment_seed / protocol with
--    placeholder defaults ("legacy"); the schema deliberately declares no
--    defaults so callers must state them. Metadata-only change, no data touched.
ALTER TABLE "cognition_experiments" ALTER COLUMN "assignment_seed" DROP DEFAULT;
ALTER TABLE "cognition_experiments" ALTER COLUMN "protocol" DROP DEFAULT;
