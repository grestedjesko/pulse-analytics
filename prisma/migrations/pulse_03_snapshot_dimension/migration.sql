-- DropIndex
DROP INDEX "experiment_snapshot_experiment_id_created_at_idx";

-- AlterTable
ALTER TABLE "experiment_snapshot" ADD COLUMN     "dimension" VARCHAR(20);

-- CreateIndex
CREATE INDEX "experiment_snapshot_experiment_id_dimension_created_at_idx" ON "experiment_snapshot"("experiment_id", "dimension", "created_at");
