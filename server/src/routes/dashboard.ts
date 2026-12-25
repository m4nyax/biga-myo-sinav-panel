import type { FastifyInstance } from 'fastify';
import {
  validateSchedule,
  type AuditLogDTO,
  type ChecklistItemDTO,
  type DashboardSummaryDTO,
  type ExamTermDTO,
} from '@sinav-panel/shared';
import { getDb } from '../db/connection.js';
import { requireAuth } from '../middleware/auth.js';
import { loadSchedulerContext } from './scheduler.js';

function countActive(table: string): number {
  const db = getDb();
  const row = db.prepare(`SELECT COUNT(*) as c FROM ${table} WHERE deleted_at IS NULL`).get() as { c: number };
  return row.c;
}

export async function dashboardRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/dashboard/summary', { preHandler: [requireAuth] }, async (request): Promise<DashboardSummaryDTO> => {
    const db = getDb();
    const termIdParam = (request.query as { termId?: string }).termId;

    const departmentsCount = countActive('departments');
    const programsCount = countActive('programs');
    const instructorsCount = countActive('instructors');
    const coursesCount = countActive('courses');
    const roomsCount = countActive('rooms');

    const termRow = (
      termIdParam
        ? db.prepare('SELECT * FROM exam_terms WHERE id = ? AND deleted_at IS NULL').get(Number(termIdParam))
        : db.prepare('SELECT * FROM exam_terms WHERE deleted_at IS NULL ORDER BY is_active DESC, id DESC LIMIT 1').get()
    ) as
      | {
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
      | undefined;

    const activeTerm: ExamTermDTO | null = termRow
      ? {
          id: termRow.id,
          academic_year: termRow.academic_year,
          semester: termRow.semester,
          exam_kind: termRow.exam_kind,
          start_date: termRow.start_date,
          end_date: termRow.end_date,
          excluded_dates: JSON.parse(termRow.excluded_dates_json || '[]'),
          session_times: JSON.parse(termRow.session_times_json || '[]'),
          break_minutes: termRow.break_minutes,
          is_active: Boolean(termRow.is_active),
          parent_term_id: termRow.parent_term_id,
        }
      : null;

    let activeDraft: DashboardSummaryDTO['activeDraft'] = null;
    let conflictsCount = 0;
    let warningsCount = 0;

    if (activeTerm) {
      const draftRow = db
        .prepare(
          `SELECT id, name, version_label, status, public_code
           FROM schedule_drafts
           WHERE term_id = ? AND deleted_at IS NULL
           ORDER BY CASE WHEN status = 'published' THEN 0 ELSE 1 END, id DESC
           LIMIT 1`
        )
        .get(activeTerm.id) as
        | {
            id: number;
            name: string;
            version_label: string;
            status: 'draft' | 'published';
            public_code: string;
          }
        | undefined;

      if (draftRow) {
        const scheduledExamsCount = (
          db
            .prepare(
              `SELECT COUNT(*) as c FROM exams e
               JOIN courses c ON c.id = e.course_id
               WHERE e.draft_id = ? AND c.deleted_at IS NULL`
            )
            .get(draftRow.id) as { c: number }
        ).c;
        activeDraft = { ...draftRow, scheduledExamsCount };

        const loaded = loadSchedulerContext(draftRow.id);
        if (loaded) {
          const report = validateSchedule(loaded.ctx);
          conflictsCount = report.criticalCount;
          warningsCount = report.warningCount;
        }
      }
    }

    const recentLogs = db
      .prepare(
        `SELECT id, user_id, user_name, action, entity_type, entity_id, summary, created_at
         FROM audit_logs
         ORDER BY id DESC
         LIMIT 8`
      )
      .all() as AuditLogDTO[];

    const isEmptyWorkspace =
      departmentsCount === 0 && instructorsCount === 0 && coursesCount === 0 && roomsCount === 0;

    return {
      departmentsCount,
      programsCount,
      instructorsCount,
      coursesCount,
      roomsCount,
      activeTerm,
      activeDraft,
      conflictsCount,
      warningsCount,
      isEmptyWorkspace,
      recentLogs,
    };
  });

  app.get('/api/dashboard/checklist', { preHandler: [requireAuth] }, async (): Promise<{ items: ChecklistItemDTO[] }> => {
    const db = getDb();
    const departmentsCount = countActive('departments');
    const instructorsCount = countActive('instructors');
    const coursesCount = countActive('courses');
    const roomsCount = countActive('rooms');
    const termsCount = countActive('exam_terms');
    const scheduledCount = (db.prepare('SELECT COUNT(*) as c FROM exams').get() as { c: number }).c;

    const items: ChecklistItemDTO[] = [
      {
        id: 'departments',
        title: 'Bölümler ve Programlar',
        description: 'Bölüm, program, sınıf ve NÖ/İÖ yapısını tanımlayın.',
        completed: departmentsCount > 0,
        route: '/bolumler',
        countLabel: `${departmentsCount} bölüm`,
      },
      {
        id: 'instructors',
        title: 'Öğretim Elemanları & Müsaitlik',
        description: 'Hoca kadrosu, gözetmenlik muafiyetleri ve müsaitlikleri girin.',
        completed: instructorsCount > 0,
        route: '/hocalar',
        countLabel: `${instructorsCount} hoca`,
      },
      {
        id: 'rooms',
        title: 'Derslikler ve Sınav Kapasiteleri',
        description: 'Seyreltilmiş sınav kapasitesi ve donanım etiketlerini tanımlayın.',
        completed: roomsCount > 0,
        route: '/derslikler',
        countLabel: `${roomsCount} salon`,
      },
      {
        id: 'courses',
        title: 'Dersler ve Ortak Ders Grupları',
        description: 'Sınav süresi, öğrenci mevcudu ve ortak ders eşleştirmelerini ekleyin.',
        completed: coursesCount > 0,
        route: '/dersler',
        countLabel: `${coursesCount} ders`,
      },
      {
        id: 'terms',
        title: 'Sınav Dönemi ve Takvim',
        description: 'Tarih aralığı, seans saatleri ve mola süresini belirleyin.',
        completed: termsCount > 0,
        route: '/takvim',
        countLabel: `${termsCount} dönem`,
      },
      {
        id: 'schedule',
        title: 'Sınav Programı Yerleşimi',
        description: 'Sınav Stüdyosu üzerinden sınavları yerleştirip taslağı doğrulayın.',
        completed: scheduledCount > 0,
        route: '/studyo',
        countLabel: `${scheduledCount} sınav`,
      },
    ];

    return { items };
  });
}
