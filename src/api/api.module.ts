import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AuditLedgerService } from '../audit-ledger/audit-ledger.service';
import { AuditController } from '../audit/audit.controller';
import { AuthModule } from '../auth/auth.module';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { FraudDetectionService } from '../fraud-detection/fraud-detection.service';
import { HealthController } from '../health/health.controller';
import { PopiaMaskInterceptor } from '../common/interceptors/popia-mask.interceptor';
import { PrismaModule } from '../prisma/prisma.module';
import { ProcurementController } from '../procurement/procurement.controller';
import { ProcurementService } from '../procurement/procurement.service';
import { PublicController } from '../public/public.controller';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [
    HealthController,
    PublicController,
    ProcurementController,
    AuditController,
  ],
  providers: [
    RolesGuard,
    JwtAuthGuard,
    FraudDetectionService,
    AuditLedgerService,
    ProcurementService,
    {
      provide: APP_INTERCEPTOR,
      useClass: PopiaMaskInterceptor,
    },
  ],
  exports: [JwtAuthGuard, RolesGuard],
})
export class ApiModule {}
