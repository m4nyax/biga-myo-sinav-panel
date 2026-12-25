import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import {
  adminResetPasswordSchema,
  trashRestoreSchema,
  type GlobalSearchResultDTO,
  type TrashEntityType,
  type TrashItemDTO,
} from '@sinav-panel/shared';
import { getDb } from '../db/connection.js';
import { seedBigaMyoDemoData } from '../db/demoSeed.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';

const TRASH_TABLES: Array<{
  table: TrashEntityType;
  label: string;
  query: string;
}> = [
  {
    table: 'departments',
    label: 'Bölüm',
    query: 'SELECT id, name as title, code as subtitle, deleted_at FROM departments WHERE deleted_at IS NOT NULL',
  },
  {
    table: 'programs',
    label: 'Program',
    query: 'SELECT id, name as title, code as subtitle, deleted_at FROM programs WHERE deleted_at IS NOT NULL',
  },
  {
    table: 'instructors',
    label: 'Öğretim Elemanı',
    query: "SELECT id, (title || ' ' || full_name) as title, COALESCE(email, '') as subtitle, deleted_at FROM instructors WHERE deleted_at IS NOT NULL",
  },
  {
    table: 'common_course_groups',
    label: 'Ortak Ders Grubu',
    query: 'SELECT id, name as title, code as subtitle, deleted_at FROM common_course_groups WHERE deleted_at IS NOT NULL',
  },
  {
    table: 'courses',
    label: 'Ders',
    query: "SELECT id, (code || ' — ' || name) as title, (student_count || ' öğrenci') as subtitle, deleted_at FROM courses WHERE deleted_at IS NOT NULL",
  },
  {
    table: 'rooms',
    label: 'Derslik',
    query: "SELECT id, (code || ' — ' || name) as title, building as subtitle, deleted_at FROM rooms WHERE deleted_at IS NOT NULL",
  },
  {
    table: 'exam_terms',
    label: 'Sınav Dönemi',
    query: "SELECT id, (academic_year || ' ' || semester || ' ' || exam_kind) as title, (start_date || ' / ' || end_date) as subtitle, deleted_at FROM exam_terms WHERE deleted_at IS NOT NULL",
  },
];

