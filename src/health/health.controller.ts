import { Controller, Get } from '@nestjs/common';
import { Public } from '../auth/roles.decorator';

@Controller()
export class HealthController {
  @Get()
  @Public()
  getHealth() {
    return {
      status: 'ok',
      message: 'OpenLedger ZA API is running. API routes are under /api/v1.',
    };
  }
}
