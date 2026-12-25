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

  // Global Ctrl+K Search (Turkish case-insensitive via toLocaleLowerCase('tr-TR'))
  app.get('/api/system/search', { preHandler: [requireAuth] }, async (request) => {
    const rawQ = String((request.query as { q?: string }).q || '').trim();
    if (rawQ.length < 1) return { results: [] };

    const q = rawQ.toLocaleLowerCase('tr-TR');
    const matches = (...fields: Array<string | null | undefined>) =>
      fields.some((f) => (f ? f.toLocaleLowerCase('tr-TR').includes(q) : false));

    const db = getDb();
    const results: GlobalSearchResultDTO[] = [];

    const depts = (
      db.prepare('SELECT id, name, code FROM departments WHERE deleted_at IS NULL').all() as Array<{
        id: number;
        name: string;
        code: string;
      }>
    )
      .filter((d) => matches(d.name, d.code))
      .slice(0, 5);
    for (const d of depts) {
      results.push({ type: 'department', id: d.id, title: d.name, subtitle: `Bölüm • ${d.code}`, route: '/bolumler' });
    }

    const progs = (
      db
        .prepare('SELECT id, name, code, grade_level, education_type FROM programs WHERE deleted_at IS NULL')
        .all() as Array<{ id: number; name: string; code: string; grade_level: number; education_type: string }>
    )
      .filter((p) => matches(p.name, p.code))
      .slice(0, 5);
    for (const p of progs) {
      results.push({
        type: 'program',
        id: p.id,
        title: p.name,
        subtitle: `Program • ${p.code} • ${p.grade_level}. Sınıf (${p.education_type === 'IO' ? 'İÖ' : 'NÖ'})`,
        route: '/bolumler',
      });
    }

    const insts = (
      db
        .prepare('SELECT id, title, full_name, email FROM instructors WHERE deleted_at IS NULL')
        .all() as Array<{ id: number; title: string; full_name: string; email: string | null }>
    )
      .filter((i) => matches(i.title, i.full_name, i.email))
      .slice(0, 6);
    for (const i of insts) {
      results.push({
        type: 'instructor',
        id: i.id,
        title: `${i.title} ${i.full_name}`,
        subtitle: i.email || 'Öğretim Elemanı',
        route: '/hocalar',
      });
    }

    const courses = (
      db
        .prepare('SELECT id, code, name, student_count FROM courses WHERE deleted_at IS NULL')
        .all() as Array<{ id: number; code: string; name: string; student_count: number }>
    )
      .filter((c) => matches(c.code, c.name))
      .slice(0, 8);
    for (const c of courses) {
      results.push({
        type: 'course',
        id: c.id,
        title: `${c.code} — ${c.name}`,
        subtitle: `Ders • ${c.student_count} öğrenci`,
        route: '/dersler',
      });
    }

    const rooms = (
      db
        .prepare('SELECT id, code, name, building, exam_capacity FROM rooms WHERE deleted_at IS NULL')
        .all() as Array<{ id: number; code: string; name: string; building: string; exam_capacity: number }>
    )
      .filter((r) => matches(r.code, r.name, r.building))
      .slice(0, 6);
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

  // List SQLite backup files on disk (Admin only)
  app.get('/api/system/backups', { preHandler: [requireAuth, requireRole(['admin'])] }, async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { env } = await import('../env.js');

    const backupDir = path.join(env.dataDir, 'backups');
    if (!fs.existsSync(backupDir)) return { backups: [] };

    const backups = fs
      .readdirSync(backupDir)
      .filter((f) => /\.(db|db\.gz)$/i.test(f))
      .map((filename) => {
        const stat = fs.statSync(path.join(backupDir, filename));
        return {
          filename,
          sizeBytes: stat.size,
          createdAt: stat.mtime.toISOString(),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return { backups };
  });

  // Download a specific SQLite backup file (Admin only)
  app.get(
    '/api/system/backups/:filename/download',
    { preHandler: [requireAuth, requireRole(['admin'])] },
    async (request, reply) => {
      const fs = await import('node:fs');
      const path = await import('node:path');
      const { env } = await import('../env.js');

      const rawName = String((request.params as { filename: string }).filename || '');
      const safeName = path.basename(rawName);
      if (!/^[A-Za-z0-9._-]+\.(db|db\.gz)$/i.test(safeName)) {
        return reply.code(400).send({ error: 'Geçersiz yedek dosya adı.' });
      }
      const fullPath = path.join(env.dataDir, 'backups', safeName);
      if (!fs.existsSync(fullPath)) {
        return reply.code(404).send({ error: 'Yedek dosyası bulunamadı.' });
      }

      reply.header('Content-Type', 'application/octet-stream');
      reply.header('Content-Disposition', `attachment; filename="${safeName}"`);
      return reply.send(fs.createReadStream(fullPath));
    }
  );

  // Restore from JSON Backup Snapshot (Admin only)
  app.post(
    '/api/system/backup/json/restore',
    { preHandler: [requireAuth, requireRole(['admin'])] },
    async (request, reply) => {
      const body = request.body as { tables?: Record<string, Array<Record<string, unknown>>> } | undefined;
      if (!body || !body.tables || typeof body.tables !== 'object') {
        return reply.code(400).send({ error: 'Geçersiz JSON yedek dosyası.' });
      }

      const allowedTables = [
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

      const db = getDb();
      let restoredRows = 0;

      db.pragma('foreign_keys = OFF');
      try {
        const tx = db.transaction(() => {
          for (const table of allowedTables) {
            const rows = body.tables?.[table];
            if (!Array.isArray(rows)) continue;
            const validCols = new Set(
              (db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map((c) => c.name)
            );
            db.prepare(`DELETE FROM ${table}`).run();
            for (const row of rows) {
              const cols = Object.keys(row).filter((k) => validCols.has(k));
              if (cols.length === 0) continue;
              const placeholders = cols.map(() => '?').join(', ');
              db.prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`).run(
                ...cols.map((c) => row[c] ?? null)
              );
              restoredRows++;
            }
          }
        });
        tx();
      } finally {
        db.pragma('foreign_keys = ON');
      }

      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: 'JSON_RESTORE',
        entityType: 'system',
        summary: `JSON yedeğinden geri yükleme yapıldı (${restoredRows} satır).`,
      });

      return { ok: true, restoredRows };
    }
  );
}