export async function systemRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    '/api/system/demo-seed',
    { preHandler: [requireAuth, requireRole(['admin'])] },
    async (request) => {
      const db = getDb();
      return seedBigaMyoDemoData(db, {
        id: request.currentUser!.id,
        full_name: request.currentUser!.full_name,
      });
    }
  );

  // Trash listing (soft-deleted items across all core tables)
  app.get('/api/system/trash', { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] }, async () => {
    const db = getDb();
    const items: TrashItemDTO[] = [];
    for (const def of TRASH_TABLES) {
      const rows = db.prepare(def.query).all() as Array<{
        id: number;
        title: string;
        subtitle: string;
        deleted_at: string;
      }>;
      for (const r of rows) {
        items.push({
          entity_type: def.table,
          entity_label: def.label,
          id: r.id,
          title: r.title,
          subtitle: r.subtitle,
          deleted_at: r.deleted_at,
        });
      }
    }
    items.sort((a, b) => b.deleted_at.localeCompare(a.deleted_at));
    return { items };
  });

  // Restore soft-deleted record
  app.post(
    '/api/system/trash/restore',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const parsed = trashRestoreSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Geçersiz geri yükleme isteği.' });
      }
      const { entity_type, id } = parsed.data;
      const db = getDb();
      const res = db
        .prepare(`UPDATE ${entity_type} SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL`)
        .run(id);
      if (res.changes === 0) {
        return reply.code(404).send({ error: 'Çöp kutusunda bu kayıt bulunamadı.' });
      }

      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'RESTORE',
        entityType: entity_type,
        entityId: id,
        summary: `Çöp kutusundan geri yüklendi (${entity_type} #${id}).`,
      });
      return { ok: true };
    }
  );

  // Global Ctrl+K Search
  app.get('/api/system/search', { preHandler: [requireAuth] }, async (request) => {
    const q = String((request.query as { q?: string }).q || '').trim();
    if (q.length < 1) return { results: [] };

    const like = `%${q}%`;
    const db = getDb();
    const results: GlobalSearchResultDTO[] = [];

    const depts = db
      .prepare('SELECT id, name, code FROM departments WHERE deleted_at IS NULL AND (name LIKE ? OR code LIKE ?) LIMIT 5')
      .all(like, like) as Array<{ id: number; name: string; code: string }>;
    for (const d of depts) {
      results.push({ type: 'department', id: d.id, title: d.name, subtitle: `Bölüm • ${d.code}`, route: '/bolumler' });
    }

    const progs = db
      .prepare('SELECT id, name, code, grade_level, education_type FROM programs WHERE deleted_at IS NULL AND (name LIKE ? OR code LIKE ?) LIMIT 5')
      .all(like, like) as Array<{ id: number; name: string; code: string; grade_level: number; education_type: string }>;
    for (const p of progs) {
      results.push({
        type: 'program',
        id: p.id,
        title: p.name,
        subtitle: `Program • ${p.code} • ${p.grade_level}. Sınıf (${p.education_type === 'IO' ? 'İÖ' : 'NÖ'})`,
        route: '/bolumler',
      });
    }

    const insts = db
      .prepare('SELECT id, title, full_name, email FROM instructors WHERE deleted_at IS NULL AND (full_name LIKE ? OR email LIKE ?) LIMIT 6')
      .all(like, like) as Array<{ id: number; title: string; full_name: string; email: string | null }>;
    for (const i of insts) {
      results.push({
        type: 'instructor',
        id: i.id,
        title: `${i.title} ${i.full_name}`,
        subtitle: i.email || 'Öğretim Elemanı',
        route: '/hocalar',
      });
    }

    const courses = db
      .prepare('SELECT id, code, name, student_count FROM courses WHERE deleted_at IS NULL AND (code LIKE ? OR name LIKE ?) LIMIT 8')
      .all(like, like) as Array<{ id: number; code: string; name: string; student_count: number }>;
    for (const c of courses) {
      results.push({
        type: 'course',
        id: c.id,
        title: `${c.code} — ${c.name}`,
        subtitle: `Ders • ${c.student_count} öğrenci`,
        route: '/dersler',
      });
    }

    const rooms = db
      .prepare('SELECT id, code, name, building, exam_capacity FROM rooms WHERE deleted_at IS NULL AND (code LIKE ? OR name LIKE ? OR building LIKE ?) LIMIT 6')
      .all(like, like, like) as Array<{ id: number; code: string; name: string; building: string; exam_capacity: number }>;
    for (const r of rooms) {
      results.push({
        type: 'room',
        id: r.id,
        title: `${r.code} — ${r.name}`,
        subtitle: `${r.building} • Sınav Kapasitesi: ${r.exam_capacity}`,
        route: '/derslikler',
      });
    }

    return { results };
  });

  // Users & Role Management (Admin only)
  app.get('/api/system/users', { preHandler: [requireAuth, requireRole(['admin'])] }, async () => {
    const db = getDb();
    const users = db
      .prepare(
        'SELECT id, full_name, title, department_id, email_or_username, role, theme_pref, created_at FROM users WHERE deleted_at IS NULL ORDER BY id ASC'
      )
      .all();
    return { users };
  });

  app.patch(
    '/api/system/users/:id/role',
    { preHandler: [requireAuth, requireRole(['admin'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const role = String((request.body as { role?: string })?.role || '');
      if (!['admin', 'department_head', 'instructor', 'viewer'].includes(role)) {
        return reply.code(400).send({ error: 'Geçersiz rol.' });
      }
      const db = getDb();
      const target = db
        .prepare('SELECT id, role, full_name FROM users WHERE id = ? AND deleted_at IS NULL')
        .get(id) as { id: number; role: string; full_name: string } | undefined;
      if (!target) {
        return reply.code(404).send({ error: 'Kullanıcı bulunamadı.' });
      }
      if (target.role === 'admin' && role !== 'admin') {
        const adminCount = (
          db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin' AND deleted_at IS NULL").get() as {
            c: number;
          }
        ).c;
        if (adminCount <= 1) {
          return reply.code(400).send({ error: 'Sistemdeki son yöneticinin rolü düşürülemez.' });
        }
      }

      db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id);
      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'CHANGE_ROLE',
        entityType: 'users',
        entityId: id,
        summary: `${target.full_name} rolü '${role}' olarak güncellendi.`,
      });
      return { ok: true };
    }
  );

  // Admin password reset for another user
  app.post(
    '/api/system/users/:id/reset-password',
    { preHandler: [requireAuth, requireRole(['admin'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const parsed = adminResetPasswordSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Geçersiz şifre.' });
      }
      const db = getDb();
      const target = db
        .prepare('SELECT id, full_name FROM users WHERE id = ? AND deleted_at IS NULL')
        .get(id) as { id: number; full_name: string } | undefined;
      if (!target) return reply.code(404).send({ error: 'Kullanıcı bulunamadı.' });

      const newHash = await bcrypt.hash(parsed.data.new_password, 10);
      db.prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?').run(
        newHash,
        id
      );
      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'RESET_PASSWORD',
        entityType: 'users',
        entityId: id,
        summary: `${target.full_name} kullanıcısının şifresi yönetici tarafından sıfırlandı.`,
      });
      return { ok: true };
    }
  );

  // Audit Logs
  app.get('/api/system/audit-logs', { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] }, async () => {
    const db = getDb();
    const logs = db
      .prepare('SELECT id, user_id, user_name, action, entity_type, entity_id, summary, created_at FROM audit_logs ORDER BY id DESC LIMIT 100')
      .all();
    return { logs };
  });

  // Full JSON Backup Download
  app.get('/api/system/backup/json', { preHandler: [requireAuth, requireRole(['admin'])] }, async (_request, reply) => {
    const db = getDb();
    const tables = [
      'institution_settings',
      'departments',
      'programs',
      'instructors',
      'instructor_unavailability',
      'common_course_groups',
      'courses',
      'rooms',
      'exam_terms',
      'schedule_drafts',
      'exams',
      'exam_room_allocations',
      'exam_invigilators',
      'students',
      'course_enrollments',
      'exam_paper_tracking',
      'weekly_schedule_items',
    ];
    const snapshot: Record<string, unknown> = {
      exported_at: new Date().toISOString(),
      version: '1.0',
      tables: {},
    };
    const tObj = snapshot.tables as Record<string, unknown[]>;
    for (const t of tables) {
      tObj[t] = db.prepare(`SELECT * FROM ${t}`).all();
    }
    reply.header('Content-Type', 'application/json');
    reply.header('Content-Disposition', `attachment; filename="biga-myo-yedek-${new Date().toISOString().slice(0, 10)}.json"`);
    return snapshot;
  });

  // Online SQLite Backup Snapshot
  app.post('/api/system/backup/sqlite', { preHandler: [requireAuth, requireRole(['admin'])] }, async (request) => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { env } = await import('../env.js');

    const backupDir = path.join(env.dataDir, 'backups');
    if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });

    const filename = `sinav-panel-${new Date().toISOString().replace(/[:.]/g, '-')}.db`;
    const targetPath = path.join(backupDir, filename);

    const db = getDb();
    await db.backup(targetPath);
    const stat = fs.statSync(targetPath);

    writeAuditLog(db, {
      userId: request.currentUser!.id,
      userName: request.currentUser!.full_name,
      action: 'SQLITE_BACKUP',
      entityType: 'system',
      summary: `SQLite anlık yedek oluşturuldu: ${filename} (${Math.round(stat.size / 1024)} KB)`,
    });

    return { ok: true, filename, sizeBytes: stat.size };
  });
}
