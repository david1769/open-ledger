import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AuditLedgerService } from '../audit-ledger/audit-ledger.service';
import { AuditController } from '../audit/audit.controller';
import { RolesGuard } from '../auth/roles.guard';
import { FraudDetectionService } from '../fraud-detection/fraud-detection.service';
import { PopiaDataMaskingInterceptor } from '../privacy/popia-data-masking.interceptor';
import { PrismaModule } from '../prisma/prisma.module';
import { ProcurementController } from '../procurement/procurement.controller';
import { PublicController } from '../public/public.controller';

@Module({
  imports: [PrismaModule],
  controllers: [PublicController, ProcurementController, AuditController],
  providers: [
    RolesGuard,
    FraudDetectionService,
    AuditLedgerService,
    {
      provide: APP_INTERCEPTOR,
      useClass: PopiaDataMaskingInterceptor,
    },
  ],
})
export class ApiModule {}
