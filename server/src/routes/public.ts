import type { FastifyInstance } from 'fastify';
import { updateUnavailabilitySchema } from '@sinav-panel/shared';
import { getDb } from '../db/connection.js';
import { loadSchedulerContext } from './scheduler.js';

export async function publicRoutes(app: FastifyInstance): Promise<void> {
  // Public sanitized Student QR Portal
  app.get(
    '/api/public/schedule/:publicCode',
    { config: { rateLimit: { max: 90, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const publicCode = String((request.params as { publicCode: string }).publicCode || '').trim();
      const db = getDb();
      const draft = db
        .prepare("SELECT id FROM schedule_drafts WHERE public_code = ? AND status = 'published' AND deleted_at IS NULL")
        .get(publicCode) as { id: number } | undefined;

      if (!draft) {
        return reply.code(404).send({ error: 'Bu koda ait yayınlanmış sınav programı bulunamadı.' });
      }

      const loaded = loadSchedulerContext(draft.id);
      if (!loaded) {
        return reply.code(404).send({ error: 'Sınav programı yüklenemedi.' });
      }

      const settings = db
        .prepare('SELECT institution_name, university_name, logo_mode, default_rules_text FROM institution_settings WHERE id = 1')
        .get() as {
        institution_name: string;
        university_name: string;
        logo_mode: string;
        default_rules_text: string;
      };

      const courseMap = new Map(loaded.ctx.courses.map((c) => [c.id, c]));
      const programMap = new Map(loaded.ctx.programs.map((p) => [p.id, p]));
      const roomMap = new Map(loaded.ctx.rooms.map((r) => [r.id, r]));

      // Strictly sanitized output — NO private instructor notes, phones, emails, or internal IDs
      const exams = loaded.hydratedExams.map((ex) => {
        const c = courseMap.get(ex.course_id);
        const p = c ? programMap.get(c.program_id) : undefined;
        return {
          id: ex.id,
          exam_date: ex.exam_date,
          start_time: ex.start_time,
          duration_min: ex.duration_min,
          is_modified: ex.is_modified,
          previous_date: ex.previous_snapshot?.exam_date ?? null,
          previous_time: ex.previous_snapshot?.start_time ?? null,
          course_code: c?.code || '',
          course_name: c?.name || '',
          exam_type: c?.exam_type || 'written',
          rule_tags: c?.rule_tags || [],
          program_id: p?.id ?? null,
          program_code: p?.code || '',
          program_name: p?.name || '',
          rooms: ex.rooms.map((r) => {
            const rm = roomMap.get(r.room_id);
            return {
              code: rm?.code || '',
              name: rm?.name || '',
              building: rm?.building || '',
            };
          }),
        };
      });

      return {
        institution: settings,
        term: {
          academic_year: loaded.ctx.term.academic_year,
          semester: loaded.ctx.term.semester,
          exam_kind: loaded.ctx.term.exam_kind,
          start_date: loaded.ctx.term.start_date,
          end_date: loaded.ctx.term.end_date,
        },
        draft: {
          name: loaded.draft.name,
          version_label: loaded.draft.version_label,
          status: loaded.draft.status,
          published_at: loaded.draft.published_at,
          public_code: loaded.draft.public_code,
        },
        programs: loaded.ctx.programs.map((p) => ({
          id: p.id,
          code: p.code,
          name: p.name,
          grade_level: p.grade_level,
          education_type: p.education_type,
        })),
        exams,
      };
    }
  );

  // Public passwordless Instructor Availability Form (GET)
  app.get(
    '/api/public/availability/:token',
    { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const token = String((request.params as { token: string }).token || '').trim();
      const db = getDb();
      const inst = db
        .prepare(
          'SELECT id, title, full_name, availability_locked FROM instructors WHERE availability_token = ? AND deleted_at IS NULL'
        )
        .get(token) as
        | { id: number; title: string; full_name: string; availability_locked: number }
        | undefined;

      if (!inst) {
        return reply.code(404).send({ error: 'Geçersiz veya yenilenmiş müsaitlik bağlantısı.' });
      }

      const slots = db
        .prepare(
          'SELECT day_of_week, exam_date, session_label, reason FROM instructor_unavailability WHERE instructor_id = ? AND term_id IS NULL'
        )
        .all(inst.id);

      const activeTerm = db
        .prepare('SELECT session_times_json FROM exam_terms WHERE deleted_at IS NULL ORDER BY is_active DESC, id DESC LIMIT 1')
        .get() as { session_times_json: string } | undefined;
      let sessionTimes = ['09:00', '10:30', '13:30', '15:00'];
      if (activeTerm?.session_times_json) {
        try {
          const parsed = JSON.parse(activeTerm.session_times_json);
          if (Array.isArray(parsed) && parsed.length > 0) sessionTimes = parsed;
        } catch {
          // keep defaults
        }
      }

      return {
        instructor: {
          title: inst.title,
          full_name: inst.full_name,
          availability_locked: Boolean(inst.availability_locked),
        },
        session_times: sessionTimes,
        slots,
      };
    }
  );

  // Public passwordless Instructor Availability Form (PUT)
  app.put(
    '/api/public/availability/:token',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const token = String((request.params as { token: string }).token || '').trim();
      const db = getDb();
      const inst = db
        .prepare(
          'SELECT id, full_name, availability_locked FROM instructors WHERE availability_token = ? AND deleted_at IS NULL'
        )
        .get(token) as { id: number; full_name: string; availability_locked: number } | undefined;

      if (!inst) {
        return reply.code(404).send({ error: 'Geçersiz veya yenilenmiş müsaitlik bağlantısı.' });
      }
      if (inst.availability_locked) {
        return reply.code(403).send({ error: 'Müsaitlik girişi yönetici tarafından kilitlenmiştir.' });
      }

      const parsed = updateUnavailabilitySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Geçersiz müsaitlik verisi.' });
      }

      db.transaction(() => {
        db.prepare('DELETE FROM instructor_unavailability WHERE instructor_id = ? AND term_id IS NULL').run(inst.id);
        const stmt = db.prepare(
          'INSERT INTO instructor_unavailability (instructor_id, term_id, day_of_week, exam_date, session_label, reason) VALUES (?, NULL, ?, ?, ?, ?)'
        );
        for (const s of parsed.data.slots) {
          stmt.run(inst.id, s.day_of_week ?? null, s.exam_date ?? null, s.session_label, s.reason ?? 'Müsait değil');
        }
      })();

      return { ok: true, savedCount: parsed.data.slots.length };
    }
  );
}
