import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import {
  allocateRoomsForCourse,
  autoAssignInvigilators,
  autoDistributeExams,
  computeInstructorLoads,
  examInvigilatorsSchema,
  examRoomsSchema,
  moveExamSchema,
  suggestSlotsForCourse,
  swapInvigilatorSchema,
  timeToMinutes,
  intervalsOverlap,
  validateSchedule,
  type CommonCourseGroupDTO,
  type CourseDTO,
  type DepartmentDTO,
  type ExamTermDTO,
  type InstructorDTO,
  type InstructorUnavailabilityDTO,
  type ProgramDTO,
  type RoomDTO,
  type ScheduledExamInput,
  type SchedulerContext,
} from '@sinav-panel/shared';
import { getDb } from '../db/connection.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';

interface DraftRow {
  id: number;
  term_id: number;
  name: string;
  version_label: string;
  status: 'draft' | 'published';
  published_at: string | null;
  public_code: string;
  created_by: number | null;
  created_at: string;
}

interface HydratedExam extends ScheduledExamInput {
  is_modified: boolean;
  previous_snapshot: { exam_date: string; start_time: string; rooms?: number[] } | null;
  note: string | null;
  updated_at: string;
}

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadSchedulerContext(draftId: number): {
  draft: DraftRow;
  ctx: SchedulerContext;
  departments: DepartmentDTO[];
  commonGroups: CommonCourseGroupDTO[];
  hydratedExams: HydratedExam[];
} | null {
  const db = getDb();
  const draft = db
    .prepare('SELECT * FROM schedule_drafts WHERE id = ? AND deleted_at IS NULL')
    .get(draftId) as DraftRow | undefined;
  if (!draft) return null;

  const termRow = db
    .prepare('SELECT * FROM exam_terms WHERE id = ? AND deleted_at IS NULL')
    .get(draft.term_id) as Record<string, unknown> | undefined;
  if (!termRow) return null;

  const term: ExamTermDTO = {
    id: Number(termRow.id),
    academic_year: String(termRow.academic_year),
    semester: termRow.semester as ExamTermDTO['semester'],
    exam_kind: termRow.exam_kind as ExamTermDTO['exam_kind'],
    start_date: String(termRow.start_date),
    end_date: String(termRow.end_date),
    excluded_dates: parseJson<string[]>(termRow.excluded_dates_json as string, []),
    session_times: parseJson<string[]>(termRow.session_times_json as string, ['09:00', '10:30', '13:30', '15:00']),
    break_minutes: Number(termRow.break_minutes),
    is_active: Boolean(termRow.is_active),
    parent_term_id: termRow.parent_term_id != null ? Number(termRow.parent_term_id) : null,
  };

  const settingsRow = db
    .prepare('SELECT max_exams_per_day_soft, min_rest_minutes FROM institution_settings WHERE id = 1')
    .get() as { max_exams_per_day_soft: number; min_rest_minutes: number } | undefined;

  const departments = db
    .prepare('SELECT * FROM departments WHERE deleted_at IS NULL ORDER BY sort_order ASC, name ASC')
    .all() as DepartmentDTO[];

  const programs = db
    .prepare('SELECT * FROM programs WHERE deleted_at IS NULL ORDER BY department_id ASC, name ASC')
    .all() as ProgramDTO[];

  const commonGroups = db
    .prepare('SELECT * FROM common_course_groups WHERE deleted_at IS NULL ORDER BY code ASC')
    .all() as CommonCourseGroupDTO[];

  const courses = (
    db.prepare('SELECT * FROM courses WHERE deleted_at IS NULL ORDER BY code ASC').all() as Record<string, unknown>[]
  ).map((r) => ({
    id: Number(r.id),
    code: String(r.code),
    name: String(r.name),
    program_id: Number(r.program_id),
    instructor_ids: parseJson<number[]>(r.instructor_ids_json as string, []),
    student_count: Number(r.student_count),
    exam_duration_min: Number(r.exam_duration_min),
    exam_type: r.exam_type as CourseDTO['exam_type'],
    common_group_id: r.common_group_id != null ? Number(r.common_group_id) : null,
    rule_tags: parseJson<string[]>(r.rule_tags_json as string, []),
    required_room_tags: parseJson<string[]>(r.required_room_tags_json as string, []),
    notes: r.notes ? String(r.notes) : null,
    semester_label: r.semester_label ? String(r.semester_label) : null,
  }));

  const rooms = (
    db.prepare('SELECT * FROM rooms WHERE deleted_at IS NULL ORDER BY building ASC, code ASC').all() as Record<
      string,
      unknown
    >[]
  ).map((r) => ({
    id: Number(r.id),
    building: String(r.building),
    code: String(r.code),
    name: String(r.name),
    room_type: r.room_type as RoomDTO['room_type'],
    normal_capacity: Number(r.normal_capacity),
    exam_capacity: Number(r.exam_capacity),
    features: parseJson<string[]>(r.features_json as string, []),
    status: r.status as RoomDTO['status'],
    rows_count: Number(r.rows_count),
    cols_count: Number(r.cols_count),
    notes: r.notes ? String(r.notes) : null,
  }));

  const instructors = (
    db.prepare('SELECT * FROM instructors WHERE deleted_at IS NULL ORDER BY full_name ASC').all() as Record<
      string,
      unknown
    >[]
  ).map((r) => ({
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
  }));

  const unavailability = db
    .prepare('SELECT * FROM instructor_unavailability WHERE term_id IS NULL OR term_id = ?')
    .all(term.id) as InstructorUnavailabilityDTO[];

  const examRows = db
    .prepare('SELECT * FROM exams WHERE draft_id = ? ORDER BY exam_date ASC, start_time ASC, id ASC')
    .all(draftId) as Array<Record<string, unknown>>;

  const allocRows = db
    .prepare(
      `SELECT era.* FROM exam_room_allocations era
       JOIN exams e ON e.id = era.exam_id
       WHERE e.draft_id = ?
       ORDER BY era.sort_order ASC, era.id ASC`
    )
    .all(draftId) as Array<{ exam_id: number; room_id: number; allocated_count: number; sort_order: number }>;

  const invigRows = db
    .prepare(
      `SELECT ei.* FROM exam_invigilators ei
       JOIN exams e ON e.id = ei.exam_id
       WHERE e.draft_id = ?
       ORDER BY ei.id ASC`
    )
    .all(draftId) as Array<{
    exam_id: number;
    room_id: number | null;
    instructor_id: number;
    role: 'primary' | 'assistant' | 'jury';
  }>;

  const allocByExam = new Map<number, Array<{ room_id: number; allocated_count: number; sort_order: number }>>();
  for (const a of allocRows) {
    const arr = allocByExam.get(a.exam_id) || [];
    arr.push({ room_id: a.room_id, allocated_count: a.allocated_count, sort_order: a.sort_order });
    allocByExam.set(a.exam_id, arr);
  }

  const invigByExam = new Map<
    number,
    Array<{ room_id: number | null; instructor_id: number; role: 'primary' | 'assistant' | 'jury' }>
  >();
  for (const inv of invigRows) {
    const arr = invigByExam.get(inv.exam_id) || [];
    arr.push({ room_id: inv.room_id, instructor_id: inv.instructor_id, role: inv.role });
    invigByExam.set(inv.exam_id, arr);
  }

  const hydratedExams: HydratedExam[] = examRows.map((e) => {
    const id = Number(e.id);
    return {
      id,
      course_id: Number(e.course_id),
      common_group_id: e.common_group_id != null ? Number(e.common_group_id) : null,
      exam_date: String(e.exam_date),
      start_time: String(e.start_time),
      duration_min: Number(e.duration_min),
      is_pinned: Boolean(e.is_pinned),
      is_modified: Boolean(e.is_modified),
      previous_snapshot: parseJson(e.previous_snapshot_json as string | null, null),
      note: e.note ? String(e.note) : null,
      updated_at: String(e.updated_at),
      rooms: allocByExam.get(id) || [],
      invigilators: invigByExam.get(id) || [],
    };
  });

  const ctx: SchedulerContext = {
    term,
    programs,
    courses,
    rooms,
    instructors,
    unavailability,
    exams: hydratedExams,
    config: {
      maxExamsPerDaySoft: settingsRow?.max_exams_per_day_soft ?? 2,
      minRestMinutes: settingsRow?.min_rest_minutes ?? term.break_minutes ?? 15,
    },
  };

  return { draft, ctx, departments, commonGroups, hydratedExams };
}

