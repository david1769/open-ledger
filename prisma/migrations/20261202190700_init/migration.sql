-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "BudgetAllocation" (
    "id" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "municipality" TEXT NOT NULL,
    "ward" TEXT NOT NULL,
    "projectName" TEXT NOT NULL,
    "allocatedAmount" DECIMAL(18,2) NOT NULL,
    "remainingAmount" DECIMAL(18,2) NOT NULL,
    "fiscalYear" INTEGER NOT NULL,

    CONSTRAINT "BudgetAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Supplier" (
    "id" TEXT NOT NULL,
    "companyName" TEXT NOT NULL,
    "cipcNumber" TEXT NOT NULL,
    "taxCompliant" BOOLEAN NOT NULL,
    "isBlacklisted" BOOLEAN NOT NULL,
    "bankAccountHash" TEXT NOT NULL,
    "submissionIp" TEXT NOT NULL,

    CONSTRAINT "Supplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplierDirector" (
    "id" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "saIdNumber" TEXT NOT NULL,

    CONSTRAINT "SupplierDirector_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PersalEmployee" (
    "id" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "saIdNumber" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "role" TEXT NOT NULL,

    CONSTRAINT "PersalEmployee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TenderContract" (
    "id" TEXT NOT NULL,
    "budgetAllocationId" TEXT NOT NULL,
    "winningSupplierId" TEXT NOT NULL,
    "contractAmount" DECIMAL(18,2) NOT NULL,
    "benchmarkAmount" DECIMAL(18,2) NOT NULL,
    "status" TEXT NOT NULL,
    "riskScore" INTEGER NOT NULL,
    "flagReasons" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TenderContract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLedgerEntry" (
    "id" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "payloadJson" JSONB NOT NULL,
    "previousHash" TEXT NOT NULL,
    "currentHash" TEXT NOT NULL,

    CONSTRAINT "AuditLedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Supplier_cipcNumber_key" ON "Supplier"("cipcNumber");

-- CreateIndex
CREATE UNIQUE INDEX "PersalEmployee_saIdNumber_key" ON "PersalEmployee"("saIdNumber");

-- AddForeignKey
ALTER TABLE "SupplierDirector" ADD CONSTRAINT "SupplierDirector_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenderContract" ADD CONSTRAINT "TenderContract_budgetAllocationId_fkey" FOREIGN KEY ("budgetAllocationId") REFERENCES "BudgetAllocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenderContract" ADD CONSTRAINT "TenderContract_winningSupplierId_fkey" FOREIGN KEY ("winningSupplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
