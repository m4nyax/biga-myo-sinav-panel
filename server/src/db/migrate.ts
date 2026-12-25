import type Database from 'better-sqlite3';
import { DEFAULT_INSTITUTION_RULES, DEFAULT_SIGNATORIES } from '@sinav-panel/shared';

export function runMigrations(db: Database.Database): void {
  db.exec(`
    -- 1. users
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      title TEXT,
      department_id INTEGER,
      email_or_username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'instructor' CHECK(role IN ('admin', 'department_head', 'instructor', 'viewer')),
      theme_pref TEXT NOT NULL DEFAULT 'light' CHECK(theme_pref IN ('light', 'dark')),
      token_version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      deleted_at TEXT NULL
    );

    -- 2. institution_settings
    CREATE TABLE IF NOT EXISTS institution_settings (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      institution_name TEXT NOT NULL DEFAULT 'Biga Meslek Yüksekokulu',
      university_name TEXT NOT NULL DEFAULT 'Çanakkale Onsekiz Mart Üniversitesi',
      logo_mode TEXT NOT NULL DEFAULT 'redesigned' CHECK(logo_mode IN ('redesigned', 'original')),
      custom_logo_light TEXT NULL,
      custom_logo_dark TEXT NULL,
      custom_logo_print TEXT NULL,
      show_studio_credit_in_docs INTEGER NOT NULL DEFAULT 0,
      default_doc_theme TEXT NOT NULL DEFAULT 'corporate' CHECK(default_doc_theme IN ('corporate', 'odak', 'mono')),
      default_rules_text TEXT NOT NULL DEFAULT '',
      signatories_json TEXT NOT NULL DEFAULT '[]',
      max_exams_per_day_soft INTEGER NOT NULL DEFAULT 2,
      min_rest_minutes INTEGER NOT NULL DEFAULT 15,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 3. audit_logs
    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NULL,
      user_name TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NULL,
      summary TEXT NOT NULL,
      diff_json TEXT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 4. departments
    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      code TEXT NOT NULL,
      color_hex TEXT NOT NULL DEFAULT '#2563EB',
      head_instructor_id INTEGER NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      deleted_at TEXT NULL
    );

    -- 5. programs
    CREATE TABLE IF NOT EXISTS programs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      code TEXT NOT NULL,
      grade_level INTEGER NOT NULL DEFAULT 1 CHECK(grade_level BETWEEN 1 AND 4),
      education_type TEXT NOT NULL DEFAULT 'NO' CHECK(education_type IN ('NO', 'IO')),
      student_count INTEGER NOT NULL DEFAULT 30,
      deleted_at TEXT NULL
    );

    -- 6. instructors
    CREATE TABLE IF NOT EXISTS instructors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL DEFAULT 'Öğr. Gör.',
      full_name TEXT NOT NULL,
      department_id INTEGER NULL REFERENCES departments(id) ON DELETE SET NULL,
      email TEXT NULL,
      phone TEXT NULL,
      can_invigilate INTEGER NOT NULL DEFAULT 1,
      exempt_reason TEXT NULL,
      max_daily_tasks INTEGER NOT NULL DEFAULT 2,
      availability_token TEXT NOT NULL UNIQUE,
      availability_locked INTEGER NOT NULL DEFAULT 0,
      notes TEXT NULL,
      deleted_at TEXT NULL
    );

    -- 7. instructor_unavailability
    CREATE TABLE IF NOT EXISTS instructor_unavailability (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      instructor_id INTEGER NOT NULL REFERENCES instructors(id) ON DELETE CASCADE,
      term_id INTEGER NULL,
      day_of_week INTEGER NULL,
      exam_date TEXT NULL,
      session_label TEXT NOT NULL,
      reason TEXT NULL
    );

    -- 8. common_course_groups
    CREATE TABLE IF NOT EXISTS common_course_groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      code TEXT NOT NULL,
      color_hex TEXT NOT NULL DEFAULT '#2563EB',
      deleted_at TEXT NULL
    );

    -- 9. courses
    CREATE TABLE IF NOT EXISTS courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      program_id INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
      instructor_ids_json TEXT NOT NULL DEFAULT '[]',
      student_count INTEGER NOT NULL DEFAULT 30,
      exam_duration_min INTEGER NOT NULL DEFAULT 60,
      exam_type TEXT NOT NULL DEFAULT 'written' CHECK(exam_type IN ('written', 'practical', 'project', 'oral', 'jury')),
      common_group_id INTEGER NULL REFERENCES common_course_groups(id) ON DELETE SET NULL,
      rule_tags_json TEXT NOT NULL DEFAULT '[]',
      required_room_tags_json TEXT NOT NULL DEFAULT '[]',
      notes TEXT NULL,
      semester_label TEXT NULL,
      deleted_at TEXT NULL
    );

    -- 10. rooms
    CREATE TABLE IF NOT EXISTS rooms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      building TEXT NOT NULL DEFAULT 'Ana Bina',
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      room_type TEXT NOT NULL DEFAULT 'classroom' CHECK(room_type IN ('classroom', 'amphitheater', 'computer_lab', 'drawing_lab', 'workshop')),
      normal_capacity INTEGER NOT NULL DEFAULT 40,
      exam_capacity INTEGER NOT NULL DEFAULT 24,
      features_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'maintenance', 'closed')),
      rows_count INTEGER NOT NULL DEFAULT 6,
      cols_count INTEGER NOT NULL DEFAULT 4,
      notes TEXT NULL,
      deleted_at TEXT NULL
    );

    -- 11. exam_terms
    CREATE TABLE IF NOT EXISTS exam_terms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      academic_year TEXT NOT NULL,
      semester TEXT NOT NULL CHECK(semester IN ('Güz', 'Bahar', 'Yaz')),
      exam_kind TEXT NOT NULL CHECK(exam_kind IN ('Vize', 'Final', 'Bütünleme', 'Mazeret')),
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      excluded_dates_json TEXT NOT NULL DEFAULT '[]',
      session_times_json TEXT NOT NULL DEFAULT '["09:00","10:30","13:30","15:00"]',
      break_minutes INTEGER NOT NULL DEFAULT 15,
      is_active INTEGER NOT NULL DEFAULT 0,
      parent_term_id INTEGER NULL REFERENCES exam_terms(id) ON DELETE SET NULL,
      deleted_at TEXT NULL
    );

    -- 12. schedule_drafts
    CREATE TABLE IF NOT EXISTS schedule_drafts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      term_id INTEGER NOT NULL REFERENCES exam_terms(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      version_label TEXT NOT NULL DEFAULT 'v1.0',
      status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'published')),
      published_at TEXT NULL,
      public_code TEXT NOT NULL UNIQUE,
      created_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      deleted_at TEXT NULL
    );

    -- 13. exams
    CREATE TABLE IF NOT EXISTS exams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      draft_id INTEGER NOT NULL REFERENCES schedule_drafts(id) ON DELETE CASCADE,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      common_group_id INTEGER NULL REFERENCES common_course_groups(id) ON DELETE SET NULL,
      exam_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      duration_min INTEGER NOT NULL DEFAULT 60,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      is_modified INTEGER NOT NULL DEFAULT 0,
      previous_snapshot_json TEXT NULL,
      note TEXT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 14. exam_room_allocations
    CREATE TABLE IF NOT EXISTS exam_room_allocations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      allocated_count INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    -- 15. exam_invigilators
    CREATE TABLE IF NOT EXISTS exam_invigilators (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      room_id INTEGER NULL REFERENCES rooms(id) ON DELETE SET NULL,
      instructor_id INTEGER NOT NULL REFERENCES instructors(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'primary' CHECK(role IN ('primary', 'assistant', 'jury'))
    );

    -- 16. students
    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_no TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      surname TEXT NOT NULL,
      program_id INTEGER NULL REFERENCES programs(id) ON DELETE SET NULL,
      deleted_at TEXT NULL
    );

    -- 17. course_enrollments
    CREATE TABLE IF NOT EXISTS course_enrollments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      UNIQUE(course_id, student_id)
    );

    -- 18. exam_paper_tracking
    CREATE TABLE IF NOT EXISTS exam_paper_tracking (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      term_id INTEGER NOT NULL REFERENCES exam_terms(id) ON DELETE CASCADE,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      questions_ready INTEGER NOT NULL DEFAULT 0,
      envelope_delivered INTEGER NOT NULL DEFAULT 0,
      exam_held INTEGER NOT NULL DEFAULT 0,
      graded INTEGER NOT NULL DEFAULT 0,
      obs_entered INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(term_id, course_id)
    );

    -- 19. archived_files
    CREATE TABLE IF NOT EXISTS archived_files (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      term_id INTEGER NULL REFERENCES exam_terms(id) ON DELETE SET NULL,
      category TEXT NOT NULL DEFAULT 'genel',
      title TEXT NOT NULL,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL DEFAULT 0,
      stored_path TEXT NOT NULL,
      uploaded_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      deleted_at TEXT NULL
    );

    -- 20. weekly_schedule_items
    CREATE TABLE IF NOT EXISTS weekly_schedule_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      term_id INTEGER NOT NULL REFERENCES exam_terms(id) ON DELETE CASCADE,
      program_id INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      instructor_id INTEGER NULL REFERENCES instructors(id) ON DELETE SET NULL,
      room_id INTEGER NULL REFERENCES rooms(id) ON DELETE SET NULL,
      day_of_week INTEGER NOT NULL CHECK(day_of_week BETWEEN 1 AND 7),
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      deleted_at TEXT NULL
    );

    -- Helpful indexes
    CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_programs_dept ON programs(department_id);
    CREATE INDEX IF NOT EXISTS idx_courses_program ON courses(program_id);
    CREATE INDEX IF NOT EXISTS idx_exams_draft ON exams(draft_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_exams_draft_course ON exams(draft_id, course_id);
    CREATE INDEX IF NOT EXISTS idx_exams_date_time ON exams(exam_date, start_time);
    CREATE INDEX IF NOT EXISTS idx_exam_rooms_exam ON exam_room_allocations(exam_id);
    CREATE INDEX IF NOT EXISTS idx_exam_invig_exam ON exam_invigilators(exam_id);
  `);

  // Safe additive migration for existing databases missing token_version
  const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  if (!userCols.some((c) => c.name === 'token_version')) {
    db.exec('ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1');
  }

  // Safe partial unique indexes for active records (skipped gracefully if legacy duplicates exist)
  const uniqueIndexes = [
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_departments_code_active ON departments(code) WHERE deleted_at IS NULL',
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_programs_code_active ON programs(code) WHERE deleted_at IS NULL',
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_rooms_code_active ON rooms(code) WHERE deleted_at IS NULL',
  ];
  for (const sql of uniqueIndexes) {
    try {
      db.exec(sql);
    } catch {
      // keep running on legacy DBs that may already contain duplicate codes
    }
  }

  // Ensure singleton institution_settings row exists
  const existing = db.prepare('SELECT id FROM institution_settings WHERE id = 1').get();
  if (!existing) {
    db.prepare(`
      INSERT INTO institution_settings (
        id, institution_name, university_name, logo_mode,
        show_studio_credit_in_docs, default_doc_theme,
        default_rules_text, signatories_json,
        max_exams_per_day_soft, min_rest_minutes
      ) VALUES (1, ?, ?, 'redesigned', 0, 'corporate', ?, ?, 2, 15)
    `).run(
      'Biga Meslek Yüksekokulu',
      'Çanakkale Onsekiz Mart Üniversitesi',
      DEFAULT_INSTITUTION_RULES,
      JSON.stringify(DEFAULT_SIGNATORIES)
    );
  }
}
