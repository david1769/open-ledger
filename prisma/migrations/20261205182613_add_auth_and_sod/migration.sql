-- CreateEnum
CREATE TYPE "Role" AS ENUM ('CITIZEN', 'SUPPLIER', 'PROCUREMENT_OFFICER', 'BID_ADJUDICATION_COMMITTEE', 'CFO_APPROVER', 'AGSA_AUDITOR');

-- AlterTable
ALTER TABLE "BudgetAllocation" ADD COLUMN     "municipalityCode" TEXT;

-- AlterTable
ALTER TABLE "TenderContract" ADD COLUMN     "createdByUserId" UUID;

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT,
    "fullName" TEXT NOT NULL,
    "saIdNumber" TEXT,
    "role" "Role" NOT NULL,
    "municipalityCode" TEXT,
    "cipcNumber" TEXT,
    "webAuthnCredentialId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApprovalSignature" (
    "id" TEXT NOT NULL,
    "tenderContractId" TEXT NOT NULL,
    "signerUserId" UUID NOT NULL,
    "signerRole" "Role" NOT NULL,
    "signatureHash" TEXT NOT NULL,
    "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApprovalSignature_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_saIdNumber_key" ON "User"("saIdNumber");

-- CreateIndex
CREATE INDEX "ApprovalSignature_signerUserId_idx" ON "ApprovalSignature"("signerUserId");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalSignature_tenderContractId_signerRole_key" ON "ApprovalSignature"("tenderContractId", "signerRole");

-- AddForeignKey
ALTER TABLE "TenderContract" ADD CONSTRAINT "TenderContract_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApprovalSignature" ADD CONSTRAINT "ApprovalSignature_tenderContractId_fkey" FOREIGN KEY ("tenderContractId") REFERENCES "TenderContract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApprovalSignature" ADD CONSTRAINT "ApprovalSignature_signerUserId_fkey" FOREIGN KEY ("signerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
