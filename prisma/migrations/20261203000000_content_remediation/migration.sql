CREATE TYPE "ContentChannel" AS ENUM ('wordpress', 'discourse', 'reddit', 'forum', 'wikipedia');
CREATE TYPE "ContentRemediationStatus" AS ENUM ('draft', 'rejected', 'manual_review', 'publishing', 'published', 'publish_failed', 'publish_unknown', 'recorded');
CREATE TYPE "ContentBacklinkStatus" AS ENUM ('unknown', 'present', 'absent');

CREATE TABLE "content_remediation_items" (
    "id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "gap_id" TEXT NOT NULL,
    "channel" "ContentChannel" NOT NULL,
    "status" "ContentRemediationStatus" NOT NULL DEFAULT 'draft',
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "target_url" TEXT,
    "sources" JSONB NOT NULL,
    "follow_up_queries" TEXT[],
    "source_run_id" TEXT,
    "publication_url" TEXT,
    "external_id" TEXT,
    "backlink" "ContentBacklinkStatus" NOT NULL DEFAULT 'unknown',
    "created_by" TEXT NOT NULL,
    "reviewed_by" TEXT,
    "published_at" TIMESTAMP(3),
    "checked_at" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "content_remediation_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "content_remediation_items_project_id_updated_at_idx" ON "content_remediation_items"("project_id", "updated_at");
CREATE INDEX "content_remediation_items_project_id_gap_id_channel_idx" ON "content_remediation_items"("project_id", "gap_id", "channel");
ALTER TABLE "content_remediation_items" ADD CONSTRAINT "content_remediation_items_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