export async function schedulerRoutes(app: FastifyInstance): Promise<void> {
  // List drafts for a term
  app.get('/api/scheduler/drafts', { preHandler: [requireAuth] }, async (request) => {
    const termIdParam = (request.query as { termId?: string }).termId;
    const db = getDb();
    let termId = termIdParam ? Number(termIdParam) : null;
    if (!termId) {
      const activeTerm = db
        .prepare('SELECT id FROM exam_terms WHERE deleted_at IS NULL ORDER BY is_active DESC, id DESC LIMIT 1')
        .get() as { id: number } | undefined;
      termId = activeTerm?.id ?? null;
    }
    if (!termId) return { drafts: [] };

    const drafts = db
      .prepare('SELECT * FROM schedule_drafts WHERE term_id = ? AND deleted_at IS NULL ORDER BY id DESC')
      .all(termId) as DraftRow[];
    return { drafts };
  });

  // Create (or clone) a draft
  app.post(
    '/api/scheduler/drafts',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const body = (request.body || {}) as {
        term_id: number;
        name: string;
        version_label?: string;
        clone_from_draft_id?: number | null;
      };
      if (!body.term_id || !body.name?.trim()) {
        return reply.code(400).send({ error: 'Dönem ve taslak adı zorunludur.' });
      }
      const db = getDb();
      const pubCode = `BMYO-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      let newDraftId = 0;
      db.transaction(() => {
        const res = db
          .prepare(
            `INSERT INTO schedule_drafts (term_id, name, version_label, status, public_code, created_by)
             VALUES (?, ?, ?, 'draft', ?, ?)`
          )
          .run(body.term_id, body.name.trim(), body.version_label?.trim() || 'v1.1', pubCode, request.currentUser!.id);
        newDraftId = Number(res.lastInsertRowid);

        if (body.clone_from_draft_id) {
          const srcExams = db
            .prepare('SELECT * FROM exams WHERE draft_id = ?')
            .all(body.clone_from_draft_id) as Array<Record<string, unknown>>;
          const insExam = db.prepare(
            `INSERT INTO exams (draft_id, course_id, common_group_id, exam_date, start_time, duration_min, is_pinned, note)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          );
          const insRoom = db.prepare(
            'INSERT INTO exam_room_allocations (exam_id, room_id, allocated_count, sort_order) VALUES (?, ?, ?, ?)'
          );
          const insInv = db.prepare(
            'INSERT INTO exam_invigilators (exam_id, room_id, instructor_id, role) VALUES (?, ?, ?, ?)'
          );

          for (const ex of srcExams) {
            const newExId = Number(
              insExam.run(
                newDraftId,
                ex.course_id,
                ex.common_group_id,
                ex.exam_date,
                ex.start_time,
                ex.duration_min,
                ex.is_pinned,
                ex.note
              ).lastInsertRowid
            );
            const rAllocs = db
              .prepare('SELECT * FROM exam_room_allocations WHERE exam_id = ?')
              .all(ex.id) as Array<{ room_id: number; allocated_count: number; sort_order: number }>;
            for (const ra of rAllocs) insRoom.run(newExId, ra.room_id, ra.allocated_count, ra.sort_order);

            const invs = db
              .prepare('SELECT * FROM exam_invigilators WHERE exam_id = ?')
              .all(ex.id) as Array<{ room_id: number | null; instructor_id: number; role: string }>;
            for (const iv of invs) insInv.run(newExId, iv.room_id, iv.instructor_id, iv.role);
          }
        }
      })();

      const created = db.prepare('SELECT * FROM schedule_drafts WHERE id = ?').get(newDraftId) as DraftRow;
      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'CREATE_DRAFT',
        entityType: 'schedule_drafts',
        entityId: newDraftId,
        summary: `Yeni sınav taslağı oluşturuldu: ${created.name} (${created.version_label})`,
      });
      return reply.code(201).send({ draft: created });
    }
  );

  // Soft-delete draft
  app.delete(
    '/api/scheduler/drafts/:id',
    { preHandler: [requireAuth, requireRole(['admin'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const db = getDb();
      const existing = db
        .prepare('SELECT name FROM schedule_drafts WHERE id = ? AND deleted_at IS NULL')
        .get(id) as { name: string } | undefined;
      if (!existing) return reply.code(404).send({ error: 'Taslak bulunamadı.' });
      db.prepare("UPDATE schedule_drafts SET deleted_at = datetime('now') WHERE id = ?").run(id);
      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'SOFT_DELETE',
        entityType: 'schedule_drafts',
        entityId: id,
        summary: `Sınav taslağı silindi: ${existing.name}`,
      });
      return { ok: true };
    }
  );

  // Publish draft (activates revision tracking on subsequent moves)
  app.post(
    '/api/scheduler/drafts/:id/publish',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const db = getDb();
      const draft = db
        .prepare('SELECT * FROM schedule_drafts WHERE id = ? AND deleted_at IS NULL')
        .get(id) as DraftRow | undefined;
      if (!draft) return reply.code(404).send({ error: 'Taslak bulunamadı.' });

      db.transaction(() => {
        db.prepare("UPDATE schedule_drafts SET status = 'draft' WHERE term_id = ? AND id != ?").run(draft.term_id, id);
        db.prepare("UPDATE schedule_drafts SET status = 'published', published_at = datetime('now') WHERE id = ?").run(
          id
        );
        db.prepare('UPDATE exams SET is_modified = 0, previous_snapshot_json = NULL WHERE draft_id = ?').run(id);
      })();

      const updated = db.prepare('SELECT * FROM schedule_drafts WHERE id = ?').get(id) as DraftRow;
      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'PUBLISH_DRAFT',
        entityType: 'schedule_drafts',
        entityId: id,
        summary: `Sınav taslağı yayınlandı: ${updated.name} (QR Kodu: ${updated.public_code})`,
      });
      return { draft: updated };
    }
  );

  // Compare two drafts
  app.get('/api/scheduler/drafts/:id/diff/:otherId', { preHandler: [requireAuth] }, async (request, reply) => {
    const idA = Number((request.params as { id: string; otherId: string }).id);
    const idB = Number((request.params as { id: string; otherId: string }).otherId);
    const loadedA = loadSchedulerContext(idA);
    const loadedB = loadSchedulerContext(idB);
    if (!loadedA || !loadedB) return reply.code(404).send({ error: 'Karşılaştırılacak taslak bulunamadı.' });

    const courseMap = new Map(loadedA.ctx.courses.map((c) => [c.id, c]));
    const roomMap = new Map(loadedA.ctx.rooms.map((r) => [r.id, r.code]));

    const mapA = new Map(loadedA.hydratedExams.map((e) => [e.course_id, e]));
    const mapB = new Map(loadedB.hydratedExams.map((e) => [e.course_id, e]));
    const allCourseIds = new Set([...mapA.keys(), ...mapB.keys()]);

    const diffs: Array<{
      course_id: number;
      course_code: string;
      course_name: string;
      change: 'added' | 'removed' | 'moved';
      from: string | null;
      to: string | null;
    }> = [];

    const fmt = (ex: HydratedExam) => {
      const rCodes = ex.rooms.map((r) => roomMap.get(r.room_id) || `#${r.room_id}`).join('+');
      return `${ex.exam_date} ${ex.start_time}${rCodes ? ` (${rCodes})` : ''}`;
    };

    for (const cid of allCourseIds) {
      const a = mapA.get(cid);
      const b = mapB.get(cid);
      const c = courseMap.get(cid);
      const code = c?.code || `#${cid}`;
      const name = c?.name || 'Ders';

      if (!a && b) {
        diffs.push({ course_id: cid, course_code: code, course_name: name, change: 'added', from: null, to: fmt(b) });
      } else if (a && !b) {
        diffs.push({ course_id: cid, course_code: code, course_name: name, change: 'removed', from: fmt(a), to: null });
      } else if (a && b) {
        const fa = fmt(a);
        const fb = fmt(b);
        if (fa !== fb) {
          diffs.push({ course_id: cid, course_code: code, course_name: name, change: 'moved', from: fa, to: fb });
        }
      }
    }

    return {
      draftA: { id: loadedA.draft.id, name: loadedA.draft.name, version_label: loadedA.draft.version_label },
      draftB: { id: loadedB.draft.id, name: loadedB.draft.name, version_label: loadedB.draft.version_label },
      diffs,
    };
  });

  // Hydrate full grid for Sınav Stüdyosu
  app.get('/api/scheduler/drafts/:id/grid', { preHandler: [requireAuth] }, async (request, reply) => {
    const draftId = Number((request.params as { id: string }).id);
    const loaded = loadSchedulerContext(draftId);
    if (!loaded) return reply.code(404).send({ error: 'Taslak bulunamadı.' });

    const report = validateSchedule(loaded.ctx);
    return {
      draft: loaded.draft,
      term: loaded.ctx.term,
      departments: loaded.departments,
      programs: loaded.ctx.programs,
      commonGroups: loaded.commonGroups,
      courses: loaded.ctx.courses,
      rooms: loaded.ctx.rooms,
      instructors: loaded.ctx.instructors,
      unavailability: loaded.ctx.unavailability,
      exams: loaded.hydratedExams,
      report,
    };
  });

  // Move / Place / Unschedule an exam (syncs common_group_id siblings automatically!)
  app.post(
    '/api/scheduler/exams/move',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const parsed = moveExamSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Geçersiz taşıma isteği.' });
      }
      const body = parsed.data;

      const loaded = loadSchedulerContext(body.draft_id);
      if (!loaded) return reply.code(404).send({ error: 'Taslak bulunamadı.' });

      const targetCourse = loaded.ctx.courses.find((c) => c.id === body.course_id);
      if (!targetCourse) return reply.code(404).send({ error: 'Ders bulunamadı.' });

      // All courses to move together (if in a common group, move all siblings!)
      const coursesToMove =
        targetCourse.common_group_id !== null
          ? loaded.ctx.courses.filter((c) => c.common_group_id === targetCourse.common_group_id)
          : [targetCourse];

      const db = getDb();
      const isPublished = loaded.draft.status === 'published';

      db.transaction(() => {
        // Case 1: Unschedule (return to pool)
        if (!body.exam_date || !body.start_time) {
          for (const c of coursesToMove) {
            db.prepare('DELETE FROM exams WHERE draft_id = ? AND course_id = ?').run(body.draft_id, c.id);
          }
          return;
        }

        const movingCourseIds = new Set(coursesToMove.map((c) => c.id));
        const startMin = timeToMinutes(body.start_time);
        const claimedThisTx = new Set<number>();

        for (const c of coursesToMove) {
          const occupied = new Set<number>(claimedThisTx);
          for (const ex of loaded.hydratedExams) {
            if (movingCourseIds.has(ex.course_id)) continue;
            if (ex.exam_date !== body.exam_date) continue;
            if (intervalsOverlap(startMin, c.exam_duration_min, timeToMinutes(ex.start_time), ex.duration_min)) {
              for (const r of ex.rooms) occupied.add(r.room_id);
            }
          }

          const existing = loaded.hydratedExams.find((e) => e.course_id === c.id);
          const alloc = allocateRoomsForCourse(c.student_count, c.required_room_tags, loaded.ctx.rooms, occupied);

          if (existing) {
            const changedSlot = existing.exam_date !== body.exam_date || existing.start_time !== body.start_time;
            const prevSnap =
              isPublished && changedSlot && !existing.previous_snapshot
                ? JSON.stringify({
                    exam_date: existing.exam_date,
                    start_time: existing.start_time,
                    rooms: existing.rooms.map((r) => r.room_id),
                  })
                : existing.previous_snapshot
                  ? JSON.stringify(existing.previous_snapshot)
                  : null;

            db.prepare(
              `UPDATE exams
               SET exam_date = ?, start_time = ?, is_modified = ?, previous_snapshot_json = ?, updated_at = datetime('now')
               WHERE id = ?`
            ).run(
              body.exam_date,
              body.start_time,
              isPublished && changedSlot ? 1 : existing.is_modified ? 1 : 0,
              prevSnap,
              existing.id
            );

            const existingConflicts = existing.rooms.some((r) => occupied.has(r.room_id));
            if (existing.rooms.length === 0 || existingConflicts) {
              db.prepare('DELETE FROM exam_room_allocations WHERE exam_id = ?').run(existing.id);
              const insRoom = db.prepare(
                'INSERT INTO exam_room_allocations (exam_id, room_id, allocated_count, sort_order) VALUES (?, ?, ?, ?)'
              );
              alloc.allocations.forEach((a, idx) => {
                insRoom.run(existing.id, a.room_id, a.allocated_count, idx);
                claimedThisTx.add(a.room_id);
              });
            } else {
              for (const r of existing.rooms) claimedThisTx.add(r.room_id);
            }
          } else {
            const res = db
              .prepare(
                `INSERT INTO exams (draft_id, course_id, common_group_id, exam_date, start_time, duration_min, is_pinned, is_modified)
                 VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
              )
              .run(
                body.draft_id,
                c.id,
                c.common_group_id,
                body.exam_date,
                body.start_time,
                c.exam_duration_min,
                isPublished ? 1 : 0
              );
            const newExamId = Number(res.lastInsertRowid);
            const insRoom = db.prepare(
              'INSERT INTO exam_room_allocations (exam_id, room_id, allocated_count, sort_order) VALUES (?, ?, ?, ?)'
            );
            alloc.allocations.forEach((a, idx) => {
              insRoom.run(newExamId, a.room_id, a.allocated_count, idx);
              claimedThisTx.add(a.room_id);
            });
          }
        }
      })();

      const refreshed = loadSchedulerContext(body.draft_id)!;
      return {
        exams: refreshed.hydratedExams,
        report: validateSchedule(refreshed.ctx),
      };
    }
  );

  // Toggle pin
  app.post(
    '/api/scheduler/exams/:id/pin',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const isPinned = Boolean((request.body as { is_pinned?: boolean })?.is_pinned);
      const db = getDb();
      const ex = db.prepare('SELECT draft_id FROM exams WHERE id = ?').get(id) as { draft_id: number } | undefined;
      if (!ex) return reply.code(404).send({ error: 'Sınav bulunamadı.' });

      db.prepare('UPDATE exams SET is_pinned = ? WHERE id = ?').run(isPinned ? 1 : 0, id);
      const refreshed = loadSchedulerContext(ex.draft_id)!;
      return { exams: refreshed.hydratedExams, report: validateSchedule(refreshed.ctx) };
    }
  );

  // Update room allocations (multi-room splitting)
  app.post(
    '/api/scheduler/exams/:id/rooms',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const parsed = examRoomsSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Geçersiz salon dağılım verisi.' });
      }
      const rooms = parsed.data.rooms;
      const db = getDb();
      const ex = db.prepare('SELECT draft_id FROM exams WHERE id = ?').get(id) as { draft_id: number } | undefined;
      if (!ex) return reply.code(404).send({ error: 'Sınav bulunamadı.' });

      db.transaction(() => {
        db.prepare('DELETE FROM exam_room_allocations WHERE exam_id = ?').run(id);
        const stmt = db.prepare(
          'INSERT INTO exam_room_allocations (exam_id, room_id, allocated_count, sort_order) VALUES (?, ?, ?, ?)'
        );
        rooms.forEach((r, idx) => stmt.run(id, r.room_id, r.allocated_count, idx));
      })();

      const refreshed = loadSchedulerContext(ex.draft_id)!;
      return { exams: refreshed.hydratedExams, report: validateSchedule(refreshed.ctx) };
    }
  );

  // Update invigilators for an exam
  app.post(
    '/api/scheduler/exams/:id/invigilators',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const parsed = examInvigilatorsSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Geçersiz gözetmen verisi.' });
      }
      const invigilators = parsed.data.invigilators;
      const db = getDb();
      const ex = db.prepare('SELECT draft_id FROM exams WHERE id = ?').get(id) as { draft_id: number } | undefined;
      if (!ex) return reply.code(404).send({ error: 'Sınav bulunamadı.' });

      db.transaction(() => {
        db.prepare('DELETE FROM exam_invigilators WHERE exam_id = ?').run(id);
        const stmt = db.prepare(
          'INSERT INTO exam_invigilators (exam_id, room_id, instructor_id, role) VALUES (?, ?, ?, ?)'
        );
        for (const inv of invigilators) {
          stmt.run(id, inv.room_id ?? null, inv.instructor_id, inv.role || 'primary');
        }
      })();

      const refreshed = loadSchedulerContext(ex.draft_id)!;
      return { exams: refreshed.hydratedExams, report: validateSchedule(refreshed.ctx) };
    }
  );

  // Update revision / exam note
  app.post(
    '/api/scheduler/exams/:id/note',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const note = (request.body as { note?: string | null })?.note ?? null;
      const db = getDb();
      const ex = db.prepare('SELECT draft_id FROM exams WHERE id = ?').get(id) as { draft_id: number } | undefined;
      if (!ex) return reply.code(404).send({ error: 'Sınav bulunamadı.' });

      db.prepare("UPDATE exams SET note = ?, updated_at = datetime('now') WHERE id = ?").run(note, id);
      const refreshed = loadSchedulerContext(ex.draft_id)!;
      return { exams: refreshed.hydratedExams, report: validateSchedule(refreshed.ctx) };
    }
  );

  // Empty slot suggestions for an exam (or course)
  app.get('/api/scheduler/exams/:id/suggestions', { preHandler: [requireAuth] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    const db = getDb();
    const ex = db.prepare('SELECT draft_id, course_id FROM exams WHERE id = ?').get(id) as
      | { draft_id: number; course_id: number }
      | undefined;
    if (!ex) return reply.code(404).send({ error: 'Sınav bulunamadı.' });

    const loaded = loadSchedulerContext(ex.draft_id);
    if (!loaded) return reply.code(404).send({ error: 'Taslak bulunamadı.' });

    const suggestions = suggestSlotsForCourse(loaded.ctx, ex.course_id, 8, id);
    return { suggestions };
  });

  // Auto-distribute all unpinned exams (optionally preserving existing invigilators by course_id)
  app.post(
    '/api/scheduler/drafts/:id/auto-distribute',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const draftId = Number((request.params as { id: string }).id);
      const preserveInvigilators = Boolean(
        (request.body as { preserve_invigilators?: boolean } | undefined)?.preserve_invigilators
      );
      const loaded = loadSchedulerContext(draftId);
      if (!loaded) return reply.code(404).send({ error: 'Taslak bulunamadı.' });

      // Save existing invigilator assignments by course_id before wiping unpinned exams
      const savedInvigByCourse = new Map<
        number,
        Array<{ instructor_id: number; role: 'primary' | 'assistant' | 'jury' }>
      >();
      if (preserveInvigilators) {
        for (const ex of loaded.hydratedExams) {
          if (!ex.is_pinned && ex.invigilators.length > 0) {
            savedInvigByCourse.set(
              ex.course_id,
              ex.invigilators.map((iv) => ({ instructor_id: iv.instructor_id, role: iv.role }))
            );
          }
        }
      }

      const result = autoDistributeExams(loaded.ctx);
      const db = getDb();

      db.transaction(() => {
        // Delete only unpinned exams; keep pinned exams untouched
        db.prepare('DELETE FROM exams WHERE draft_id = ? AND is_pinned = 0').run(draftId);

        const insExam = db.prepare(
          `INSERT INTO exams (draft_id, course_id, common_group_id, exam_date, start_time, duration_min, is_pinned)
           VALUES (?, ?, ?, ?, ?, ?, 0)`
        );
        const insRoom = db.prepare(
          'INSERT INTO exam_room_allocations (exam_id, room_id, allocated_count, sort_order) VALUES (?, ?, ?, ?)'
        );
        const insInv = db.prepare(
          'INSERT INTO exam_invigilators (exam_id, room_id, instructor_id, role) VALUES (?, ?, ?, ?)'
        );

        for (const ex of result.exams) {
          if (ex.is_pinned) continue;
          const newId = Number(
            insExam.run(
              draftId,
              ex.course_id,
              ex.common_group_id,
              ex.exam_date,
              ex.start_time,
              ex.duration_min
            ).lastInsertRowid
          );
          ex.rooms.forEach((r, idx) => insRoom.run(newId, r.room_id, r.allocated_count, idx));

          if (preserveInvigilators) {
            const prevInvs = savedInvigByCourse.get(ex.course_id);
            if (prevInvs && prevInvs.length > 0) {
              prevInvs.forEach((iv, idx) => {
                const roomId = ex.rooms[idx]?.room_id ?? ex.rooms[0]?.room_id ?? null;
                insInv.run(newId, roomId, iv.instructor_id, iv.role);
              });
            }
          }
        }
      })();

      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'AUTO_DISTRIBUTE',
        entityType: 'schedule_drafts',
        entityId: draftId,
        summary: `Otomatik dağıtım tamamlandı: ${result.placedCount} sınav yerleştirildi, ${result.unplaced.length} ders havuzda kaldı${preserveInvigilators ? ' (gözetmenler korundu)' : ''}.`,
      });

      const refreshed = loadSchedulerContext(draftId)!;
      return {
        placedCount: result.placedCount,
        unplaced: result.unplaced,
        exams: refreshed.hydratedExams,
        report: validateSchedule(refreshed.ctx),
      };
    }
  );

  // Auto-assign invigilators fairly
  app.post(
    '/api/scheduler/drafts/:id/auto-invigilators',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const draftId = Number((request.params as { id: string }).id);
      const loaded = loadSchedulerContext(draftId);
      if (!loaded) return reply.code(404).send({ error: 'Taslak bulunamadı.' });

      const result = autoAssignInvigilators(loaded.ctx);
      const db = getDb();

      db.transaction(() => {
        const delStmt = db.prepare('DELETE FROM exam_invigilators WHERE exam_id = ?');
        const insStmt = db.prepare(
          'INSERT INTO exam_invigilators (exam_id, room_id, instructor_id, role) VALUES (?, ?, ?, ?)'
        );
        for (const ex of result.exams) {
          if (ex.is_pinned) continue;
          delStmt.run(ex.id);
          for (const inv of ex.invigilators) {
            insStmt.run(ex.id, inv.room_id ?? null, inv.instructor_id, inv.role);
          }
        }
      })();

      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'AUTO_INVIGILATORS',
        entityType: 'schedule_drafts',
        entityId: draftId,
        summary: `Adil gözetmen dağıtımı tamamlandı: ${result.assignedCount} görev atandı.`,
      });

      const refreshed = loadSchedulerContext(draftId)!;
      return {
        assignedCount: result.assignedCount,
        unfilledSlots: result.unfilledSlots,
        loads: computeInstructorLoads(refreshed.ctx),
        exams: refreshed.hydratedExams,
        report: validateSchedule(refreshed.ctx),
      };
    }
  );

  // Validate draft
  app.post('/api/scheduler/drafts/:id/validate', { preHandler: [requireAuth] }, async (request, reply) => {
    const draftId = Number((request.params as { id: string }).id);
    const loaded = loadSchedulerContext(draftId);
    if (!loaded) return reply.code(404).send({ error: 'Taslak bulunamadı.' });
    return { report: validateSchedule(loaded.ctx) };
  });

  // Invigilator Load + Backup Swapper data
  app.get('/api/scheduler/invigilators/load', { preHandler: [requireAuth] }, async (request, reply) => {
    const { draftId: draftIdParam, termId: termIdParam } = request.query as { draftId?: string; termId?: string };
    const db = getDb();
    let draftId = draftIdParam ? Number(draftIdParam) : null;
    if (!draftId) {
      let termId = termIdParam ? Number(termIdParam) : null;
      if (!termId) {
        const activeTerm = db
          .prepare('SELECT id FROM exam_terms WHERE deleted_at IS NULL ORDER BY is_active DESC, id DESC LIMIT 1')
          .get() as { id: number } | undefined;
        termId = activeTerm?.id ?? null;
      }
      const latest = termId
        ? (db
            .prepare(
              "SELECT id FROM schedule_drafts WHERE term_id = ? AND deleted_at IS NULL ORDER BY CASE WHEN status='published' THEN 0 ELSE 1 END, id DESC LIMIT 1"
            )
            .get(termId) as { id: number } | undefined)
        : (db
            .prepare('SELECT id FROM schedule_drafts WHERE deleted_at IS NULL ORDER BY id DESC LIMIT 1')
            .get() as { id: number } | undefined);
      draftId = latest?.id ?? null;
    }
    if (!draftId) return reply.code(404).send({ error: 'Aktif taslak bulunamadı.' });

    const loaded = loadSchedulerContext(draftId);
    if (!loaded) return reply.code(404).send({ error: 'Taslak bulunamadı.' });

    const loads = computeInstructorLoads(loaded.ctx);
    return {
      draft: loaded.draft,
      instructors: loaded.ctx.instructors,
      courses: loaded.ctx.courses,
      rooms: loaded.ctx.rooms,
      unavailability: loaded.ctx.unavailability,
      exams: loaded.hydratedExams,
      loads,
    };
  });

  // Swap / Replace invigilator
  app.post(
    '/api/scheduler/invigilators/swap',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const parsed = swapInvigilatorSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Geçersiz gözetmen değişiklik verisi.' });
      }
      const body = parsed.data;
      const db = getDb();
      const ex = db.prepare('SELECT draft_id FROM exams WHERE id = ?').get(body.exam_id) as
        | { draft_id: number }
        | undefined;
      if (!ex) return reply.code(404).send({ error: 'Sınav bulunamadı.' });

      const res =
        body.room_id != null
          ? db
              .prepare(
                'UPDATE exam_invigilators SET instructor_id = ? WHERE exam_id = ? AND room_id = ? AND instructor_id = ?'
              )
              .run(body.new_instructor_id, body.exam_id, body.room_id, body.old_instructor_id)
          : db
              .prepare(
                'UPDATE exam_invigilators SET instructor_id = ? WHERE exam_id = ? AND room_id IS NULL AND instructor_id = ?'
              )
              .run(body.new_instructor_id, body.exam_id, body.old_instructor_id);

      if (res.changes === 0) {
        return reply.code(404).send({ error: 'Değiştirilecek gözetmen görevi bulunamadı.' });
      }

      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'SWAP_INVIGILATOR',
        entityType: 'exams',
        entityId: body.exam_id,
        summary: `Sınav #${body.exam_id} gözetmeni #${body.old_instructor_id} → #${body.new_instructor_id} olarak değiştirildi.`,
      });

      const loaded = loadSchedulerContext(ex.draft_id)!;
      return {
        loads: computeInstructorLoads(loaded.ctx),
        exams: loaded.hydratedExams,
        report: validateSchedule(loaded.ctx),
      };
    }
  );

  // Personal Instructor Dashboard ("Benim Görevlerim")
  app.get('/api/scheduler/my-duties', { preHandler: [requireAuth] }, async (request) => {
    const termIdParam = (request.query as { termId?: string }).termId;
    const user = request.currentUser!;
    const db = getDb();

    // Find linked instructor by email or full_name
    const allInsts = db
      .prepare('SELECT * FROM instructors WHERE deleted_at IS NULL')
      .all() as Array<Record<string, unknown>>;

    const norm = (s: unknown) => String(s ?? '').trim().toLocaleLowerCase('tr-TR');
    const matched = allInsts.find(
      (i) =>
        (i.email && norm(i.email) === norm(user.email_or_username)) ||
        norm(i.full_name) === norm(user.full_name)
    );

    let termId = termIdParam ? Number(termIdParam) : null;
    if (!termId) {
      const active = db
        .prepare('SELECT id FROM exam_terms WHERE deleted_at IS NULL ORDER BY is_active DESC, id DESC LIMIT 1')
        .get() as { id: number } | undefined;
      termId = active?.id ?? null;
    }

    if (!matched) {
      return { instructor: null, term: null, draft: null, duties: [], load: null, unavailability: [] };
    }

    const instId = Number(matched.id);
    const instructor = {
      id: instId,
      title: String(matched.title),
      full_name: String(matched.full_name),
      email: matched.email ? String(matched.email) : null,
      can_invigilate: Boolean(matched.can_invigilate),
      max_daily_tasks: Number(matched.max_daily_tasks),
      availability_locked: Boolean(matched.availability_locked),
    };

    const unavailability = db
      .prepare('SELECT * FROM instructor_unavailability WHERE instructor_id = ? AND term_id IS NULL')
      .all(instId);

    if (!termId) {
      return { instructor, term: null, draft: null, duties: [], load: null, unavailability };
    }

    const draftRow = db
      .prepare(
        "SELECT id FROM schedule_drafts WHERE term_id = ? AND deleted_at IS NULL ORDER BY CASE WHEN status='published' THEN 0 ELSE 1 END, id DESC LIMIT 1"
      )
      .get(termId) as { id: number } | undefined;

    if (!draftRow) {
      return { instructor, term: null, draft: null, duties: [], load: null, unavailability };
    }

    const loaded = loadSchedulerContext(draftRow.id);
    if (!loaded) {
      return { instructor, term: null, draft: null, duties: [], load: null, unavailability };
    }

    const courseMap = new Map(loaded.ctx.courses.map((c) => [c.id, c]));
    const programMap = new Map(loaded.ctx.programs.map((p) => [p.id, p]));
    const roomMap = new Map(loaded.ctx.rooms.map((r) => [r.id, r]));
    const loads = computeInstructorLoads(loaded.ctx);
    const myLoad = loads.find((l) => l.instructor_id === instId) || null;

    const duties = loaded.hydratedExams
      .filter((ex) => {
        const c = courseMap.get(ex.course_id);
        return (
          Boolean(c && c.instructor_ids.includes(instId)) ||
          ex.invigilators.some((iv) => iv.instructor_id === instId)
        );
      })
      .map((ex) => {
        const c = courseMap.get(ex.course_id);
        const p = c ? programMap.get(c.program_id) : undefined;
        const myInvs = ex.invigilators.filter((iv) => iv.instructor_id === instId);
        const isOwner = Boolean(c && c.instructor_ids.includes(instId));
        return {
          exam_id: ex.id,
          exam_date: ex.exam_date,
          start_time: ex.start_time,
          duration_min: ex.duration_min,
          is_modified: ex.is_modified,
          course_code: c?.code || '',
          course_name: c?.name || '',
          exam_type: c?.exam_type || 'written',
          program_label: p ? `${p.code} — ${p.name}` : '',
          is_course_owner: isOwner,
          is_invigilator: myInvs.length > 0,
          rooms: ex.rooms.map((r) => {
            const rm = roomMap.get(r.room_id);
            return rm ? `${rm.code} (${rm.name})` : `#${r.room_id}`;
          }),
        };
      });

    return {
      instructor,
      term: loaded.ctx.term,
      draft: loaded.draft,
      duties,
      load: myLoad,
      unavailability,
    };
  });
}
