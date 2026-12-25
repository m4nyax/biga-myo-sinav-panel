import type { FastifyInstance } from 'fastify';
import { EXAM_TYPE_LABELS, formatTrDate } from '@sinav-panel/shared';
import { getDb } from '../db/connection.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';
import { buildZipBuffer, type ZipEntryInput } from '../utils/zip.js';
import { loadSchedulerContext } from './scheduler.js';

interface StudentRow {
  id: number;
  student_no: string;
  full_name: string;
  surname: string;
  program_id: number | null;
}

function csvCell(val: unknown): string {
  const s = String(val ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function toUtf8BomCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(csvCell).join(';'), ...rows.map((r) => r.map(csvCell).join(';'))];
  return `\uFEFF${lines.join('\r\n')}`;
}

export async function documentsRoutes(app: FastifyInstance): Promise<void> {
  // Bulk import students & enroll them in a course
  app.post(
    '/api/documents/enrollments/import',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const body = (request.body || {}) as {
        course_id: number;
        students: Array<{ student_no: string; full_name: string; surname?: string }>;
      };
      if (!body.course_id || !Array.isArray(body.students) || body.students.length === 0) {
        return reply.code(400).send({ error: 'Ders ve en az bir öğrenci satırı gereklidir.' });
      }

      const db = getDb();
      const course = db
        .prepare('SELECT id, program_id FROM courses WHERE id = ? AND deleted_at IS NULL')
        .get(body.course_id) as { id: number; program_id: number } | undefined;
      if (!course) return reply.code(404).send({ error: 'Ders bulunamadı.' });

      let imported = 0;
      const tx = db.transaction(() => {
        const upsertStudent = db.prepare(`
          INSERT INTO students (student_no, full_name, surname, program_id)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(student_no) DO UPDATE SET
            full_name = excluded.full_name,
            surname = excluded.surname,
            deleted_at = NULL
        `);
        const getStudent = db.prepare('SELECT id FROM students WHERE student_no = ?');
        const enroll = db.prepare(
          'INSERT OR IGNORE INTO course_enrollments (course_id, student_id) VALUES (?, ?)'
        );

        for (const s of body.students) {
          const no = String(s.student_no || '').trim();
          const full = String(s.full_name || '').trim();
          if (!no || !full) continue;
          const parts = full.split(/\s+/);
          const surname = (s.surname && s.surname.trim()) || parts[parts.length - 1] || full;
          upsertStudent.run(no, full, surname, course.program_id);
          const row = getStudent.get(no) as { id: number };
          enroll.run(course.id, row.id);
          imported++;
        }
      });
      tx();

      return { imported };
    }
  );

  // Clear / reset enrolled students for a course
  app.delete(
    '/api/documents/enrollments/:courseId',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const courseId = Number((request.params as { courseId: string }).courseId);
      const db = getDb();
      const course = db
        .prepare('SELECT id, code, name FROM courses WHERE id = ? AND deleted_at IS NULL')
        .get(courseId) as { id: number; code: string; name: string } | undefined;
      if (!course) return reply.code(404).send({ error: 'Ders bulunamadı.' });

      const res = db.prepare('DELETE FROM course_enrollments WHERE course_id = ?').run(courseId);
      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'CLEAR_ENROLLMENTS',
        entityType: 'courses',
        entityId: courseId,
        summary: `${course.code} ${course.name} öğrenci listesi temizlendi (${res.changes} kayıt).`,
      });
      return { ok: true, removed: res.changes };
    }
  );

  // One-click Bulk Exam Package (.zip): schedule, invigilators, envelope labels, announcements & per-room door lists
  app.get('/api/documents/package/:draftId', { preHandler: [requireAuth] }, async (request, reply) => {
    const draftId = Number((request.params as { draftId: string }).draftId);
    const loaded = loadSchedulerContext(draftId);
    if (!loaded) return reply.code(404).send({ error: 'Taslak bulunamadı.' });

    const { draft, ctx, hydratedExams } = loaded;
    const db = getDb();
    const courseMap = new Map(ctx.courses.map((c) => [c.id, c]));
    const programMap = new Map(ctx.programs.map((p) => [p.id, p]));
    const roomMap = new Map(ctx.rooms.map((r) => [r.id, r]));
    const instMap = new Map(ctx.instructors.map((i) => [i.id, i]));

    const sortedExams = [...hydratedExams].sort((a, b) =>
      a.exam_date !== b.exam_date ? a.exam_date.localeCompare(b.exam_date) : a.start_time.localeCompare(b.start_time)
    );

    const entries: ZipEntryInput[] = [];

    // 1. Master schedule CSV
    const scheduleRows = sortedExams.map((ex) => {
      const c = courseMap.get(ex.course_id);
      const p = c ? programMap.get(c.program_id) : undefined;
      const roomsStr = ex.rooms
        .map((r) => `${roomMap.get(r.room_id)?.code || r.room_id} (${r.allocated_count})`)
        .join(', ');
      const invStr = ex.invigilators
        .map((iv) => {
          const i = instMap.get(iv.instructor_id);
          return i ? `${i.title} ${i.full_name}` : '';
        })
        .filter(Boolean)
        .join(', ');
      return [
        formatTrDate(ex.exam_date),
        ex.start_time,
        `${ex.duration_min} dk`,
        p ? `${p.code} - ${p.name}` : '',
        c?.code || '',
        c?.name || '',
        c ? EXAM_TYPE_LABELS[c.exam_type] : '',
        roomsStr || '—',
        invStr || '—',
      ];
    });
    entries.push({
      name: '00-Genel-Sinav-Programi.csv',
      content: toUtf8BomCsv(
        ['Tarih', 'Saat', 'Süre', 'Program', 'Ders Kodu', 'Ders Adı', 'Tür', 'Salonlar', 'Gözetmenler'],
        scheduleRows
      ),
    });

    // 2. Invigilator duties CSV
    const dutyRows: unknown[][] = [];
    for (const ex of sortedExams) {
      const c = courseMap.get(ex.course_id);
      for (const iv of ex.invigilators) {
        const inst = instMap.get(iv.instructor_id);
        const rm = iv.room_id ? roomMap.get(iv.room_id) : undefined;
        dutyRows.push([
          inst ? `${inst.title} ${inst.full_name}` : `#${iv.instructor_id}`,
          formatTrDate(ex.exam_date),
          ex.start_time,
          `${ex.duration_min} dk`,
          c ? `${c.code} ${c.name}` : '',
          rm ? `${rm.code} (${rm.name})` : '—',
          iv.role === 'primary' ? 'Asıl' : iv.role === 'assistant' ? 'Yardımcı' : 'Jüri',
        ]);
      }
    }
    entries.push({
      name: '01-Gozetmen-Gorevleri.csv',
      content: toUtf8BomCsv(['Öğretim Elemanı', 'Tarih', 'Saat', 'Süre', 'Ders', 'Salon', 'Görev'], dutyRows),
    });

    // 3. Envelope labels CSV
    const envelopeRows: unknown[][] = [];
    for (const ex of sortedExams) {
      const c = courseMap.get(ex.course_id);
      if (!c) continue;
      for (const a of ex.rooms) {
        const rm = roomMap.get(a.room_id);
        const invs = ex.invigilators
          .filter((iv) => iv.room_id === a.room_id || iv.room_id === null)
          .map((iv) => instMap.get(iv.instructor_id)?.full_name)
          .filter(Boolean)
          .join(', ');
        envelopeRows.push([
          formatTrDate(ex.exam_date),
          ex.start_time,
          `${ex.duration_min} dk`,
          c.code,
          c.name,
          rm ? `${rm.code} (${rm.name})` : `#${a.room_id}`,
          a.allocated_count,
          invs || 'Belirlenmedi',
        ]);
      }
    }
    entries.push({
      name: '02-Zarf-Etiketleri.csv',
      content: toUtf8BomCsv(
        ['Tarih', 'Saat', 'Süre', 'Ders Kodu', 'Ders Adı', 'Salon', 'Öğrenci Sayısı', 'Gözetmen'],
        envelopeRows
      ),
    });

    // 4. Per-room door lists CSV
    const studentStmt = db.prepare(`
      SELECT s.student_no, s.full_name, s.surname
      FROM students s
      JOIN course_enrollments ce ON ce.student_id = s.id
      WHERE ce.course_id = ? AND s.deleted_at IS NULL
    `);

    for (const ex of sortedExams) {
      const c = courseMap.get(ex.course_id);
      if (!c || ex.rooms.length === 0) continue;
      let students = studentStmt.all(c.id) as Array<{ student_no: string; full_name: string; surname: string }>;
      if (students.length === 0) {
        students = Array.from({ length: c.student_count }, (_, idx) => ({
          student_no: `250${String(c.id).padStart(2, '0')}${String(idx + 1).padStart(3, '0')}`,
          full_name: `Öğrenci ${idx + 1}`,
          surname: `Öğrenci ${String(idx + 1).padStart(3, '0')}`,
        }));
      }
      students.sort((a, b) => {
        const sc = a.surname.localeCompare(b.surname, 'tr');
        return sc !== 0 ? sc : a.full_name.localeCompare(b.full_name, 'tr');
      });

      let cursor = 0;
      ex.rooms.forEach((alloc, idx) => {
        const rm = roomMap.get(alloc.room_id);
        const take = idx === ex.rooms.length - 1 ? students.length - cursor : alloc.allocated_count;
        const slice = students.slice(cursor, cursor + Math.max(0, take));
        cursor += slice.length;
        const safeCode = c.code.replace(/[^A-Za-z0-9_-]/g, '_');
        const safeRoom = (rm?.code || `Salon_${alloc.room_id}`).replace(/[^A-Za-z0-9_-]/g, '_');
        entries.push({
          name: `kapi-listeleri/${safeCode}-${safeRoom}.csv`,
          content: toUtf8BomCsv(
            ['Sıra', 'Öğrenci No', 'Adı Soyadı', 'İmza'],
            slice.map((st, sIdx) => [sIdx + 1, st.student_no, st.full_name, ''])
          ),
        });
      });
    }

    // 5. Summary announcement text
    const termTitle = `${ctx.term.academic_year} ${ctx.term.semester} ${ctx.term.exam_kind}`;
    const txtLines = [
      `BİGA MESLEK YÜKSEKOKULU — ${termTitle.toUpperCase()} SINAV PAKETİ`,
      `Taslak: ${draft.name} (${draft.version_label})`,
      `Toplam Sınav: ${sortedExams.length}`,
      '',
      ...sortedExams.map((ex) => {
        const c = courseMap.get(ex.course_id);
        const rCodes = ex.rooms.map((r) => roomMap.get(r.room_id)?.code).filter(Boolean).join(', ');
        return `• ${formatTrDate(ex.exam_date)} ${ex.start_time} — ${c?.code} ${c?.name} [${rCodes || '—'}]`;
      }),
    ];
    entries.push({ name: '03-Duyuru-Metni.txt', content: txtLines.join('\r\n') });

    const zipBuf = buildZipBuffer(entries);
    const fileSlug = `Biga-MYO-${ctx.term.academic_year}-${ctx.term.exam_kind}-Sinav-Paketi.zip`.replace(/\s+/g, '-');
    reply.header('Content-Type', 'application/zip');
    reply.header('Content-Disposition', `attachment; filename="${fileSlug}"`);
    return reply.send(zipBuf);
  });

  // Split students across allocated rooms for an exam (Turkish surname or student_no sort)
  app.post('/api/documents/exams/:id/split-students', { preHandler: [requireAuth] }, async (request, reply) => {
    const examId = Number((request.params as { id: string }).id);
    const sortBy = ((request.body as { sortBy?: 'surname' | 'student_no' })?.sortBy) || 'surname';

    const db = getDb();
    const examRow = db
      .prepare('SELECT id, draft_id, course_id, exam_date, start_time, duration_min FROM exams WHERE id = ?')
      .get(examId) as
      | { id: number; draft_id: number; course_id: number; exam_date: string; start_time: string; duration_min: number }
      | undefined;
    if (!examRow) return reply.code(404).send({ error: 'Sınav bulunamadı.' });

    const course = db
      .prepare('SELECT id, code, name, student_count FROM courses WHERE id = ?')
      .get(examRow.course_id) as { id: number; code: string; name: string; student_count: number };

    const allocations = db
      .prepare(
        `SELECT era.room_id, era.allocated_count, r.code as room_code, r.name as room_name, r.exam_capacity, r.rows_count, r.cols_count
         FROM exam_room_allocations era
         JOIN rooms r ON r.id = era.room_id
         WHERE era.exam_id = ?
         ORDER BY era.sort_order ASC, era.id ASC`
      )
      .all(examId) as Array<{
      room_id: number;
      allocated_count: number;
      room_code: string;
      room_name: string;
      exam_capacity: number;
      rows_count: number;
      cols_count: number;
    }>;

    let students = db
      .prepare(
        `SELECT s.id, s.student_no, s.full_name, s.surname, s.program_id
         FROM students s
         JOIN course_enrollments ce ON ce.student_id = s.id
         WHERE ce.course_id = ? AND s.deleted_at IS NULL`
      )
      .all(course.id) as StudentRow[];

    const isPlaceholder = students.length === 0;
    if (isPlaceholder) {
      students = Array.from({ length: course.student_count }, (_, idx) => ({
        id: -(idx + 1),
        student_no: `250${String(course.id).padStart(2, '0')}${String(idx + 1).padStart(3, '0')}`,
        full_name: `Öğrenci ${idx + 1}`,
        surname: `Öğrenci ${String(idx + 1).padStart(3, '0')}`,
        program_id: null,
      }));
    }

    students.sort((a, b) => {
      if (sortBy === 'student_no') {
        return a.student_no.localeCompare(b.student_no, 'tr');
      }
      const sCmp = a.surname.localeCompare(b.surname, 'tr');
      return sCmp !== 0 ? sCmp : a.full_name.localeCompare(b.full_name, 'tr');
    });

    const roomLists: Array<{
      room_id: number;
      room_code: string;
      room_name: string;
      rows_count: number;
      cols_count: number;
      students: Array<{ seat_no: number; student_no: string; full_name: string; surname: string }>;
    }> = [];

    let cursor = 0;
    allocations.forEach((alloc, idx) => {
      const take = idx === allocations.length - 1 ? students.length - cursor : alloc.allocated_count;
      const slice = students.slice(cursor, cursor + Math.max(0, take));
      cursor += slice.length;
      roomLists.push({
        room_id: alloc.room_id,
        room_code: alloc.room_code,
        room_name: alloc.room_name,
        rows_count: alloc.rows_count,
        cols_count: alloc.cols_count,
        students: slice.map((st, sIdx) => ({
          seat_no: sIdx + 1,
          student_no: st.student_no,
          full_name: st.full_name,
          surname: st.surname,
        })),
      });
    });

    return {
      exam: examRow,
      course,
      isPlaceholder,
      totalStudents: students.length,
      sortBy,
      rooms: roomLists,
    };
  });

  // Auto-generate Turkish WhatsApp / OBS announcement text for full schedule or revisions
  app.get('/api/documents/announcements/:draftId', { preHandler: [requireAuth] }, async (request, reply) => {
    const draftId = Number((request.params as { draftId: string }).draftId);
    const loaded = loadSchedulerContext(draftId);
    if (!loaded) return reply.code(404).send({ error: 'Taslak bulunamadı.' });

    const { draft, ctx, hydratedExams } = loaded;
    const courseMap = new Map(ctx.courses.map((c) => [c.id, c]));
    const roomMap = new Map(ctx.rooms.map((r) => [r.id, r.code]));

    const modifiedExams = hydratedExams.filter((e) => e.is_modified);
    const termTitle = `${ctx.term.academic_year} ${ctx.term.semester} Yarıyılı ${ctx.term.exam_kind} Sınavları`;

    let revisionText = `📢 *BİGA MESLEK YÜKSEKOKULU — SINAV PROGRAMI GÜNCELLEME DUYURUSU*\n`;
    revisionText += `📅 ${termTitle} (${draft.version_label})\n\n`;
    if (modifiedExams.length === 0) {
      revisionText += `Mevcut taslakta henüz işaretli revizyon bulunmamaktadır. Tüm sınavlar ilan edilen programa göre yapılacaktır.\n`;
    } else {
      revisionText += `Aşağıdaki sınavların tarih/saat bilgilerinde güncelleme yapılmıştır:\n\n`;
      for (const ex of modifiedExams) {
        const c = courseMap.get(ex.course_id);
        const rCodes = ex.rooms.map((r) => roomMap.get(r.room_id) || `#${r.room_id}`).join(', ');
        const prevStr = ex.previous_snapshot
          ? `${formatTrDate(ex.previous_snapshot.exam_date)} ${ex.previous_snapshot.start_time}`
          : 'Yeni Eklendi';
        revisionText += `• *${c?.code} ${c?.name}*\n`;
        revisionText += `  Eski: ${prevStr} → *Yeni: ${formatTrDate(ex.exam_date)} ${ex.start_time}* (Salon: ${rCodes || 'Belirlenecek'})\n`;
        if (ex.note) revisionText += `  Not: ${ex.note}\n`;
      }
    }
    revisionText += `\nGüncel programa QR kodu veya öğrenci portalı üzerinden ulaşabilirsiniz.`;

    let fullText = `📢 *BİGA MESLEK YÜKSEKOKULU — ${termTitle.toUpperCase()}*\n`;
    fullText += `Toplam ${hydratedExams.length} sınav planlanmıştır:\n\n`;
    for (const ex of hydratedExams) {
      const c = courseMap.get(ex.course_id);
      const rCodes = ex.rooms.map((r) => roomMap.get(r.room_id) || `#${r.room_id}`).join(', ');
      fullText += `• ${formatTrDate(ex.exam_date)} ${ex.start_time} — ${c?.code} ${c?.name} [${rCodes || '—'}]\n`;
    }

    return {
      modifiedCount: modifiedExams.length,
      revisionText,
      fullText,
      publicCode: draft.public_code,
    };
  });

  // Paper & Grade Tracking (Evrak & Not Takibi)
  app.get('/api/documents/tracking/:termId', { preHandler: [requireAuth] }, async (request) => {
    const termId = Number((request.params as { termId: string }).termId);
    const db = getDb();
    const courses = db
      .prepare('SELECT id, code, name, program_id FROM courses WHERE deleted_at IS NULL ORDER BY code ASC')
      .all() as Array<{ id: number; code: string; name: string; program_id: number }>;

    const rows = db
      .prepare('SELECT * FROM exam_paper_tracking WHERE term_id = ?')
      .all(termId) as Array<{
      course_id: number;
      questions_ready: number;
      envelope_delivered: number;
      exam_held: number;
      graded: number;
      obs_entered: number;
      updated_at: string;
    }>;
    const map = new Map(rows.map((r) => [r.course_id, r]));

    const items = courses.map((c) => {
      const t = map.get(c.id);
      return {
        course_id: c.id,
        course_code: c.code,
        course_name: c.name,
        program_id: c.program_id,
        questions_ready: Boolean(t?.questions_ready),
        envelope_delivered: Boolean(t?.envelope_delivered),
        exam_held: Boolean(t?.exam_held),
        graded: Boolean(t?.graded),
        obs_entered: Boolean(t?.obs_entered),
        updated_at: t?.updated_at ?? null,
      };
    });

    return { items };
  });

  app.put(
    '/api/documents/tracking/:courseId',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head', 'instructor'])] },
    async (request, reply) => {
      const courseId = Number((request.params as { courseId: string }).courseId);
      const b = (request.body || {}) as {
        term_id: number;
        questions_ready?: boolean;
        envelope_delivered?: boolean;
        exam_held?: boolean;
        graded?: boolean;
        obs_entered?: boolean;
      };
      if (!b.term_id) return reply.code(400).send({ error: 'Dönem seçilmelidir.' });
      const db = getDb();
      const courseRow = db
        .prepare(
          `SELECT c.id, c.instructor_ids_json, p.department_id
           FROM courses c JOIN programs p ON p.id = c.program_id
           WHERE c.id = ? AND c.deleted_at IS NULL`
        )
        .get(courseId) as { id: number; instructor_ids_json: string; department_id: number } | undefined;
      if (!courseRow) return reply.code(404).send({ error: 'Ders bulunamadı.' });

      const user = request.currentUser!;
      if (user.role === 'department_head') {
        if (!user.department_id || user.department_id !== courseRow.department_id) {
          return reply.code(403).send({ error: 'Yalnızca kendi bölümünüzün evrak takibini güncelleyebilirsiniz.' });
        }
      } else if (user.role === 'instructor') {
        const instIds = JSON.parse(courseRow.instructor_ids_json || '[]') as number[];
        const selfInst = db
          .prepare(
            'SELECT id FROM instructors WHERE deleted_at IS NULL AND (LOWER(email) = ? OR LOWER(full_name) = ?)'
          )
          .get(user.email_or_username.toLocaleLowerCase('tr-TR'), user.full_name.toLocaleLowerCase('tr-TR')) as
          | { id: number }
          | undefined;
        if (!selfInst || !instIds.includes(selfInst.id)) {
          return reply.code(403).send({ error: 'Yalnızca sorumlu olduğunuz derslerin takibini güncelleyebilirsiniz.' });
        }
      }
      db.prepare(`
        INSERT INTO exam_paper_tracking (term_id, course_id, questions_ready, envelope_delivered, exam_held, graded, obs_entered, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(term_id, course_id) DO UPDATE SET
          questions_ready = excluded.questions_ready,
          envelope_delivered = excluded.envelope_delivered,
          exam_held = excluded.exam_held,
          graded = excluded.graded,
          obs_entered = excluded.obs_entered,
          updated_at = datetime('now')
      `).run(
        b.term_id,
        courseId,
        b.questions_ready ? 1 : 0,
        b.envelope_delivered ? 1 : 0,
        b.exam_held ? 1 : 0,
        b.graded ? 1 : 0,
        b.obs_entered ? 1 : 0
      );
      return { ok: true };
    }
  );

  // Archived PDF / Document Files
  app.get('/api/documents/archives', { preHandler: [requireAuth] }, async () => {
    const db = getDb();
    const files = db
      .prepare('SELECT * FROM archived_files WHERE deleted_at IS NULL ORDER BY id DESC')
      .all();
    return { files };
  });

  app.post(
    '/api/documents/archives',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const data = await request.file();
      if (!data) return reply.code(400).send({ error: 'Yüklenecek dosya bulunamadı.' });

      const fs = await import('node:fs');
      const path = await import('node:path');
      const crypto = await import('node:crypto');
      const { env } = await import('../env.js');

      const archiveDir = path.join(env.dataDir, 'archives');
      if (!fs.existsSync(archiveDir)) fs.mkdirSync(archiveDir, { recursive: true });

      const allowedExts = new Set(['.pdf', '.xlsx', '.xls', '.csv', '.docx', '.doc', '.png', '.jpg', '.jpeg', '.webp']);
      const baseName = path.basename(data.filename || 'belge.pdf');
      const safeExt = path.extname(baseName).toLowerCase().slice(0, 10) || '.pdf';
      if (!allowedExts.has(safeExt)) {
        return reply
          .code(400)
          .send({ error: 'Yalnızca PDF, Excel, Word veya görsel (PNG/JPG/WebP) dosyaları yüklenebilir.' });
      }
      const buf = await data.toBuffer();
      const storedName = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${safeExt}`;
      const storedPath = path.join(archiveDir, storedName);
      fs.writeFileSync(storedPath, buf);

      const fields = data.fields as Record<string, { value?: string } | undefined>;
      const title = fields?.title?.value?.trim() || baseName;
      const category = fields?.category?.value?.trim() || 'sinav-evraki';
      const termId = fields?.term_id?.value ? Number(fields.term_id.value) : null;

      const db = getDb();
      const res = db
        .prepare(
          `INSERT INTO archived_files (term_id, category, title, file_name, mime_type, file_size, stored_path, uploaded_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(termId, category, title, baseName, data.mimetype, buf.length, storedPath, request.currentUser!.id);

      const created = db.prepare('SELECT * FROM archived_files WHERE id = ?').get(res.lastInsertRowid);
      return reply.code(201).send({ file: created });
    }
  );

  app.get('/api/documents/archives/:id/download', { preHandler: [requireAuth] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    const db = getDb();
    const row = db
      .prepare('SELECT * FROM archived_files WHERE id = ? AND deleted_at IS NULL')
      .get(id) as { file_name: string; mime_type: string; stored_path: string } | undefined;
    if (!row) return reply.code(404).send({ error: 'Dosya bulunamadı.' });

    const fs = await import('node:fs');
    if (!fs.existsSync(row.stored_path)) return reply.code(404).send({ error: 'Dosya diskte bulunamadı.' });

    reply.header('Content-Type', row.mime_type || 'application/octet-stream');
    reply.header('Content-Disposition', `attachment; filename="${encodeURIComponent(row.file_name)}"`);
    return reply.send(fs.createReadStream(row.stored_path));
  });

  app.delete(
    '/api/documents/archives/:id',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const db = getDb();
      const existing = db
        .prepare('SELECT title FROM archived_files WHERE id = ? AND deleted_at IS NULL')
        .get(id) as { title: string } | undefined;
      if (!existing) return reply.code(404).send({ error: 'Arşiv dosyası bulunamadı.' });
      db.prepare("UPDATE archived_files SET deleted_at = datetime('now') WHERE id = ?").run(id);
      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'SOFT_DELETE',
        entityType: 'archived_files',
        entityId: id,
        summary: `Arşiv belgesi silindi: ${existing.title}`,
      });
      return { ok: true };
    }
  );
}
