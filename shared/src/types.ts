import type {
  DocTheme,
  DraftStatus,
  EducationType,
  ExamKind,
  ExamType,
  LogoMode,
  RoomStatus,
  RoomType,
  SemesterName,
  ThemePref,
  UserRole,
} from './constants.js';

export interface UserDTO {
  id: number;
  full_name: string;
  title: string | null;
  department_id: number | null;
  email_or_username: string;
  role: UserRole;
  theme_pref: ThemePref;
  created_at: string;
}

export interface Signatory {
  role: string;
  title: string;
  name: string;
}

export interface InstitutionSettingsDTO {
  id: number;
  institution_name: string;
  university_name: string;
  logo_mode: LogoMode;
  custom_logo_light: string | null;
  custom_logo_dark: string | null;
  custom_logo_print: string | null;
  show_studio_credit_in_docs: boolean;
  default_doc_theme: DocTheme;
  default_rules_text: string;
  signatories: Signatory[];
  max_exams_per_day_soft: number;
  min_rest_minutes: number;
  updated_at: string;
}

export interface ExamTermDTO {
  id: number;
  academic_year: string;
  semester: SemesterName;
  exam_kind: ExamKind;
  start_date: string;
  end_date: string;
  excluded_dates: string[];
  session_times: string[];
  break_minutes: number;
  is_active: boolean;
  parent_term_id: number | null;
}

export interface DashboardSummaryDTO {
  departmentsCount: number;
  programsCount: number;
  instructorsCount: number;
  coursesCount: number;
  roomsCount: number;
  activeTerm: ExamTermDTO | null;
  activeDraft: {
    id: number;
    name: string;
    version_label: string;
    status: DraftStatus;
    public_code: string;
    scheduledExamsCount: number;
  } | null;
  conflictsCount: number;
  warningsCount: number;
  isEmptyWorkspace: boolean;
  recentLogs: AuditLogDTO[];
}

export interface ChecklistItemDTO {
  id: string;
  title: string;
  description: string;
  completed: boolean;
  route: string;
  countLabel: string;
}

export interface AuditLogDTO {
  id: number;
  user_id: number | null;
  user_name: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string;
  created_at: string;
}

export interface DepartmentDTO {
  id: number;
  name: string;
  code: string;
  color_hex: string;
  head_instructor_id: number | null;
  sort_order: number;
}

export interface ProgramDTO {
  id: number;
  department_id: number;
  name: string;
  code: string;
  grade_level: number;
  education_type: EducationType;
  student_count: number;
}

export interface InstructorDTO {
  id: number;
  title: string;
  full_name: string;
  department_id: number | null;
  email: string | null;
  phone: string | null;
  can_invigilate: boolean;
  exempt_reason: string | null;
  max_daily_tasks: number;
  availability_token: string;
  availability_locked: boolean;
  notes: string | null;
}

export interface InstructorUnavailabilityDTO {
  id: number;
  instructor_id: number;
  term_id: number | null;
  day_of_week: number | null;
  exam_date: string | null;
  session_label: string;
  reason: string | null;
}

export interface CommonCourseGroupDTO {
  id: number;
  name: string;
  code: string;
  color_hex: string;
}

export interface RoomDTO {
  id: number;
  building: string;
  code: string;
  name: string;
  room_type: RoomType;
  normal_capacity: number;
  exam_capacity: number;
  features: string[];
  status: RoomStatus;
  rows_count: number;
  cols_count: number;
  notes: string | null;
}

export interface CourseDTO {
  id: number;
  code: string;
  name: string;
  program_id: number;
  instructor_ids: number[];
  student_count: number;
  exam_duration_min: number;
  exam_type: ExamType;
  common_group_id: number | null;
  rule_tags: string[];
  required_room_tags: string[];
  notes: string | null;
  semester_label: string | null;
}

export type TrashEntityType =
  | 'departments'
  | 'programs'
  | 'instructors'
  | 'common_course_groups'
  | 'courses'
  | 'rooms'
  | 'exam_terms';

export interface TrashItemDTO {
  entity_type: TrashEntityType;
  entity_label: string;
  id: number;
  title: string;
  subtitle: string;
  deleted_at: string;
}

export interface GlobalSearchResultDTO {
  type: 'department' | 'program' | 'instructor' | 'course' | 'room';
  id: number;
  title: string;
  subtitle: string;
  route: string;
}
