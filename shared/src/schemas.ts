import { z } from 'zod';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function isValidIsoDate(val: string): boolean {
  if (!ISO_DATE_RE.test(val)) return false;
  const [y, m, d] = val.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

const isoDateSchema = z.string().refine(isValidIsoDate, 'Geçerli bir tarih giriniz (YYYY-AA-GG)');
const timeHhmmSchema = z.string().regex(TIME_HHMM_RE, 'Geçerli bir saat giriniz (SS:DD)');

export const registerSchema = z.object({
  full_name: z.string().trim().min(2, 'Ad Soyad en az 2 karakter olmalıdır').max(120),
  title: z.string().trim().max(80).optional().nullable(),
  department_id: z.number().int().positive().optional().nullable(),
  email_or_username: z
    .string()
    .trim()
    .min(3, 'E-posta veya kullanıcı adı en az 3 karakter olmalıdır')
    .max(120),
  password: z.string().min(6, 'Şifre en az 6 karakter olmalıdır').max(128),
});

export const loginSchema = z.object({
  email_or_username: z.string().trim().min(1, 'E-posta veya kullanıcı adı gereklidir'),
  password: z.string().min(1, 'Şifre gereklidir'),
});

export const changePasswordSchema = z
  .object({
    current_password: z.string().min(1, 'Mevcut şifre gereklidir'),
    new_password: z.string().min(6, 'Yeni şifre en az 6 karakter olmalıdır').max(128),
  })
  .refine((d) => d.current_password !== d.new_password, {
    message: 'Yeni şifre mevcut şifreden farklı olmalıdır',
    path: ['new_password'],
  });

export const adminResetPasswordSchema = z.object({
  new_password: z.string().min(6, 'Yeni şifre en az 6 karakter olmalıdır').max(128),
});

export const updatePreferencesSchema = z.object({
  theme_pref: z.enum(['light', 'dark']).optional(),
  full_name: z.string().trim().min(2).max(120).optional(),
  title: z.string().trim().max(80).optional().nullable(),
});

export const signatorySchema = z.object({
  role: z.string().trim().min(1).max(60),
  title: z.string().trim().max(60),
  name: z.string().trim().min(1).max(120),
});

export const updateSettingsSchema = z.object({
  institution_name: z.string().trim().min(2).max(150).optional(),
  university_name: z.string().trim().min(2).max(180).optional(),
  logo_mode: z.enum(['redesigned', 'original']).optional(),
  show_studio_credit_in_docs: z.boolean().optional(),
  default_doc_theme: z.enum(['corporate', 'odak', 'mono']).optional(),
  default_rules_text: z.string().max(4000).optional(),
  signatories: z.array(signatorySchema).max(6).optional(),
  max_exams_per_day_soft: z.number().int().min(1).max(6).optional(),
  min_rest_minutes: z.number().int().min(0).max(120).optional(),
});

export const uploadLogoSchema = z.object({
  slot: z.enum(['light', 'dark', 'print']),
  dataUrl: z.string().nullable(),
});

// Phase 2 — Academic Entities
export const departmentSchema = z.object({
  name: z.string().trim().min(2, 'Bölüm adı en az 2 karakter olmalıdır').max(150),
  code: z.string().trim().min(2, 'Bölüm kodu gereklidir').max(30),
  color_hex: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Geçerli HEX renk kodu giriniz').default('#2563EB'),
  head_instructor_id: z.number().int().positive().nullable().optional(),
  sort_order: z.number().int().min(0).max(999).default(0),
});

export const programSchema = z.object({
  department_id: z.number().int().positive('Bölüm seçilmelidir'),
  name: z.string().trim().min(2, 'Program adı en az 2 karakter olmalıdır').max(160),
  code: z.string().trim().min(2, 'Program kodu gereklidir').max(30),
  grade_level: z.number().int().min(1).max(4).default(1),
  education_type: z.enum(['NO', 'IO']).default('NO'),
  student_count: z.number().int().min(0).max(1000).default(30),
});

export const instructorSchema = z.object({
  title: z.string().trim().min(1, 'Unvan gereklidir').max(60).default('Öğr. Gör.'),
  full_name: z.string().trim().min(2, 'Ad Soyad en az 2 karakter olmalıdır').max(120),
  department_id: z.number().int().positive().nullable().optional(),
  email: z
    .string()
    .trim()
    .max(120)
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Geçerli bir e-posta adresi giriniz')
    .nullable()
    .optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  can_invigilate: z.boolean().default(true),
  exempt_reason: z.string().trim().max(200).nullable().optional(),
  max_daily_tasks: z.number().int().min(0).max(8).default(2),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const unavailabilitySlotSchema = z.object({
  day_of_week: z.number().int().min(1).max(7).nullable().optional(),
  exam_date: z.string().trim().nullable().optional(),
  session_label: z.string().trim().min(1).max(40),
  reason: z.string().trim().max(160).nullable().optional(),
});

export const updateUnavailabilitySchema = z.object({
  term_id: z.number().int().positive().nullable().optional(),
  slots: z.array(unavailabilitySlotSchema),
});

export const commonGroupSchema = z.object({
  name: z.string().trim().min(2, 'Grup adı gereklidir').max(140),
  code: z.string().trim().min(2, 'Grup kodu gereklidir').max(40),
  color_hex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#2563EB'),
});

export const courseSchema = z.object({
  code: z.string().trim().min(2, 'Ders kodu gereklidir').max(30),
  name: z.string().trim().min(2, 'Ders adı gereklidir').max(160),
  program_id: z.number().int().positive('Program seçilmelidir'),
  instructor_ids: z.array(z.number().int().positive()).default([]),
  student_count: z.number().int().min(1).max(2000).default(30),
  exam_duration_min: z.number().int().min(15).max(300).default(60),
  exam_type: z.enum(['written', 'practical', 'project', 'oral', 'jury']).default('written'),
  common_group_id: z.number().int().positive().nullable().optional(),
  rule_tags: z.array(z.string().trim().max(60)).default([]),
  required_room_tags: z.array(z.string().trim().max(60)).default([]),
  notes: z.string().trim().max(500).nullable().optional(),
  semester_label: z.string().trim().max(40).nullable().optional(),
});

export const roomSchema = z
  .object({
    building: z.string().trim().min(1, 'Bina adı gereklidir').max(80).default('Ana Bina'),
    code: z.string().trim().min(1, 'Salon kodu gereklidir').max(30),
    name: z.string().trim().min(2, 'Salon adı gereklidir').max(120),
    room_type: z
      .enum(['classroom', 'amphitheater', 'computer_lab', 'drawing_lab', 'workshop'])
      .default('classroom'),
    normal_capacity: z.number().int().min(1).max(1000).default(40),
    exam_capacity: z.number().int().min(1).max(1000).default(24),
    features: z.array(z.string().trim().max(60)).default([]),
    status: z.enum(['active', 'maintenance', 'closed']).default('active'),
    rows_count: z.number().int().min(1).max(40).default(6),
    cols_count: z.number().int().min(1).max(40).default(4),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .refine((r) => r.exam_capacity <= r.normal_capacity, {
    message: 'Sınav kapasitesi normal kapasiteden büyük olamaz',
    path: ['exam_capacity'],
  });

export const examTermSchema = z.object({
  academic_year: z.string().trim().min(4, 'Akademik yıl gereklidir (ör. 2025-2026)').max(20),
  semester: z.enum(['Güz', 'Bahar', 'Yaz']),
  exam_kind: z.enum(['Vize', 'Final', 'Bütünleme', 'Mazeret']),
  start_date: isoDateSchema,
  end_date: isoDateSchema,
  excluded_dates: z.array(isoDateSchema).default([]),
  session_times: z
    .array(timeHhmmSchema)
    .min(1, 'En az 1 seans saati gereklidir')
    .transform((arr) => Array.from(new Set(arr)).sort()),
  break_minutes: z.number().int().min(0).max(120).default(15),
  is_active: z.boolean().default(false),
});

export const cloneTermSchema = z.object({
  academic_year: z.string().trim().min(4).max(20),
  semester: z.enum(['Güz', 'Bahar', 'Yaz']),
  exam_kind: z.enum(['Vize', 'Final', 'Bütünleme', 'Mazeret']),
  start_date: isoDateSchema,
  end_date: isoDateSchema,
  copy_schedule: z.boolean().default(false),
});

export const trashRestoreSchema = z.object({
  entity_type: z.enum([
    'departments',
    'programs',
    'instructors',
    'common_course_groups',
    'courses',
    'rooms',
    'exam_terms',
  ]),
  id: z.number().int().positive(),
});

export const bulkImportSchema = z.object({
  entity: z.enum(['departments', 'programs', 'instructors', 'courses', 'rooms']),
  rows: z.array(z.record(z.string(), z.unknown())).min(1).max(500),
});

export const moveExamSchema = z.object({
  draft_id: z.number().int().positive(),
  course_id: z.number().int().positive(),
  exam_date: isoDateSchema.nullable(),
  start_time: timeHhmmSchema.nullable(),
  room_ids: z.array(z.number().int().positive()).optional(),
});

export const examRoomsSchema = z.object({
  rooms: z.array(
    z.object({
      room_id: z.number().int().positive(),
      allocated_count: z.number().int().min(0).max(2000),
    })
  ),
});

export const examInvigilatorsSchema = z.object({
  invigilators: z.array(
    z.object({
      room_id: z.number().int().positive().nullable().optional(),
      instructor_id: z.number().int().positive(),
      role: z.enum(['primary', 'assistant', 'jury']).default('primary'),
    })
  ),
});

export const swapInvigilatorSchema = z.object({
  exam_id: z.number().int().positive(),
  room_id: z.number().int().positive().nullable().optional(),
  old_instructor_id: z.number().int().positive(),
  new_instructor_id: z.number().int().positive(),
});

export const weeklyItemSchema = z
  .object({
    term_id: z.number().int().positive(),
    program_id: z.number().int().positive(),
    course_id: z.number().int().positive(),
    instructor_id: z.number().int().positive().nullable().optional(),
    room_id: z.number().int().positive().nullable().optional(),
    day_of_week: z.number().int().min(1).max(7),
    start_time: timeHhmmSchema,
    end_time: timeHhmmSchema,
  })
  .refine((w) => w.end_time > w.start_time, {
    message: 'Bitiş saati başlangıç saatinden sonra olmalıdır',
    path: ['end_time'],
  });
