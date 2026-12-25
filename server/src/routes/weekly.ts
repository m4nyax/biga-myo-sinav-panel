import type { FastifyInstance } from 'fastify';
import { weeklyItemSchema } from '@sinav-panel/shared';
import { getDb } from '../db/connection.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';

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
      const parsed = weeklyItemSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ error: parsed.error.issues[0]?.message || 'Tüm zorunlu ders programı alanları doldurulmalıdır.' });
      }
      const b = parsed.data;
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
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const db = getDb();
      const res = db
        .prepare("UPDATE weekly_schedule_items SET deleted_at = datetime('now') WHERE id = ? AND deleted_at IS NULL")
        .run(id);
      if (res.changes === 0) return reply.code(404).send({ error: 'Kayıt bulunamadı.' });
      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'SOFT_DELETE',
        entityType: 'weekly_schedule_items',
        entityId: id,
        summary: `Haftalık program kaydı silindi (#${id}).`,
      });
      return { ok: true };
    }
  );
}
