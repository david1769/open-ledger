import { SetMetadata } from '@nestjs/common';

export const PUBLIC_ROUTE_METADATA_KEY = 'open-ledger:public';

export const Public = () => SetMetadata(PUBLIC_ROUTE_METADATA_KEY, true);
