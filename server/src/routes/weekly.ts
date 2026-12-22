import type { FastifyInstance } from 'fastify';
import { getDb } from '../db/connection.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export async function weeklyRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/weekly', { preHandler: [requireAuth] }, async (request) => {
    const termIdParam = (request.query as { termId?: string }).termId;
    const db = getDb();
    let termId = termIdParam ? Number(termIdParam) : null;
    if (!termId) {
      const active = db
        .prepare('SELECT id FROM exam_terms WHERE deleted_at IS NULL ORDER BY is_active DESC, id DESC LIMIT 1')
        .get() as { id: number } | undefined;
      termId = active?.id ?? null;
    }
    if (!termId) return { items: [] };

    const items = db
      .prepare(
        `SELECT * FROM weekly_schedule_items
         WHERE term_id = ? AND deleted_at IS NULL
         ORDER BY day_of_week ASC, start_time ASC`
      )
      .all(termId);
    return { items };
  });

  app.post(
    '/api/weekly',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const b = (request.body || {}) as {
        term_id: number;
        program_id: number;
        course_id: number;
        instructor_id?: number | null;
        room_id?: number | null;
        day_of_week: number;
        start_time: string;
        end_time: string;
      };
      if (!b.term_id || !b.program_id || !b.course_id || !b.day_of_week || !b.start_time || !b.end_time) {
        return reply.code(400).send({ error: 'Tüm zorunlu ders programı alanları doldurulmalıdır.' });
      }
      const db = getDb();
      const res = db
        .prepare(
          `INSERT INTO weekly_schedule_items (term_id, program_id, course_id, instructor_id, room_id, day_of_week, start_time, end_time)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          b.term_id,
          b.program_id,
          b.course_id,
          b.instructor_id ?? null,
          b.room_id ?? null,
          b.day_of_week,
          b.start_time,
          b.end_time
        );
      const created = db
        .prepare('SELECT * FROM weekly_schedule_items WHERE id = ?')
        .get(res.lastInsertRowid);
      return reply.code(201).send({ item: created });
    }
  );

  app.delete(
    '/api/weekly/:id',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request) => {
      const id = Number((request.params as { id: string }).id);
      const db = getDb();
      db.prepare("UPDATE weekly_schedule_items SET deleted_at = datetime('now') WHERE id = ?").run(id);
      return { ok: true };
    }
  );
}
