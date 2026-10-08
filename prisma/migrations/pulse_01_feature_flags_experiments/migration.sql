-- CreateTable
CREATE TABLE "feature_flag" (
    "flag_id" UUID NOT NULL,
    "website_id" UUID NOT NULL,
    "key" VARCHAR(100) NOT NULL,
    "description" VARCHAR(500),
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "default_value" JSONB NOT NULL,
    "rollout" JSONB,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6),

    CONSTRAINT "feature_flag_pkey" PRIMARY KEY ("flag_id")
);

-- CreateTable
CREATE TABLE "experiment" (
    "experiment_id" UUID NOT NULL,
    "website_id" UUID NOT NULL,
    "flag_id" UUID NOT NULL,
    "key" VARCHAR(100) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "hypothesis" VARCHAR(2000),
    "status" VARCHAR(20) NOT NULL DEFAULT 'draft',
    "coverage" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "variations" JSONB NOT NULL,
    "phase" INTEGER NOT NULL DEFAULT 0,
    "winner" VARCHAR(100),
    "started_at" TIMESTAMPTZ(6),
    "ended_at" TIMESTAMPTZ(6),
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6),

    CONSTRAINT "experiment_pkey" PRIMARY KEY ("experiment_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "feature_flag_website_id_key_key" ON "feature_flag"("website_id", "key");

-- CreateIndex
CREATE INDEX "experiment_flag_id_idx" ON "experiment"("flag_id");

-- CreateIndex
CREATE UNIQUE INDEX "experiment_website_id_key_key" ON "experiment"("website_id", "key");

