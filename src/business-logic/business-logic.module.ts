import { Module } from '@nestjs/common';
import { AuditLedgerService } from '../audit-ledger/audit-ledger.service';
import { FraudDetectionService } from '../fraud-detection/fraud-detection.service';

@Module({
  providers: [AuditLedgerService, FraudDetectionService],
  exports: [AuditLedgerService, FraudDetectionService],
})
export class BusinessLogicModule {}
