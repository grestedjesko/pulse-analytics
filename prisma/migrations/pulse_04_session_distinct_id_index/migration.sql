-- CreateIndex
CREATE INDEX "session_website_id_distinct_id_idx" ON "session"("website_id", "distinct_id");
