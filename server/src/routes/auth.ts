import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updatePreferencesSchema,
  type UserDTO,
} from '@sinav-panel/shared';
import { getDb } from '../db/connection.js';
import {
  clearSessionCookie,
  getUserFromRequest,
  requireAuth,
  setSessionCookie,
} from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';

export async function authRoutes(app: FastifyInstance): Promise<void> {
  // Public: list active departments for optional registration dropdown
  app.get('/api/auth/departments', async () => {
    const db = getDb();
    const rows = db
      .prepare('SELECT id, name, code FROM departments WHERE deleted_at IS NULL ORDER BY sort_order ASC, name ASC')
      .all();
    return { departments: rows };
  });

  // Public: Register without email verification. First user is automatically admin.
  app.post(
    '/api/auth/register',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const parsed = registerSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: parsed.error.issues[0]?.message || 'Geçersiz kayıt bilgileri.',
          issues: parsed.error.issues,
        });
      }

      const { full_name, title, department_id, email_or_username, password } = parsed.data;
      const normalizedIdentifier = email_or_username.toLocaleLowerCase('tr-TR');
      const db = getDb();
      const passwordHash = await bcrypt.hash(password, 10);

      let userId = 0;
      let assignedRole: 'admin' | 'instructor' = 'instructor';

      try {
        const tx = db.transaction(() => {
          const existing = db
            .prepare('SELECT id FROM users WHERE LOWER(email_or_username) = ?')
            .get(normalizedIdentifier);

          if (existing) {
            throw new Error('DUPLICATE_USER');
          }

          // Count all users ever created so soft-deleting an admin cannot grant admin to a new signup
          const totalUsers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
          assignedRole = totalUsers === 0 ? 'admin' : 'instructor';

          const result = db
            .prepare(
              `INSERT INTO users (full_name, title, department_id, email_or_username, password_hash, role, theme_pref, token_version)
               VALUES (?, ?, ?, ?, ?, ?, 'light', 1)`
            )
            .run(full_name, title || null, department_id || null, normalizedIdentifier, passwordHash, assignedRole);

          userId = Number(result.lastInsertRowid);
        });
        tx();
      } catch (err) {
        if (err instanceof Error && err.message === 'DUPLICATE_USER') {
          return reply.code(409).send({ error: 'Bu e-posta veya kullanıcı adı zaten kayıtlı.' });
        }
        throw err;
      }

      const user = db
        .prepare(
          `SELECT id, full_name, title, department_id, email_or_username, role, theme_pref, created_at
           FROM users WHERE id = ?`
        )
        .get(userId) as UserDTO;

      setSessionCookie(reply, user.id, 1);

      writeAuditLog(db, {
        userId: user.id,
        userName: user.full_name,
        action: 'REGISTER',
        entityType: 'user',
        entityId: user.id,
        summary: `${user.full_name} (${assignedRole}) hesabı oluşturuldu.`,
      });

      return reply.code(201).send({ user });
    }
  );

  // Public: Login
  app.post(
    '/api/auth/login',
    { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const parsed = loginSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: parsed.error.issues[0]?.message || 'Geçersiz giriş bilgileri.',
        });
      }

      const { email_or_username, password } = parsed.data;
      const db = getDb();
      const row = db
        .prepare(
          `SELECT id, full_name, title, department_id, email_or_username, password_hash, role, theme_pref, created_at, token_version
           FROM users
           WHERE LOWER(email_or_username) = ? AND deleted_at IS NULL`
        )
        .get(email_or_username.toLocaleLowerCase('tr-TR')) as
        | (UserDTO & { password_hash: string; token_version: number })
        | undefined;

      if (!row) {
        return reply.code(401).send({ error: 'Kullanıcı adı veya şifre hatalı.' });
      }

      const ok = await bcrypt.compare(password, row.password_hash);
      if (!ok) {
        return reply.code(401).send({ error: 'Kullanıcı adı veya şifre hatalı.' });
      }

      const { password_hash: _ph, token_version, ...user } = row;
      setSessionCookie(reply, user.id, token_version || 1);

      return { user };
    }
  );

  // Logout (invalidates current server-side token version as well)
  app.post('/api/auth/logout', async (request, reply) => {
    const user = getUserFromRequest(request);
    if (user) {
      const db = getDb();
      db.prepare('UPDATE users SET token_version = token_version + 1 WHERE id = ?').run(user.id);
    }
    clearSessionCookie(reply);
    return { ok: true };
  });

  // Current authenticated user
  app.get('/api/auth/me', async (request, reply) => {
    const user = getUserFromRequest(request);
    if (!user) {
      return reply.code(401).send({ error: 'Oturum açık değil.' });
    }
    return { user };
  });

  // Change own password
  app.post(
    '/api/auth/change-password',
    {
      preHandler: [requireAuth],
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const parsed = changePasswordSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: parsed.error.issues[0]?.message || 'Geçersiz şifre bilgisi.',
        });
      }

      const user = request.currentUser!;
      const db = getDb();
      const row = db
        .prepare('SELECT password_hash, token_version FROM users WHERE id = ? AND deleted_at IS NULL')
        .get(user.id) as { password_hash: string; token_version: number } | undefined;

      if (!row) {
        return reply.code(404).send({ error: 'Kullanıcı bulunamadı.' });
      }

      const matches = await bcrypt.compare(parsed.data.current_password, row.password_hash);
      if (!matches) {
        return reply.code(400).send({ error: 'Mevcut şifreniz hatalı.' });
      }

      const newHash = await bcrypt.hash(parsed.data.new_password, 10);
      const nextVersion = (row.token_version || 1) + 1;

      db.prepare('UPDATE users SET password_hash = ?, token_version = ? WHERE id = ?').run(
        newHash,
        nextVersion,
        user.id
      );

      setSessionCookie(reply, user.id, nextVersion);

      writeAuditLog(db, {
        userId: user.id,
        userName: user.full_name,
        action: 'CHANGE_PASSWORD',
        entityType: 'users',
        entityId: user.id,
        summary: `${user.full_name} kendi şifresini güncelledi.`,
      });

      return { ok: true, message: 'Şifreniz başarıyla güncellendi.' };
    }
  );

  // Update user preferences (theme_pref, full_name, title)
  app.patch('/api/auth/me/preferences', { preHandler: [requireAuth] }, async (request, reply) => {
    const parsed = updatePreferencesSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Geçersiz tercih bilgisi.' });
    }

    const user = request.currentUser!;
    const db = getDb();
    const updates: string[] = [];
    const values: unknown[] = [];

    if (parsed.data.theme_pref !== undefined) {
      updates.push('theme_pref = ?');
      values.push(parsed.data.theme_pref);
    }
    if (parsed.data.full_name !== undefined) {
      updates.push('full_name = ?');
      values.push(parsed.data.full_name);
    }
    if (parsed.data.title !== undefined) {
      updates.push('title = ?');
      values.push(parsed.data.title);
    }

    if (updates.length > 0) {
      values.push(user.id);
      db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...values);
    }

    const updated = db
      .prepare(
        `SELECT id, full_name, title, department_id, email_or_username, role, theme_pref, created_at
         FROM users WHERE id = ?`
      )
      .get(user.id) as UserDTO;

    return { user: updated };
  });
}
