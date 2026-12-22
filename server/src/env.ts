import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

dotenv.config({ path: path.join(rootDir, '.env') });

export const env = {
  rootDir,
  port: Number(process.env.PORT || 3001),
  host: process.env.HOST || '127.0.0.1',
  nodeEnv: process.env.NODE_ENV || 'development',
  dbPath: path.resolve(rootDir, process.env.DB_PATH || './data/sinav-panel.db'),
  sessionSecret: process.env.SESSION_SECRET || 'biga-myo-dev-fallback-secret-change-me',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
};
