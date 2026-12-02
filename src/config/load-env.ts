import { existsSync } from 'node:fs';
import { config } from 'dotenv';

config({ path: existsSync('.env') ? '.env' : '.env.local' });
