-- AlterTable: add unitRate and docUrl to TenderContract (nullable, no default needed)
ALTER TABLE "TenderContract" ADD COLUMN "unitRate" DECIMAL(18,2);
ALTER TABLE "TenderContract" ADD COLUMN "docUrl"   TEXT;
