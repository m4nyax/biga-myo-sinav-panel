import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import { cloneTermSchema, examTermSchema, type ExamTermDTO } from '@sinav-panel/shared';
import { getDb } from '../db/connection.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';

interface RawTermRow {
  id: number;
  academic_year: string;
  semester: ExamTermDTO['semester'];
  exam_kind: ExamTermDTO['exam_kind'];
  start_date: string;
  end_date: string;
  excluded_dates_json: string;
  session_times_json: string;
  break_minutes: number;
  is_active: number;
  parent_term_id: number | null;
}

function mapTerm(r: RawTermRow): ExamTermDTO {
  return {
    id: r.id,
    academic_year: r.academic_year,
    semester: r.semester,
    exam_kind: r.exam_kind,
    start_date: r.start_date,
    end_date: r.end_date,
    excluded_dates: JSON.parse(r.excluded_dates_json || '[]'),
    session_times: JSON.parse(r.session_times_json || '[]'),
    break_minutes: r.break_minutes,
    is_active: Boolean(r.is_active),
    parent_term_id: r.parent_term_id,
  };
}

export async function termsRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/terms', { preHandler: [requireAuth] }, async () => {
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM exam_terms WHERE deleted_at IS NULL ORDER BY is_active DESC, start_date DESC')
      .all() as RawTermRow[];
    return { terms: rows.map(mapTerm) };
  });

  app.post(
    '/api/terms',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const parsed = examTermSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Geçersiz dönem bilgisi.' });
      }
      const t = parsed.data;
      if (t.end_date < t.start_date) {
        return reply.code(400).send({ error: 'Bitiş tarihi başlangıç tarihinden önce olamaz.' });
      }

      const db = getDb();
      let newId = 0;
      const tx = db.transaction(() => {
        if (t.is_active) {
          db.prepare('UPDATE exam_terms SET is_active = 0').run();
        }
        const res = db
          .prepare(
            `INSERT INTO exam_terms (academic_year, semester, exam_kind, start_date, end_date, excluded_dates_json, session_times_json, break_minutes, is_active)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            t.academic_year,
            t.semester,
            t.exam_kind,
            t.start_date,
            t.end_date,
            JSON.stringify(t.excluded_dates),
            JSON.stringify(t.session_times),
            t.break_minutes,
            t.is_active ? 1 : 0
          );
        newId = Number(res.lastInsertRowid);

        // Create initial draft automatically for this term
        const pubCode = `BMYO-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        db.prepare(
          `INSERT INTO schedule_drafts (term_id, name, version_label, status, public_code, created_by)
           VALUES (?, ?, 'v1.0', 'draft', ?, ?)`
        ).run(newId, `${t.academic_year} ${t.semester} ${t.exam_kind} Taslak`, pubCode, request.currentUser!.id);
      });
      tx();

      const created = db.prepare('SELECT * FROM exam_terms WHERE id = ?').get(newId) as RawTermRow;
      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'CREATE',
        entityType: 'exam_terms',
        entityId: newId,
        summary: `Sınav dönemi oluşturuldu: ${t.academic_year} ${t.semester} ${t.exam_kind}`,
      });
      return reply.code(201).send({ term: mapTerm(created) });
    }
  );

  app.put(
    '/api/terms/:id',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const parsed = examTermSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Geçersiz dönem bilgisi.' });
      }
      const t = parsed.data;
      if (t.end_date < t.start_date) {
        return reply.code(400).send({ error: 'Bitiş tarihi başlangıç tarihinden önce olamaz.' });
      }

      const db = getDb();
      const tx = db.transaction(() => {
        if (t.is_active) {
          db.prepare('UPDATE exam_terms SET is_active = 0').run();
        }
        db.prepare(
          `UPDATE exam_terms
           SET academic_year = ?, semester = ?, exam_kind = ?, start_date = ?, end_date = ?, excluded_dates_json = ?, session_times_json = ?, break_minutes = ?, is_active = ?
           WHERE id = ? AND deleted_at IS NULL`
        ).run(
          t.academic_year,
          t.semester,
          t.exam_kind,
          t.start_date,
          t.end_date,
          JSON.stringify(t.excluded_dates),
          JSON.stringify(t.session_times),
          t.break_minutes,
          t.is_active ? 1 : 0,
          id
        );
      });
      tx();

      const updated = db.prepare('SELECT * FROM exam_terms WHERE id = ?').get(id) as RawTermRow | undefined;
      if (!updated) return reply.code(404).send({ error: 'Dönem bulunamadı.' });
      return { term: mapTerm(updated) };
    }
  );

  app.post(
    '/api/terms/:id/activate',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const db = getDb();
      const existing = db.prepare('SELECT id FROM exam_terms WHERE id = ? AND deleted_at IS NULL').get(id);
      if (!existing) return reply.code(404).send({ error: 'Dönem bulunamadı.' });

      db.transaction(() => {
        db.prepare('UPDATE exam_terms SET is_active = 0').run();
        db.prepare('UPDATE exam_terms SET is_active = 1 WHERE id = ?').run(id);
      })();

      const updated = db.prepare('SELECT * FROM exam_terms WHERE id = ?').get(id) as RawTermRow;
      return { term: mapTerm(updated) };
    }
  );

  app.post(
    '/api/terms/:id/clone',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const sourceId = Number((request.params as { id: string }).id);
      const parsed = cloneTermSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Geçersiz kopyalama bilgisi.' });
      }
      const db = getDb();
      const source = db.prepare('SELECT * FROM exam_terms WHERE id = ? AND deleted_at IS NULL').get(sourceId) as
        | RawTermRow
        | undefined;
      if (!source) return reply.code(404).send({ error: 'Kaynak dönem bulunamadı.' });

      const c = parsed.data;
      let newTermId = 0;
      db.transaction(() => {
        const res = db
          .prepare(
            `INSERT INTO exam_terms (academic_year, semester, exam_kind, start_date, end_date, excluded_dates_json, session_times_json, break_minutes, is_active, parent_term_id)
             VALUES (?, ?, ?, ?, ?, '[]', ?, ?, 0, ?)`
          )
          .run(
            c.academic_year,
            c.semester,
            c.exam_kind,
            c.start_date,
            c.end_date,
            source.session_times_json,
            source.break_minutes,
            source.id
          );
        newTermId = Number(res.lastInsertRowid);

        const pubCode = `BMYO-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        db.prepare(
          `INSERT INTO schedule_drafts (term_id, name, version_label, status, public_code, created_by)
           VALUES (?, ?, 'v1.0', 'draft', ?, ?)`
        ).run(newTermId, `${c.academic_year} ${c.semester} ${c.exam_kind} Taslak`, pubCode, request.currentUser!.id);
      })();

      const created = db.prepare('SELECT * FROM exam_terms WHERE id = ?').get(newTermId) as RawTermRow;
      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'CLONE_TERM',
        entityType: 'exam_terms',
        entityId: newTermId,
        summary: `Dönem kopyalandı: ${source.academic_year} ${source.exam_kind} → ${c.academic_year} ${c.exam_kind}`,
      });
      return reply.code(201).send({ term: mapTerm(created) });
    }
  );

  app.delete(
    '/api/terms/:id',
    { preHandler: [requireAuth, requireRole(['admin'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const db = getDb();
      const existing = db.prepare('SELECT academic_year, exam_kind FROM exam_terms WHERE id = ? AND deleted_at IS NULL').get(id) as
        | { academic_year: string; exam_kind: string }
        | undefined;
      if (!existing) return reply.code(404).send({ error: 'Dönem bulunamadı.' });

      db.prepare("UPDATE exam_terms SET deleted_at = datetime('now'), is_active = 0 WHERE id = ?").run(id);
      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'SOFT_DELETE',
        entityType: 'exam_terms',
        entityId: id,
        summary: `Sınav dönemi çöp kutusuna taşındı: ${existing.academic_year} ${existing.exam_kind}`,
      });
      return { ok: true };
    }
  );
}
