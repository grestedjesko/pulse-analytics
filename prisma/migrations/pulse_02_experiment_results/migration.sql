-- AlterTable
ALTER TABLE "experiment" ADD COLUMN     "metrics" JSONB;

-- CreateTable
CREATE TABLE "experiment_snapshot" (
    "snapshot_id" UUID NOT NULL,
    "experiment_id" UUID NOT NULL,
    "start_date" TIMESTAMPTZ(6) NOT NULL,
    "end_date" TIMESTAMPTZ(6) NOT NULL,
    "exposures" JSONB NOT NULL,
    "results" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "experiment_snapshot_pkey" PRIMARY KEY ("snapshot_id")
);

-- CreateIndex
CREATE INDEX "experiment_snapshot_experiment_id_created_at_idx" ON "experiment_snapshot"("experiment_id", "created_at");

