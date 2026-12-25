import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

dotenv.config({ path: path.join(rootDir, '.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const rawSecret = process.env.SESSION_SECRET?.trim() || '';

if (
  nodeEnv === 'production' &&
  (!rawSecret || rawSecret === 'change-this-to-a-long-random-secret-in-production' || rawSecret.length < 24)
) {
  throw new Error(
    'Üretim ortamında (NODE_ENV=production) en az 24 karakterlik güçlü bir SESSION_SECRET tanımlanmalıdır.'
  );
}

const dbPath = path.resolve(rootDir, process.env.DB_PATH || './data/sinav-panel.db');

export const env = {
  rootDir,
  port: Number(process.env.PORT || 3001),
  host: process.env.HOST || '127.0.0.1',
  nodeEnv,
  dbPath,
  dataDir: path.dirname(dbPath),
  sessionSecret: rawSecret || 'biga-myo-dev-fallback-secret-change-me',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
};
