import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import crypto from 'node:crypto';
import {
  bulkImportSchema,
  commonGroupSchema,
  courseSchema,
  departmentSchema,
  instructorSchema,
  programSchema,
  roomSchema,
  updateUnavailabilitySchema,
  type CommonCourseGroupDTO,
  type CourseDTO,
  type DepartmentDTO,
  type InstructorDTO,
  type InstructorUnavailabilityDTO,
  type ProgramDTO,
  type RoomDTO,
} from '@sinav-panel/shared';
import { getDb } from '../db/connection.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';

function randomToken(bytes = 12): string {
  return crypto.randomBytes(bytes).toString('hex');
}

function parseJsonArray<T>(raw: string | null | undefined): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function assertDepartmentScope(
  request: FastifyRequest,
  reply: FastifyReply,
  targetDepartmentId: number | null | undefined
): boolean {
  const user = request.currentUser;
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'department_head') {
    if (!user.department_id || !targetDepartmentId || user.department_id !== targetDepartmentId) {
      reply.code(403).send({ error: 'Bölüm başkanı yalnızca kendi bölümündeki kayıtları düzenleyebilir.' });
      return false;
    }
    return true;
  }
  reply.code(403).send({ error: 'Bu işlem için yetkiniz bulunmuyor.' });
  return false;
}

