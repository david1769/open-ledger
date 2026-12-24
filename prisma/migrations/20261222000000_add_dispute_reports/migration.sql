-- AlterTable: add disputeStatus to BudgetAllocation (default NONE for existing rows)
ALTER TABLE "BudgetAllocation" ADD COLUMN "disputeStatus" TEXT NOT NULL DEFAULT 'NONE';

-- CreateTable: project discrepancy reports (no reporter PII stored)
CREATE TABLE "ProjectDiscrepancyReport" (
    "id"                 TEXT NOT NULL,
    "budgetAllocationId" TEXT NOT NULL,
    "description"        TEXT NOT NULL,
    "photoUrl"           TEXT,
    "reportedWard"       TEXT,
    "createdAt"          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectDiscrepancyReport_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "ProjectDiscrepancyReport"
    ADD CONSTRAINT "ProjectDiscrepancyReport_budgetAllocationId_fkey"
    FOREIGN KEY ("budgetAllocationId")
    REFERENCES "BudgetAllocation"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
