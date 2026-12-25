import type { FastifyInstance } from 'fastify';
import {
  updateSettingsSchema,
  uploadLogoSchema,
  type InstitutionSettingsDTO,
} from '@sinav-panel/shared';
import { getDb } from '../db/connection.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';

interface RawSettingsRow {
  id: number;
  institution_name: string;
  university_name: string;
  logo_mode: 'redesigned' | 'original';
  custom_logo_light: string | null;
  custom_logo_dark: string | null;
  custom_logo_print: string | null;
  show_studio_credit_in_docs: number;
  default_doc_theme: 'corporate' | 'odak' | 'mono';
  default_rules_text: string;
  signatories_json: string;
  max_exams_per_day_soft: number;
  min_rest_minutes: number;
  updated_at: string;
}

function mapSettings(row: RawSettingsRow): InstitutionSettingsDTO {
  let signatories = [];
  try {
    signatories = JSON.parse(row.signatories_json);
  } catch {
    signatories = [];
  }

  return {
    id: row.id,
    institution_name: row.institution_name,
    university_name: row.university_name,
    logo_mode: row.logo_mode,
    custom_logo_light: row.custom_logo_light,
    custom_logo_dark: row.custom_logo_dark,
    custom_logo_print: row.custom_logo_print,
    show_studio_credit_in_docs: Boolean(row.show_studio_credit_in_docs),
    default_doc_theme: row.default_doc_theme,
    default_rules_text: row.default_rules_text,
    signatories,
    max_exams_per_day_soft: row.max_exams_per_day_soft,
    min_rest_minutes: row.min_rest_minutes,
    updated_at: row.updated_at,
  };
}

export async function settingsRoutes(app: FastifyInstance): Promise<void> {
  // Public-safe branding endpoint for login screen logo mode (read-only)
  app.get('/api/settings/public', async () => {
    const db = getDb();
    const row = db.prepare('SELECT * FROM institution_settings WHERE id = 1').get() as RawSettingsRow;
    const mapped = mapSettings(row);
    return {
      institution_name: mapped.institution_name,
      university_name: mapped.university_name,
      logo_mode: mapped.logo_mode,
      custom_logo_light: mapped.custom_logo_light,
      custom_logo_dark: mapped.custom_logo_dark,
    };
  });

  app.get('/api/settings', { preHandler: [requireAuth] }, async () => {
    const db = getDb();
    const row = db.prepare('SELECT * FROM institution_settings WHERE id = 1').get() as RawSettingsRow;
    return { settings: mapSettings(row) };
  });

  app.put(
    '/api/settings',
    { preHandler: [requireAuth, requireRole(['admin', 'department_head'])] },
    async (request, reply) => {
      const parsed = updateSettingsSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Geçersiz kurum ayarları.', issues: parsed.error.issues });
      }

      const db = getDb();
      const data = parsed.data;
      const fields: string[] = [];
      const values: unknown[] = [];

      if (data.institution_name !== undefined) {
        fields.push('institution_name = ?');
        values.push(data.institution_name);
      }
      if (data.university_name !== undefined) {
        fields.push('university_name = ?');
        values.push(data.university_name);
      }
      if (data.logo_mode !== undefined) {
        fields.push('logo_mode = ?');
        values.push(data.logo_mode);
      }
      if (data.show_studio_credit_in_docs !== undefined) {
        fields.push('show_studio_credit_in_docs = ?');
        values.push(data.show_studio_credit_in_docs ? 1 : 0);
      }
      if (data.default_doc_theme !== undefined) {
        fields.push('default_doc_theme = ?');
        values.push(data.default_doc_theme);
      }
      if (data.default_rules_text !== undefined) {
        fields.push('default_rules_text = ?');
        values.push(data.default_rules_text);
      }
      if (data.signatories !== undefined) {
        fields.push('signatories_json = ?');
        values.push(JSON.stringify(data.signatories));
      }
      if (data.max_exams_per_day_soft !== undefined) {
        fields.push('max_exams_per_day_soft = ?');
        values.push(data.max_exams_per_day_soft);
      }
      if (data.min_rest_minutes !== undefined) {
        fields.push('min_rest_minutes = ?');
        values.push(data.min_rest_minutes);
      }

      if (fields.length > 0) {
        fields.push("updated_at = datetime('now')");
        db.prepare(`UPDATE institution_settings SET ${fields.join(', ')} WHERE id = 1`).run(...values);

        writeAuditLog(db, {
          userId: request.currentUser!.id,
          userName: request.currentUser!.full_name,
          action: 'UPDATE_SETTINGS',
          entityType: 'institution_settings',
          entityId: 1,
          summary: 'Kurum ayarları güncellendi.',
        });
      }

      const row = db.prepare('SELECT * FROM institution_settings WHERE id = 1').get() as RawSettingsRow;
      return { settings: mapSettings(row) };
    }
  );

  app.post(
    '/api/settings/logo',
    { preHandler: [requireAuth, requireRole(['admin'])] },
    async (request, reply) => {
      const parsed = uploadLogoSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Geçersiz logo verisi.' });
      }

      const { slot, dataUrl } = parsed.data;
      const allowedLogoPrefix = /^data:image\/(png|jpeg|jpg|webp);base64,/i;
      if (dataUrl && !allowedLogoPrefix.test(dataUrl)) {
        return reply.code(400).send({ error: 'Yalnızca PNG, JPG veya WebP formatında görsel yüklenebilir.' });
      }
      if (dataUrl && dataUrl.length > 2_500_000) {
        return reply.code(400).send({ error: 'Logo dosyası 2 MB sınırını aşmamalıdır.' });
      }

      const columnMap = {
        light: 'custom_logo_light',
        dark: 'custom_logo_dark',
        print: 'custom_logo_print',
      } as const;

      const db = getDb();
      db.prepare(`UPDATE institution_settings SET ${columnMap[slot]} = ?, updated_at = datetime('now') WHERE id = 1`).run(
        dataUrl
      );

      writeAuditLog(db, {
        userId: request.currentUser!.id,
        userName: request.currentUser!.full_name,
        action: dataUrl ? 'UPLOAD_LOGO' : 'RESET_LOGO',
        entityType: 'institution_settings',
        entityId: slot,
        summary: dataUrl ? `Özel ${slot} logosu yüklendi.` : `Özel ${slot} logosu varsayılana sıfırlandı.`,
      });

      const row = db.prepare('SELECT * FROM institution_settings WHERE id = 1').get() as RawSettingsRow;
      return { settings: mapSettings(row) };
    }
  );
}