export async function academicRoutes(app: FastifyInstance): Promise<void> {
  // ========================
  // DEPARTMENTS
  // ========================
  app.get('/api/academic/departments', { preHandler: [requireAuth] }, async () => {
    const db = getDb();
    const departments = db
      .prepare('SELECT * FROM departments WHERE deleted_at IS NULL ORDER BY sort_order ASC, name ASC')
      .all() as DepartmentDTO[];
    return { departments };
  });

  app.post(
    '/api/academic/departments',
    { preHandler: [requireAuth, requireRole(['admin'])] },
    async (request, reply) => {
      const parsed = departmentSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Geçersiz bölüm bilgisi.' });
      }
      const d = parsed.data;
      const db = getDb();
      const res = db
        .prepare(
          'INSERT INTO departments (name, code, color_hex, head_instructor_id, sort_order) VALUES (?, ?, ?, ?, ?)'
        )
        .run(d.name, d.code, d.color_hex, d.head_instructor_id ?? null, d.sort_order);
      const created = db
        .prepare('SELECT * FROM departments WHERE id = ?')
        .get(res.lastInsertRowid) as DepartmentDTO;

      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'CREATE',
        entityType: 'departments',
        entityId: created.id,
        summary: `Bölüm eklendi: ${created.name} (${created.code})`,
      });
      return reply.code(201).send({ department: created });
    }
  );

  app.put(
    '/api/academic/departments/:id',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      if (!assertDepartmentScope(request, reply, id)) return;
      const parsed = departmentSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Geçersiz bölüm bilgisi.' });
      }
      const d = parsed.data;
      const db = getDb();
      const res = db
        .prepare(
          'UPDATE departments SET name = ?, code = ?, color_hex = ?, head_instructor_id = ?, sort_order = ? WHERE id = ? AND deleted_at IS NULL'
        )
        .run(d.name, d.code, d.color_hex, d.head_instructor_id ?? null, d.sort_order, id);
      if (res.changes === 0) return reply.code(404).send({ error: 'Bölüm bulunamadı.' });

      const updated = db
        .prepare('SELECT * FROM departments WHERE id = ? AND deleted_at IS NULL')
        .get(id) as DepartmentDTO;

      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'UPDATE',
        entityType: 'departments',
        entityId: id,
        summary: `Bölüm güncellendi: ${updated.name}`,
      });
      return { department: updated };
    }
  );

  app.delete(
    '/api/academic/departments/:id',
    { preHandler: [requireAuth, requireRole(['admin'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const db = getDb();
      const existing = db.prepare('SELECT name FROM departments WHERE id = ? AND deleted_at IS NULL').get(id) as
        | { name: string }
        | undefined;
      if (!existing) return reply.code(404).send({ error: 'Bölüm bulunamadı.' });

      db.prepare("UPDATE departments SET deleted_at = datetime('now') WHERE id = ?").run(id);
      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'SOFT_DELETE',
        entityType: 'departments',
        entityId: id,
        summary: `Bölüm çöp kutusuna taşındı: ${existing.name}`,
      });
      return { ok: true };
    }
  );

  // ========================
  // PROGRAMS
  // ========================
  app.get('/api/academic/programs', { preHandler: [requireAuth] }, async () => {
    const db = getDb();
    const programs = db
      .prepare(
        'SELECT * FROM programs WHERE deleted_at IS NULL ORDER BY department_id ASC, name ASC, grade_level ASC'
      )
      .all() as ProgramDTO[];
    return { programs };
  });

  app.post(
    '/api/academic/programs',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const parsed = programSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Geçersiz program bilgisi.' });
      }
      const p = parsed.data;
      if (!assertDepartmentScope(request, reply, p.department_id)) return;

      const db = getDb();
      const res = db
        .prepare(
          'INSERT INTO programs (department_id, name, code, grade_level, education_type, student_count) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .run(p.department_id, p.name, p.code, p.grade_level, p.education_type, p.student_count);

      const created = db.prepare('SELECT * FROM programs WHERE id = ?').get(res.lastInsertRowid) as ProgramDTO;
      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'CREATE',
        entityType: 'programs',
        entityId: created.id,
        summary: `Program eklendi: ${created.name} (${created.code})`,
      });
      return reply.code(201).send({ program: created });
    }
  );

  app.put(
    '/api/academic/programs/:id',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const parsed = programSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Geçersiz program bilgisi.' });
      }
      const p = parsed.data;
      const db = getDb();
      const existing = db
        .prepare('SELECT department_id FROM programs WHERE id = ? AND deleted_at IS NULL')
        .get(id) as { department_id: number } | undefined;
      if (!existing) return reply.code(404).send({ error: 'Program bulunamadı.' });
      if (!assertDepartmentScope(request, reply, existing.department_id)) return;
      if (!assertDepartmentScope(request, reply, p.department_id)) return;

      db.prepare(
        `UPDATE programs SET department_id = ?, name = ?, code = ?, grade_level = ?, education_type = ?, student_count = ?
         WHERE id = ? AND deleted_at IS NULL`
      ).run(p.department_id, p.name, p.code, p.grade_level, p.education_type, p.student_count, id);

      const updated = db.prepare('SELECT * FROM programs WHERE id = ? AND deleted_at IS NULL').get(id) as ProgramDTO;
      return { program: updated };
    }
  );

  app.delete(
    '/api/academic/programs/:id',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const db = getDb();
      const existing = db
        .prepare('SELECT name, department_id FROM programs WHERE id = ? AND deleted_at IS NULL')
        .get(id) as { name: string; department_id: number } | undefined;
      if (!existing) return reply.code(404).send({ error: 'Program bulunamadı.' });
      if (!assertDepartmentScope(request, reply, existing.department_id)) return;

      db.prepare("UPDATE programs SET deleted_at = datetime('now') WHERE id = ?").run(id);
      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'SOFT_DELETE',
        entityType: 'programs',
        entityId: id,
        summary: `Program çöp kutusuna taşındı: ${existing.name}`,
      });
      return { ok: true };
    }
  );

  // ========================
  // INSTRUCTORS + UNAVAILABILITY
  // ========================
  function mapInstructor(r: Record<string, unknown>): InstructorDTO {
    return {
      id: Number(r.id),
      title: String(r.title),
      full_name: String(r.full_name),
      department_id: r.department_id != null ? Number(r.department_id) : null,
      email: r.email ? String(r.email) : null,
      phone: r.phone ? String(r.phone) : null,
      can_invigilate: Boolean(r.can_invigilate),
      exempt_reason: r.exempt_reason ? String(r.exempt_reason) : null,
      max_daily_tasks: Number(r.max_daily_tasks),
      availability_token: String(r.availability_token),
      availability_locked: Boolean(r.availability_locked),
      notes: r.notes ? String(r.notes) : null,
    };
  }

  app.get('/api/academic/instructors', { preHandler: [requireAuth] }, async (request) => {
    const db = getDb();
    const user = request.currentUser!;
    const canSeePrivate = user.role === 'admin' || user.role === 'department_head';
    const rows = db
      .prepare('SELECT * FROM instructors WHERE deleted_at IS NULL ORDER BY full_name ASC')
      .all() as Record<string, unknown>[];
    return {
      instructors: rows.map((r) => {
        const dto = mapInstructor(r);
        if (canSeePrivate) return dto;
        const isSelf =
          (dto.email && dto.email.toLocaleLowerCase('tr-TR') === user.email_or_username.toLocaleLowerCase('tr-TR')) ||
          dto.full_name.toLocaleLowerCase('tr-TR') === user.full_name.toLocaleLowerCase('tr-TR');
        if (isSelf) return dto;
        return {
          ...dto,
          availability_token: '',
          phone: null,
          notes: null,
        };
      }),
    };
  });

  app.post(
    '/api/academic/instructors',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const parsed = instructorSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Geçersiz öğretim elemanı bilgisi.' });
      }
      const d = parsed.data;
      if (!assertDepartmentScope(request, reply, d.department_id)) return;

      const db = getDb();
      const res = db
        .prepare(
          `INSERT INTO instructors (title, full_name, department_id, email, phone, can_invigilate, exempt_reason, max_daily_tasks, availability_token, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          d.title,
          d.full_name,
          d.department_id ?? null,
          d.email || null,
          d.phone || null,
          d.can_invigilate ? 1 : 0,
          d.exempt_reason || null,
          d.max_daily_tasks,
          randomToken(),
          d.notes || null
        );
      const created = db
        .prepare('SELECT * FROM instructors WHERE id = ?')
        .get(res.lastInsertRowid) as Record<string, unknown>;

      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'CREATE',
        entityType: 'instructors',
        entityId: Number(created.id),
        summary: `Öğretim elemanı eklendi: ${d.title} ${d.full_name}`,
      });
      return reply.code(201).send({ instructor: mapInstructor(created) });
    }
  );

  app.put(
    '/api/academic/instructors/:id',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const parsed = instructorSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Geçersiz öğretim elemanı bilgisi.' });
      }
      const d = parsed.data;
      const db = getDb();
      const existing = db
        .prepare('SELECT department_id FROM instructors WHERE id = ? AND deleted_at IS NULL')
        .get(id) as { department_id: number | null } | undefined;
      if (!existing) return reply.code(404).send({ error: 'Öğretim elemanı bulunamadı.' });
      if (!assertDepartmentScope(request, reply, existing.department_id)) return;
      if (!assertDepartmentScope(request, reply, d.department_id)) return;

      db.prepare(
        `UPDATE instructors
         SET title = ?, full_name = ?, department_id = ?, email = ?, phone = ?, can_invigilate = ?, exempt_reason = ?, max_daily_tasks = ?, notes = ?
         WHERE id = ? AND deleted_at IS NULL`
      ).run(
        d.title,
        d.full_name,
        d.department_id ?? null,
        d.email || null,
        d.phone || null,
        d.can_invigilate ? 1 : 0,
        d.exempt_reason || null,
        d.max_daily_tasks,
        d.notes || null,
        id
      );

      const updated = db
        .prepare('SELECT * FROM instructors WHERE id = ? AND deleted_at IS NULL')
        .get(id) as Record<string, unknown>;
      return { instructor: mapInstructor(updated) };
    }
  );

  app.delete(
    '/api/academic/instructors/:id',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const db = getDb();
      const existing = db
        .prepare('SELECT full_name, department_id FROM instructors WHERE id = ? AND deleted_at IS NULL')
        .get(id) as { full_name: string; department_id: number | null } | undefined;
      if (!existing) return reply.code(404).send({ error: 'Öğretim elemanı bulunamadı.' });
      if (!assertDepartmentScope(request, reply, existing.department_id)) return;

      db.prepare("UPDATE instructors SET deleted_at = datetime('now') WHERE id = ?").run(id);
      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'SOFT_DELETE',
        entityType: 'instructors',
        entityId: id,
        summary: `Öğretim elemanı çöp kutusuna taşındı: ${existing.full_name}`,
      });
      return { ok: true };
    }
  );

  app.get('/api/academic/instructors/:id/ics', { preHandler: [requireAuth] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    const db = getDb();
    const inst = db
      .prepare('SELECT id, title, full_name FROM instructors WHERE id = ? AND deleted_at IS NULL')
      .get(id) as { id: number; title: string; full_name: string } | undefined;
    if (!inst) return reply.code(404).send({ error: 'Öğretim elemanı bulunamadı.' });

    const activeTerm = db
      .prepare('SELECT id FROM exam_terms WHERE deleted_at IS NULL ORDER BY is_active DESC, id DESC LIMIT 1')
      .get() as { id: number } | undefined;

    const draft = activeTerm
      ? (db
          .prepare(
            "SELECT id FROM schedule_drafts WHERE term_id = ? AND deleted_at IS NULL ORDER BY CASE WHEN status='published' THEN 0 ELSE 1 END, id DESC LIMIT 1"
          )
          .get(activeTerm.id) as { id: number } | undefined)
      : undefined;

    const events: Array<{ date: string; time: string; dur: number; summary: string; location: string }> = [];
    if (draft) {
      const rows = db
        .prepare(
          `SELECT DISTINCT e.exam_date, e.start_time, e.duration_min, c.code, c.name,
                  GROUP_CONCAT(DISTINCT r.code) as room_codes
           FROM exams e
           JOIN courses c ON c.id = e.course_id
           LEFT JOIN exam_invigilators ei ON ei.exam_id = e.id
           LEFT JOIN exam_room_allocations era ON era.exam_id = e.id
           LEFT JOIN rooms r ON r.id = era.room_id
           WHERE e.draft_id = ? AND ei.instructor_id = ?
           GROUP BY e.id`
        )
        .all(draft.id, id) as Array<{
        exam_date: string;
        start_time: string;
        duration_min: number;
        code: string;
        name: string;
        room_codes: string | null;
      }>;
      for (const r of rows) {
        events.push({
          date: r.exam_date,
          time: r.start_time,
          dur: r.duration_min,
          summary: `Sınav Gözetmenliği: ${r.code} ${r.name}`,
          location: r.room_codes || 'Biga MYO',
        });
      }
    }

    const pad = (n: number) => String(n).padStart(2, '0');
    const escIcs = (s: string) =>
      s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Biga MYO//Sinav Planlama Paneli//TR',
      'CALSCALE:GREGORIAN',
      'X-WR-TIMEZONE:Europe/Istanbul',
    ];
    events.forEach((ev, idx) => {
      const [y, m, d] = ev.date.split('-').map(Number);
      const [hh, mm] = ev.time.split(':').map(Number);
      const startDt = new Date(Date.UTC(y, m - 1, d, hh, mm));
      const endDt = new Date(startDt.getTime() + ev.dur * 60_000);
      const fmtDt = (dt: Date) =>
        `${dt.getUTCFullYear()}${pad(dt.getUTCMonth() + 1)}${pad(dt.getUTCDate())}T${pad(dt.getUTCHours())}${pad(dt.getUTCMinutes())}00`;
      lines.push(
        'BEGIN:VEVENT',
        `UID:bmyo-inst-${id}-${idx}@biga-sinav.duckdns.org`,
        `DTSTART;TZID=Europe/Istanbul:${fmtDt(startDt)}`,
        `DTEND;TZID=Europe/Istanbul:${fmtDt(endDt)}`,
        `SUMMARY:${escIcs(ev.summary)}`,
        `LOCATION:${escIcs(ev.location)}`,
        'END:VEVENT'
      );
    });
    lines.push('END:VCALENDAR');

    reply.header('Content-Type', 'text/calendar; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="biga-myo-gorevler-${id}.ics"`);
    return lines.join('\r\n');
  });

  app.get('/api/academic/instructors/:id/unavailability', { preHandler: [requireAuth] }, async (request) => {
    const id = Number((request.params as { id: string }).id);
    const termId = (request.query as { termId?: string }).termId;
    const db = getDb();
    const slots = termId
      ? (db
          .prepare('SELECT * FROM instructor_unavailability WHERE instructor_id = ? AND (term_id = ? OR term_id IS NULL)')
          .all(id, Number(termId)) as InstructorUnavailabilityDTO[])
      : (db
          .prepare('SELECT * FROM instructor_unavailability WHERE instructor_id = ?')
          .all(id) as InstructorUnavailabilityDTO[]);
    return { slots };
  });

  app.put(
    '/api/academic/instructors/:id/unavailability',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head', 'instructor'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const parsed = updateUnavailabilitySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Geçersiz müsaitlik verisi.' });
      }
      const db = getDb();
      const targetInst = db
        .prepare('SELECT id, department_id, email, full_name, availability_locked FROM instructors WHERE id = ? AND deleted_at IS NULL')
        .get(id) as
        | { id: number; department_id: number | null; email: string | null; full_name: string; availability_locked: number }
        | undefined;
      if (!targetInst) return reply.code(404).send({ error: 'Öğretim elemanı bulunamadı.' });

      const user = request.currentUser!;
      if (user.role === 'department_head') {
        if (!assertDepartmentScope(request, reply, targetInst.department_id)) return;
      } else if (user.role === 'instructor') {
        const isSelf =
          (targetInst.email &&
            targetInst.email.toLocaleLowerCase('tr-TR') === user.email_or_username.toLocaleLowerCase('tr-TR')) ||
          targetInst.full_name.toLocaleLowerCase('tr-TR') === user.full_name.toLocaleLowerCase('tr-TR');
        if (!isSelf) {
          return reply.code(403).send({ error: 'Yalnızca kendi müsaitlik bilgilerinizi düzenleyebilirsiniz.' });
        }
        if (targetInst.availability_locked) {
          return reply.code(403).send({ error: 'Müsaitlik girişi yönetici tarafından kilitlenmiştir.' });
        }
      }

      const termId = parsed.data.term_id ?? null;

      const tx = db.transaction(() => {
        if (termId) {
          db.prepare('DELETE FROM instructor_unavailability WHERE instructor_id = ? AND term_id = ?').run(id, termId);
        } else {
          db.prepare('DELETE FROM instructor_unavailability WHERE instructor_id = ? AND term_id IS NULL').run(id);
        }
        const stmt = db.prepare(
          'INSERT INTO instructor_unavailability (instructor_id, term_id, day_of_week, exam_date, session_label, reason) VALUES (?, ?, ?, ?, ?, ?)'
        );
        for (const s of parsed.data.slots) {
          stmt.run(id, termId, s.day_of_week ?? null, s.exam_date ?? null, s.session_label, s.reason ?? null);
        }
      });
      tx();

      const slots = db
        .prepare('SELECT * FROM instructor_unavailability WHERE instructor_id = ?')
        .all(id) as InstructorUnavailabilityDTO[];
      return { slots };
    }
  );

  app.post(
    '/api/academic/instructors/:id/token/regenerate',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const db = getDb();
      const existing = db
        .prepare('SELECT department_id FROM instructors WHERE id = ? AND deleted_at IS NULL')
        .get(id) as { department_id: number | null } | undefined;
      if (!existing) return reply.code(404).send({ error: 'Öğretim elemanı bulunamadı.' });
      if (!assertDepartmentScope(request, reply, existing.department_id)) return;

      const newToken = randomToken();
      db.prepare('UPDATE instructors SET availability_token = ? WHERE id = ?').run(newToken, id);
      const updated = db.prepare('SELECT * FROM instructors WHERE id = ?').get(id) as Record<string, unknown>;
      return { instructor: mapInstructor(updated) };
    }
  );

  app.patch(
    '/api/academic/instructors/:id/lock',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const locked = Boolean((request.body as { locked?: boolean })?.locked);
      const db = getDb();
      const existing = db
        .prepare('SELECT department_id FROM instructors WHERE id = ? AND deleted_at IS NULL')
        .get(id) as { department_id: number | null } | undefined;
      if (!existing) return reply.code(404).send({ error: 'Öğretim elemanı bulunamadı.' });
      if (!assertDepartmentScope(request, reply, existing.department_id)) return;

      db.prepare('UPDATE instructors SET availability_locked = ? WHERE id = ?').run(locked ? 1 : 0, id);
      const updated = db.prepare('SELECT * FROM instructors WHERE id = ?').get(id) as Record<string, unknown>;
      return { instructor: mapInstructor(updated) };
    }
  );

  // ========================
  // COMMON COURSE GROUPS
  // ========================
  app.get('/api/academic/common-groups', { preHandler: [requireAuth] }, async () => {
    const db = getDb();
    const groups = db
      .prepare('SELECT * FROM common_course_groups WHERE deleted_at IS NULL ORDER BY code ASC')
      .all() as CommonCourseGroupDTO[];
    return { groups };
  });

  app.post(
    '/api/academic/common-groups',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const parsed = commonGroupSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Geçersiz ortak grup bilgisi.' });
      }
      const g = parsed.data;
      const db = getDb();
      const res = db
        .prepare('INSERT INTO common_course_groups (name, code, color_hex) VALUES (?, ?, ?)')
        .run(g.name, g.code, g.color_hex);
      const created = db
        .prepare('SELECT * FROM common_course_groups WHERE id = ?')
        .get(res.lastInsertRowid) as CommonCourseGroupDTO;
      return reply.code(201).send({ group: created });
    }
  );

  app.delete(
    '/api/academic/common-groups/:id',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const db = getDb();
      const existing = db
        .prepare('SELECT name FROM common_course_groups WHERE id = ? AND deleted_at IS NULL')
        .get(id) as { name: string } | undefined;
      if (!existing) return reply.code(404).send({ error: 'Ortak ders grubu bulunamadı.' });
      db.prepare("UPDATE common_course_groups SET deleted_at = datetime('now') WHERE id = ?").run(id);
      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'SOFT_DELETE',
        entityType: 'common_course_groups',
        entityId: id,
        summary: `Ortak ders grubu çöp kutusuna taşındı: ${existing.name}`,
      });
      return { ok: true };
    }
  );

  // ========================
  // COURSES
  // ========================
  function mapCourse(r: Record<string, unknown>): CourseDTO {
    return {
      id: Number(r.id),
      code: String(r.code),
      name: String(r.name),
      program_id: Number(r.program_id),
      instructor_ids: parseJsonArray<number>(r.instructor_ids_json as string),
      student_count: Number(r.student_count),
      exam_duration_min: Number(r.exam_duration_min),
      exam_type: r.exam_type as CourseDTO['exam_type'],
      common_group_id: r.common_group_id != null ? Number(r.common_group_id) : null,
      rule_tags: parseJsonArray<string>(r.rule_tags_json as string),
      required_room_tags: parseJsonArray<string>(r.required_room_tags_json as string),
      notes: r.notes ? String(r.notes) : null,
      semester_label: r.semester_label ? String(r.semester_label) : null,
    };
  }

  app.get('/api/academic/courses', { preHandler: [requireAuth] }, async () => {
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM courses WHERE deleted_at IS NULL ORDER BY code ASC, name ASC')
      .all() as Record<string, unknown>[];
    return { courses: rows.map(mapCourse) };
  });

  app.post(
    '/api/academic/courses',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const parsed = courseSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Geçersiz ders bilgisi.' });
      }
      const c = parsed.data;
      const db = getDb();
      const prog = db.prepare('SELECT department_id FROM programs WHERE id = ?').get(c.program_id) as
        | { department_id: number }
        | undefined;
      if (!prog) return reply.code(400).send({ error: 'Seçilen program bulunamadı.' });
      if (!assertDepartmentScope(request, reply, prog.department_id)) return;

      const res = db
        .prepare(
          `INSERT INTO courses (code, name, program_id, instructor_ids_json, student_count, exam_duration_min, exam_type, common_group_id, rule_tags_json, required_room_tags_json, notes, semester_label)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          c.code,
          c.name,
          c.program_id,
          JSON.stringify(c.instructor_ids),
          c.student_count,
          c.exam_duration_min,
          c.exam_type,
          c.common_group_id ?? null,
          JSON.stringify(c.rule_tags),
          JSON.stringify(c.required_room_tags),
          c.notes || null,
          c.semester_label || null
        );
      const created = db
        .prepare('SELECT * FROM courses WHERE id = ?')
        .get(res.lastInsertRowid) as Record<string, unknown>;

      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'CREATE',
        entityType: 'courses',
        entityId: Number(created.id),
        summary: `Ders eklendi: ${c.code} ${c.name}`,
      });
      return reply.code(201).send({ course: mapCourse(created) });
    }
  );

  app.put(
    '/api/academic/courses/:id',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const parsed = courseSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Geçersiz ders bilgisi.' });
      }
      const c = parsed.data;
      const db = getDb();
      const existingCourse = db
        .prepare(
          `SELECT c.id, p.department_id
           FROM courses c JOIN programs p ON p.id = c.program_id
           WHERE c.id = ? AND c.deleted_at IS NULL`
        )
        .get(id) as { id: number; department_id: number } | undefined;
      if (!existingCourse) return reply.code(404).send({ error: 'Ders bulunamadı.' });
      if (!assertDepartmentScope(request, reply, existingCourse.department_id)) return;

      const prog = db.prepare('SELECT department_id FROM programs WHERE id = ? AND deleted_at IS NULL').get(c.program_id) as
        | { department_id: number }
        | undefined;
      if (!prog) return reply.code(400).send({ error: 'Seçilen program bulunamadı.' });
      if (!assertDepartmentScope(request, reply, prog.department_id)) return;

      db.prepare(
        `UPDATE courses
         SET code = ?, name = ?, program_id = ?, instructor_ids_json = ?, student_count = ?, exam_duration_min = ?, exam_type = ?, common_group_id = ?, rule_tags_json = ?, required_room_tags_json = ?, notes = ?, semester_label = ?
         WHERE id = ? AND deleted_at IS NULL`
      ).run(
        c.code,
        c.name,
        c.program_id,
        JSON.stringify(c.instructor_ids),
        c.student_count,
        c.exam_duration_min,
        c.exam_type,
        c.common_group_id ?? null,
        JSON.stringify(c.rule_tags),
        JSON.stringify(c.required_room_tags),
        c.notes || null,
        c.semester_label || null,
        id
      );

      const updated = db.prepare('SELECT * FROM courses WHERE id = ? AND deleted_at IS NULL').get(id) as Record<
        string,
        unknown
      >;
      return { course: mapCourse(updated) };
    }
  );

  app.delete(
    '/api/academic/courses/:id',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const db = getDb();
      const existing = db
        .prepare(
          `SELECT c.code, c.name, p.department_id
           FROM courses c JOIN programs p ON p.id = c.program_id
           WHERE c.id = ? AND c.deleted_at IS NULL`
        )
        .get(id) as { code: string; name: string; department_id: number } | undefined;
      if (!existing) return reply.code(404).send({ error: 'Ders bulunamadı.' });
      if (!assertDepartmentScope(request, reply, existing.department_id)) return;

      db.prepare("UPDATE courses SET deleted_at = datetime('now') WHERE id = ?").run(id);
      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'SOFT_DELETE',
        entityType: 'courses',
        entityId: id,
        summary: `Ders çöp kutusuna taşındı: ${existing.code} ${existing.name}`,
      });
      return { ok: true };
    }
  );

  // ========================
  // ROOMS
  // ========================
  function mapRoom(r: Record<string, unknown>): RoomDTO {
    return {
      id: Number(r.id),
      building: String(r.building),
      code: String(r.code),
      name: String(r.name),
      room_type: r.room_type as RoomDTO['room_type'],
      normal_capacity: Number(r.normal_capacity),
      exam_capacity: Number(r.exam_capacity),
      features: parseJsonArray<string>(r.features_json as string),
      status: r.status as RoomDTO['status'],
      rows_count: Number(r.rows_count),
      cols_count: Number(r.cols_count),
      notes: r.notes ? String(r.notes) : null,
    };
  }

  app.get('/api/academic/rooms', { preHandler: [requireAuth] }, async () => {
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM rooms WHERE deleted_at IS NULL ORDER BY building ASC, code ASC')
      .all() as Record<string, unknown>[];
    return { rooms: rows.map(mapRoom) };
  });

  app.post(
    '/api/academic/rooms',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const parsed = roomSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Geçersiz salon bilgisi.' });
      }
      const r = parsed.data;
      const db = getDb();
      const res = db
        .prepare(
          `INSERT INTO rooms (building, code, name, room_type, normal_capacity, exam_capacity, features_json, status, rows_count, cols_count, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          r.building,
          r.code,
          r.name,
          r.room_type,
          r.normal_capacity,
          r.exam_capacity,
          JSON.stringify(r.features),
          r.status,
          r.rows_count,
          r.cols_count,
          r.notes || null
        );
      const created = db
        .prepare('SELECT * FROM rooms WHERE id = ?')
        .get(res.lastInsertRowid) as Record<string, unknown>;

      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'CREATE',
        entityType: 'rooms',
        entityId: Number(created.id),
        summary: `Derslik eklendi: ${r.code} (${r.exam_capacity} sınav kapasitesi)`,
      });
      return reply.code(201).send({ room: mapRoom(created) });
    }
  );

  app.put(
    '/api/academic/rooms/:id',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const parsed = roomSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Geçersiz salon bilgisi.' });
      }
      const r = parsed.data;
      const db = getDb();
      const res = db
        .prepare(
          `UPDATE rooms
           SET building = ?, code = ?, name = ?, room_type = ?, normal_capacity = ?, exam_capacity = ?, features_json = ?, status = ?, rows_count = ?, cols_count = ?, notes = ?
           WHERE id = ? AND deleted_at IS NULL`
        )
        .run(
          r.building,
          r.code,
          r.name,
          r.room_type,
          r.normal_capacity,
          r.exam_capacity,
          JSON.stringify(r.features),
          r.status,
          r.rows_count,
          r.cols_count,
          r.notes || null,
          id
        );
      if (res.changes === 0) return reply.code(404).send({ error: 'Derslik bulunamadı.' });

      const updated = db
        .prepare('SELECT * FROM rooms WHERE id = ? AND deleted_at IS NULL')
        .get(id) as Record<string, unknown>;
      return { room: mapRoom(updated) };
    }
  );

  app.delete(
    '/api/academic/rooms/:id',
    { preHandler: [requireAuth, requireRole(['admin'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const db = getDb();
      const existing = db.prepare('SELECT code, name FROM rooms WHERE id = ? AND deleted_at IS NULL').get(id) as
        | { code: string; name: string }
        | undefined;
      if (!existing) return reply.code(404).send({ error: 'Derslik bulunamadı.' });

      db.prepare("UPDATE rooms SET deleted_at = datetime('now') WHERE id = ?").run(id);
      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'SOFT_DELETE',
        entityType: 'rooms',
        entityId: id,
        summary: `Derslik çöp kutusuna taşındı: ${existing.code} ${existing.name}`,
      });
      return { ok: true };
    }
  );

  // ========================
  // BULK EXCEL / CSV IMPORT
  // ========================
  app.post(
    '/api/academic/import',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const parsed = bulkImportSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Geçersiz toplu aktarım verisi.' });
      }

      const { entity, rows } = parsed.data;
      const db = getDb();
      let imported = 0;
      const errors: Array<{ row: number; message: string }> = [];

      const departments = db
        .prepare('SELECT id, code, name FROM departments WHERE deleted_at IS NULL')
        .all() as Array<{ id: number; code: string; name: string }>;
      const programs = db
        .prepare('SELECT id, code, name FROM programs WHERE deleted_at IS NULL')
        .all() as Array<{ id: number; code: string; name: string }>;
      const instructors = db
        .prepare('SELECT id, full_name FROM instructors WHERE deleted_at IS NULL')
        .all() as Array<{ id: number; full_name: string }>;

      const normTr = (v: unknown) => String(v ?? '').trim().toLocaleLowerCase('tr-TR');

      const findDeptId = (val: unknown): number | null => {
        if (val == null || String(val).trim() === '') return null;
        const s = normTr(val);
        const found = departments.find(
          (d) => normTr(d.code) === s || normTr(d.name) === s || String(d.id) === s
        );
        return found ? found.id : null;
      };

      const findProgId = (val: unknown): number | null => {
        if (val == null || String(val).trim() === '') return null;
        const s = normTr(val);
        const found = programs.find(
          (p) => normTr(p.code) === s || normTr(p.name) === s || String(p.id) === s
        );
        return found ? found.id : null;
      };

      const findInstructorIds = (val: unknown): number[] => {
        if (!val) return [];
        const parts = String(val)
          .split(/[,;/]/)
          .map((x) => normTr(x))
          .filter(Boolean);
        const ids: number[] = [];
        for (const p of parts) {
          const exact = instructors.find((i) => normTr(i.full_name) === p);
          const found = exact || instructors.find((i) => normTr(i.full_name).includes(p));
          if (found && !ids.includes(found.id)) ids.push(found.id);
        }
        return ids;
      };

      const numOr = (val: unknown, fallback: number): number => {
        if (val === '' || val == null) return fallback;
        const n = Number(val);
        return Number.isFinite(n) ? n : fallback;
      };

      const currentUser = request.currentUser!;
      const tx = db.transaction(() => {
        rows.forEach((raw, idx) => {
          const rowNum = idx + 1;
          try {
            if (entity === 'departments') {
              if (currentUser.role !== 'admin') throw new Error('Yalnızca yöneticiler bölüm aktarabilir.');
              const name = String(raw.name || '').trim();
              const code = String(raw.code || '').trim();
              if (!name || !code) throw new Error('Bölüm adı ve kodu zorunludur.');
              const color = /^#[0-9A-Fa-f]{6}$/.test(String(raw.color_hex || ''))
                ? String(raw.color_hex)
                : '#2563EB';
              db.prepare('INSERT INTO departments (name, code, color_hex, sort_order) VALUES (?, ?, ?, ?)').run(
                name,
                code,
                color,
                numOr(raw.sort_order, 0)
              );
              imported++;
            } else if (entity === 'programs') {
              const name = String(raw.name || '').trim();
              const code = String(raw.code || '').trim();
              const deptId = findDeptId(raw.department_code ?? raw.department_id);
              if (!name || !code || !deptId) {
                throw new Error('Program adı, kodu ve geçerli bir bölüm kodu/adı zorunludur.');
              }
              if (currentUser.role === 'department_head' && currentUser.department_id !== deptId) {
                throw new Error('Yalnızca kendi bölümünüze program aktarabilirsiniz.');
              }
              const grade = Math.min(4, Math.max(1, numOr(raw.grade_level, 1)));
              const rawEdu = normTr(raw.education_type || 'no');
              const edu =
                rawEdu === 'io' || rawEdu === 'iö' || rawEdu === 'i.ö' || rawEdu.includes('ikinci') ? 'IO' : 'NO';
              db.prepare(
                'INSERT INTO programs (department_id, name, code, grade_level, education_type, student_count) VALUES (?, ?, ?, ?, ?, ?)'
              ).run(deptId, name, code, grade, edu, Math.max(0, numOr(raw.student_count, 30)));
              imported++;
            } else if (entity === 'instructors') {
              const fullName = String(raw.full_name || '').trim();
              if (!fullName) throw new Error('Ad Soyad zorunludur.');
              const title = String(raw.title || 'Öğr. Gör.').trim();
              const deptId = findDeptId(raw.department_code ?? raw.department_id);
              if (currentUser.role === 'department_head' && currentUser.department_id !== deptId) {
                throw new Error('Yalnızca kendi bölümünüze öğretim elemanı aktarabilirsiniz.');
              }
              const canInvig =
                raw.can_invigilate === false ||
                normTr(raw.can_invigilate) === 'hayır' ||
                normTr(raw.can_invigilate) === 'hayir' ||
                String(raw.can_invigilate ?? '') === '0'
                  ? 0
                  : 1;
              db.prepare(
                `INSERT INTO instructors (title, full_name, department_id, email, phone, can_invigilate, exempt_reason, max_daily_tasks, availability_token)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
              ).run(
                title,
                fullName,
                deptId,
                raw.email ? String(raw.email).trim() : null,
                raw.phone ? String(raw.phone).trim() : null,
                canInvig,
                raw.exempt_reason ? String(raw.exempt_reason).trim() : null,
                Math.min(8, Math.max(0, numOr(raw.max_daily_tasks, 2))),
                randomToken()
              );
              imported++;
            } else if (entity === 'courses') {
              const code = String(raw.code || '').trim();
              const name = String(raw.name || '').trim();
              const progId = findProgId(raw.program_code ?? raw.program_id);
              if (!code || !name || !progId) {
                throw new Error('Ders kodu, adı ve geçerli bir program kodu/adı zorunludur.');
              }
              if (currentUser.role === 'department_head') {
                const pRow = db.prepare('SELECT department_id FROM programs WHERE id = ?').get(progId) as
                  | { department_id: number }
                  | undefined;
                if (!pRow || pRow.department_id !== currentUser.department_id) {
                  throw new Error('Yalnızca kendi bölümünüzün programlarına ders aktarabilirsiniz.');
                }
              }
              const instIds = findInstructorIds(raw.instructor_names ?? raw.instructor_name);
              const duration = Math.min(300, Math.max(15, numOr(raw.exam_duration_min, 60)));
              const rawType = normTr(raw.exam_type || 'written');
              const typeMap: Record<string, string> = {
                written: 'written',
                yazılı: 'written',
                yazili: 'written',
                practical: 'practical',
                uygulamalı: 'practical',
                uygulamali: 'practical',
                project: 'project',
                proje: 'project',
                oral: 'oral',
                sözlü: 'oral',
                sozlu: 'oral',
                jury: 'jury',
                jüri: 'jury',
                juri: 'jury',
              };
              const examType = typeMap[rawType] || 'written';
              db.prepare(
                `INSERT INTO courses (code, name, program_id, instructor_ids_json, student_count, exam_duration_min, exam_type)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`
              ).run(code, name, progId, JSON.stringify(instIds), Math.max(1, numOr(raw.student_count, 30)), duration, examType);
              imported++;
            } else if (entity === 'rooms') {
              const code = String(raw.code || '').trim();
              const name = String(raw.name || code).trim();
              if (!code) throw new Error('Salon kodu zorunludur.');
              const building = String(raw.building || 'Ana Bina').trim();
              const rawType = normTr(raw.room_type || 'classroom');
              const roomTypeMap: Record<string, string> = {
                classroom: 'classroom',
                derslik: 'classroom',
                amphitheater: 'amphitheater',
                amfi: 'amphitheater',
                computer_lab: 'computer_lab',
                'bilgisayar labı': 'computer_lab',
                'bilgisayar laboratuvarı': 'computer_lab',
                drawing_lab: 'drawing_lab',
                'çizim salonu': 'drawing_lab',
                workshop: 'workshop',
                atölye: 'workshop',
              };
              const roomType = roomTypeMap[rawType] || 'classroom';
              const normalCap = Math.max(1, numOr(raw.normal_capacity, 40));
              const examCap = Math.min(
                normalCap,
                Math.max(1, numOr(raw.exam_capacity, Math.max(10, Math.floor(normalCap * 0.6))))
              );
              const features = raw.features
                ? String(raw.features)
                    .split(/[,;]/)
                    .map((x) => x.trim())
                    .filter(Boolean)
                : [];
              db.prepare(
                `INSERT INTO rooms (building, code, name, room_type, normal_capacity, exam_capacity, features_json, status, rows_count, cols_count)
                 VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
              ).run(
                building,
                code,
                name,
                roomType,
                normalCap,
                examCap,
                JSON.stringify(features),
                Number(raw.rows_count) || 6,
                Number(raw.cols_count) || 4
              );
              imported++;
            }
          } catch (err) {
            errors.push({
              row: rowNum,
              message: err instanceof Error ? err.message : 'Satır aktarılamadı.',
            });
          }
        });
      });

      tx();

      if (imported > 0) {
        writeAuditLog(db, {
          userId: request.currentUser!.id,
          userName: request.currentUser!.full_name,
          action: 'BULK_IMPORT',
          entityType: entity,
          summary: `Excel/CSV aktarımı: ${imported} adet ${entity} kaydı eklendi (${errors.length} hata).`,
        });
      }

      return { imported, failed: errors.length, errors };
    }
  );
}
