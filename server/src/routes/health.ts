import type { FastifyInstance } from 'fastify';
import { getDb } from '../db/connection.js';

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/health', async () => {
    const db = getDb();
    const row = db.prepare('SELECT 1 as ok').get() as { ok: number };
    const tableCount = (
      db
        .prepare("SELECT COUNT(*) as c FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
        .get() as { c: number }
    ).c;

    return {
      status: 'ok',
      db: row.ok === 1 ? 'connected' : 'error',
      tables: tableCount,
      timestamp: new Date().toISOString(),
    };
  });
}
