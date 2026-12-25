import type { RoomType } from './constants.js';
import type {
  CourseDTO,
  ExamTermDTO,
  InstructorDTO,
  InstructorUnavailabilityDTO,
  ProgramDTO,
  RoomDTO,
} from './types.js';

export type IssueSeverity = 'critical' | 'warning';

export type ValidationRuleCode =
  | 'CLASS_CONFLICT'
  | 'ROOM_CONFLICT'
  | 'INSTRUCTOR_CONFLICT'
  | 'CAPACITY_OVERFLOW'
  | 'DAILY_EXAM_LOAD'
  | 'INSTRUCTOR_UNAVAILABLE'
  | 'INSTRUCTOR_DAILY_LIMIT'
  | 'BREAK_VIOLATION'
  | 'ROOM_TAG_MISMATCH';

export interface RoomAllocationInput {
  room_id: number;
  allocated_count: number;
  sort_order?: number;
}

export interface InvigilatorAssignmentInput {
  room_id: number | null;
  instructor_id: number;
  role: 'primary' | 'assistant' | 'jury';
}

export interface ScheduledExamInput {
  id: number;
  course_id: number;
  common_group_id: number | null;
  exam_date: string; // YYYY-MM-DD
  start_time: string; // HH:MM
  duration_min: number;
  is_pinned: boolean;
  rooms: RoomAllocationInput[];
  invigilators: InvigilatorAssignmentInput[];
}

export interface SchedulerConfig {
  maxExamsPerDaySoft: number; // default 2 (3+ triggers warning)
  minRestMinutes: number; // default 15
}

export interface SchedulerContext {
  term: ExamTermDTO;
  programs: ProgramDTO[];
  courses: CourseDTO[];
  rooms: RoomDTO[];
  instructors: InstructorDTO[];
  unavailability: InstructorUnavailabilityDTO[];
  exams: ScheduledExamInput[];
  config?: Partial<SchedulerConfig>;
}

export interface ValidationIssue {
  code: ValidationRuleCode;
  severity: IssueSeverity;
  examIds: number[];
  message: string;
}

export interface ScheduleValidationReport {
  issues: ValidationIssue[];
  criticalCount: number;
  warningCount: number;
  qualityScore: number; // 0-100
  scheduledCount: number;
  unscheduledCourseIds: number[];
  examStatusMap: Record<number, 'green' | 'amber' | 'red'>;
}

export interface SlotSuggestion {
  exam_date: string;
  start_time: string;
  status: 'green' | 'amber' | 'red';
  score: number;
  suggestedRooms: RoomAllocationInput[];
  reasons: string[];
}

export interface UnplacedCourse {
  course_id: number;
  course_code: string;
  course_name: string;
  reason: string;
}

export interface AutoDistributeResult {
  exams: ScheduledExamInput[];
  placedCount: number;
  unplaced: UnplacedCourse[];
  report: ScheduleValidationReport;
}

export interface InstructorLoadSummary {
  instructor_id: number;
  total: number;
  morning: number;
  afternoon: number;
  weekStart: number; // Mon-Wed
  weekEnd: number; // Thu-Sun
  dailyCounts: Record<string, number>;
  exceededDailyLimit: boolean;
}

export interface AutoInvigilatorResult {
  exams: ScheduledExamInput[];
  assignedCount: number;
  unfilledSlots: Array<{ exam_id: number; room_id: number | null; reason: string }>;
  loads: InstructorLoadSummary[];
}

// ============================================================================
// Pure Time & Date Utilities
// ============================================================================

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function intervalsOverlap(
  startA: number,
  durA: number,
  startB: number,
  durB: number
): boolean {
  const endA = startA + durA;
  const endB = startB + durB;
  return startA < endB && startB < endA;
}

export function gapMinutesBetween(
  startA: number,
  durA: number,
  startB: number,
  durB: number
): number {
  const endA = startA + durA;
  const endB = startB + durB;
  if (intervalsOverlap(startA, durA, startB, durB)) return -1;
  return startA >= endB ? startA - endB : startB - endA;
}

/** ISO day of week: 1 = Monday ... 7 = Sunday */
export function getIsoDayOfWeek(isoDate: string): number {
  const d = new Date(`${isoDate}T12:00:00Z`);
  const day = d.getUTCDay();
  return day === 0 ? 7 : day;
}

export function getActiveExamDates(term: ExamTermDTO): string[] {
  const excluded = new Set(term.excluded_dates || []);
  const dates: string[] = [];
  if (!term.start_date || !term.end_date || term.end_date < term.start_date) return dates;

  const cur = new Date(`${term.start_date}T12:00:00Z`);
  const last = new Date(`${term.end_date}T12:00:00Z`);
  let guard = 0;
  while (cur <= last && guard < 120) {
    const iso = cur.toISOString().slice(0, 10);
    if (!excluded.has(iso)) {
      dates.push(iso);
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
    guard++;
  }
  return dates;
}

// ============================================================================
// Room Tag Matching & Multi-Room Splitting
// ============================================================================

const ROOM_TYPE_TAG_MAP: Record<RoomType, string[]> = {
  classroom: ['derslik'],
  amphitheater: ['amfi'],
  computer_lab: ['bilgisayar', 'bilgisayar labı', 'computer_lab'],
  drawing_lab: ['çizim masası', 'çizim salonu', 'drawing_lab'],
  workshop: ['atölye', 'workshop'],
};

export function roomMatchesTag(room: RoomDTO, tag: string): boolean {
  const norm = tag.trim().toLocaleLowerCase('tr-TR');
  if (!norm) return true;

  const typeTags = ROOM_TYPE_TAG_MAP[room.room_type] || [];
  if (typeTags.some((t) => t === norm || norm.includes(t) || t.includes(norm))) {
    return true;
  }
  return (room.features || []).some((f) => {
    const fn = f.trim().toLocaleLowerCase('tr-TR');
    return fn === norm || fn.includes(norm) || norm.includes(fn);
  });
}

export function roomMatchesAllTags(room: RoomDTO, requiredTags: string[]): boolean {
  if (!requiredTags || requiredTags.length === 0) return true;
  return requiredTags.every((t) => roomMatchesTag(room, t));
}

export function allocateRoomsForCourse(
  studentCount: number,
  requiredTags: string[],
  allRooms: RoomDTO[],
  occupiedRoomIds: Set<number>
): { allocations: RoomAllocationInput[]; shortfall: number; tagMismatch: boolean } {
  const activeFree = allRooms
    .filter((r) => r.status === 'active' && !occupiedRoomIds.has(r.id))
    .sort((a, b) => {
      const aMatch = roomMatchesAllTags(a, requiredTags) ? 0 : 1;
      const bMatch = roomMatchesAllTags(b, requiredTags) ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      // Prefer smallest single room that fits; otherwise largest rooms first
      const aFits = a.exam_capacity >= studentCount ? 0 : 1;
      const bFits = b.exam_capacity >= studentCount ? 0 : 1;
      if (aFits !== bFits) return aFits - bFits;
      if (aFits === 0) return a.exam_capacity - b.exam_capacity;
      return b.exam_capacity - a.exam_capacity;
    });

  if (activeFree.length === 0) {
    return { allocations: [], shortfall: studentCount, tagMismatch: requiredTags.length > 0 };
  }

  // Check if a single room fits cleanly
  const singleFit = activeFree.find((r) => r.exam_capacity >= studentCount);
  if (singleFit) {
    return {
      allocations: [{ room_id: singleFit.id, allocated_count: studentCount, sort_order: 0 }],
      shortfall: 0,
      tagMismatch: !roomMatchesAllTags(singleFit, requiredTags),
    };
  }

  // Multi-room split: pick matching rooms first, then largest available until covered
  const picked: RoomDTO[] = [];
  let capacitySum = 0;
  for (const r of activeFree) {
    picked.push(r);
    capacitySum += r.exam_capacity;
    if (capacitySum >= studentCount) break;
  }

  if (capacitySum < studentCount) {
    return {
      allocations: picked.map((r, idx) => ({
        room_id: r.id,
        allocated_count: r.exam_capacity,
        sort_order: idx,
      })),
      shortfall: studentCount - capacitySum,
      tagMismatch: picked.some((r) => !roomMatchesAllTags(r, requiredTags)),
    };
  }

  // Distribute students cleanly & proportionally (respecting each room's exam_capacity)
  let remaining = studentCount;
  const allocations: RoomAllocationInput[] = [];
  const totalPickedCap = picked.reduce((acc, r) => acc + r.exam_capacity, 0);

  picked.forEach((r, idx) => {
    if (idx === picked.length - 1) {
      allocations.push({
        room_id: r.id,
        allocated_count: Math.min(r.exam_capacity, Math.max(0, remaining)),
        sort_order: idx,
      });
      remaining = 0;
    } else {
      const proportional = Math.round((r.exam_capacity / totalPickedCap) * studentCount);
      const count = Math.min(r.exam_capacity, remaining, Math.max(1, proportional));
      allocations.push({ room_id: r.id, allocated_count: count, sort_order: idx });
      remaining -= count;
    }
  });

  // Safety adjustment if rounding left remainder
  for (let i = 0; i < allocations.length && remaining > 0; i++) {
    const cap = picked[i].exam_capacity;
    const add = Math.min(remaining, cap - allocations[i].allocated_count);
    allocations[i].allocated_count += add;
    remaining -= add;
  }

  return {
    allocations,
    shortfall: remaining,
    tagMismatch: picked.some((r) => !roomMatchesAllTags(r, requiredTags)),
  };
}

// ============================================================================
// Unavailability Check
// ============================================================================

export function isInstructorUnavailableAt(
  instructorId: number,
  examDate: string,
  startTime: string,
  unavailability: InstructorUnavailabilityDTO[],
  durationMin = 60
): boolean {
  const dow = getIsoDayOfWeek(examDate);
  const startMin = timeToMinutes(startTime);
  return unavailability.some((u) => {
    if (u.instructor_id !== instructorId) return false;
    const matchesDay = u.exam_date ? u.exam_date === examDate : u.day_of_week === dow;
    if (!matchesDay) return false;
    if (u.session_label === 'ALL' || u.session_label === startTime) return true;
    if (/^\d{2}:\d{2}$/.test(u.session_label)) {
      return intervalsOverlap(startMin, durationMin, timeToMinutes(u.session_label), 60);
    }
    return false;
  });
}

// ============================================================================
// 1. Validate Schedule (4 Critical + 4 Soft Warning Rules)
// ============================================================================

export function validateSchedule(ctx: SchedulerContext): ScheduleValidationReport {
  const maxExamsPerDaySoft = ctx.config?.maxExamsPerDaySoft ?? 2;
  const minRestMinutes = ctx.config?.minRestMinutes ?? ctx.term.break_minutes ?? 15;

  const courseMap = new Map(ctx.courses.map((c) => [c.id, c]));
  const roomMap = new Map(ctx.rooms.map((r) => [r.id, r]));
  const instructorMap = new Map(ctx.instructors.map((i) => [i.id, i]));
  const programMap = new Map(ctx.programs.map((p) => [p.id, p]));

  const issues: ValidationIssue[] = [];
  const examStatusMap: Record<number, 'green' | 'amber' | 'red'> = {};
  for (const ex of ctx.exams) {
    examStatusMap[ex.id] = 'green';
  }

  const addIssue = (issue: ValidationIssue) => {
    issues.push(issue);
    for (const id of issue.examIds) {
      if (issue.severity === 'critical') {
        examStatusMap[id] = 'red';
      } else if (examStatusMap[id] !== 'red') {
        examStatusMap[id] = 'amber';
      }
    }
  };

  // Helper: all instructors involved in an exam (assigned invigilators + course owners)
  const getExamInstructorIds = (ex: ScheduledExamInput): number[] => {
    const course = courseMap.get(ex.course_id);
    const ids = new Set<number>();
    if (course) {
      for (const id of course.instructor_ids) ids.add(id);
    }
    for (const inv of ex.invigilators) ids.add(inv.instructor_id);
    return Array.from(ids);
  };

  // Per-exam checks: (4) Capacity Overflow, (6a) Instructor Unavailability, (8) Room Tag Mismatch
  for (const ex of ctx.exams) {
    const course = courseMap.get(ex.course_id);
    if (!course) continue;

    // Rule 4 (Critical): Student count > total exam_capacity OR per-room overflow / inactive room
    const seenRoomIds = new Set<number>();
    let totalRoomCap = 0;
    let totalAllocated = 0;
    let perRoomOverflowMsg: string | null = null;
    let inactiveRoomMsg: string | null = null;

    for (const alloc of ex.rooms) {
      const rm = roomMap.get(alloc.room_id);
      if (!rm) continue;
      if (rm.status !== 'active') {
        inactiveRoomMsg = `${course.code} sınavına atanan ${rm.code} salonu şu an aktif değil (${rm.status}).`;
        continue;
      }
      if (!seenRoomIds.has(alloc.room_id)) {
        seenRoomIds.add(alloc.room_id);
        totalRoomCap += rm.exam_capacity;
      }
      totalAllocated += alloc.allocated_count;
      if (alloc.allocated_count > rm.exam_capacity) {
        perRoomOverflowMsg = `${course.code} için ${rm.code} salonuna (${rm.exam_capacity} kapasite) ${alloc.allocated_count} öğrenci atanmış.`;
      }
    }

    if (inactiveRoomMsg) {
      addIssue({
        code: 'CAPACITY_OVERFLOW',
        severity: 'critical',
        examIds: [ex.id],
        message: inactiveRoomMsg,
      });
    }

    if (perRoomOverflowMsg) {
      addIssue({
        code: 'CAPACITY_OVERFLOW',
        severity: 'critical',
        examIds: [ex.id],
        message: perRoomOverflowMsg,
      });
    } else if (ex.rooms.length === 0 || course.student_count > totalRoomCap) {
      addIssue({
        code: 'CAPACITY_OVERFLOW',
        severity: 'critical',
        examIds: [ex.id],
        message: `${course.code} (${course.student_count} öğrenci) için atanan salon kapasitesi yetersiz (${totalRoomCap}).`,
      });
    } else if (totalAllocated > 0 && totalAllocated < course.student_count) {
      addIssue({
        code: 'CAPACITY_OVERFLOW',
        severity: 'warning',
        examIds: [ex.id],
        message: `${course.code} dersinde ${course.student_count} öğrenciden yalnızca ${totalAllocated} kişi salonlara dağıtılmış.`,
      });
    }

    // Rule 8 (Warning): Required room tags vs assigned rooms
    if (course.required_room_tags.length > 0 && ex.rooms.length > 0) {
      const assignedRooms = ex.rooms
        .map((a) => roomMap.get(a.room_id))
        .filter((r): r is RoomDTO => Boolean(r));
      const anyMismatch = assignedRooms.some((r) => !roomMatchesAllTags(r, course.required_room_tags));
      if (anyMismatch) {
        addIssue({
          code: 'ROOM_TAG_MISMATCH',
          severity: 'warning',
          examIds: [ex.id],
          message: `${course.code} dersi [${course.required_room_tags.join(', ')}] donanımı gerektiriyor; atanan salon uyumsuz.`,
        });
      }
    }

    // Rule 6a (Warning): Instructor unavailability
    for (const instId of getExamInstructorIds(ex)) {
      if (isInstructorUnavailableAt(instId, ex.exam_date, ex.start_time, ctx.unavailability, ex.duration_min)) {
        const inst = instructorMap.get(instId);
        addIssue({
          code: 'INSTRUCTOR_UNAVAILABLE',
          severity: 'warning',
          examIds: [ex.id],
          message: `${inst ? `${inst.title} ${inst.full_name}` : `Hoca #${instId}`} ${ex.exam_date} ${ex.start_time} seansında uygun değil.`,
        });
      }
    }
  }

  // Pairwise same-day checks: (1) Class conflict, (2) Room conflict, (3) Instructor conflict, (7) Break violation
  for (let i = 0; i < ctx.exams.length; i++) {
    const a = ctx.exams[i];
    const courseA = courseMap.get(a.course_id);
    if (!courseA) continue;
    const startA = timeToMinutes(a.start_time);
    const instA = getExamInstructorIds(a);
    const roomsA = new Set(a.rooms.map((r) => r.room_id));

    for (let j = i + 1; j < ctx.exams.length; j++) {
      const b = ctx.exams[j];
      if (a.exam_date !== b.exam_date) continue;
      const courseB = courseMap.get(b.course_id);
      if (!courseB) continue;

      const startB = timeToMinutes(b.start_time);
      const overlaps = intervalsOverlap(startA, a.duration_min, startB, b.duration_min);
      const sameCommonGroup =
        a.common_group_id !== null &&
        b.common_group_id !== null &&
        a.common_group_id === b.common_group_id;

      if (overlaps) {
        // Rule 1 (Critical): Same class/program conflict (except common course group)
        if (courseA.program_id === courseB.program_id && !sameCommonGroup) {
          const prog = programMap.get(courseA.program_id);
          addIssue({
            code: 'CLASS_CONFLICT',
            severity: 'critical',
            examIds: [a.id, b.id],
            message: `${prog ? prog.name : `Program #${courseA.program_id}`} sınıfında aynı saatte çakışma: ${courseA.code} ve ${courseB.code}.`,
          });
        }

        // Rule 2 (Critical): Room conflict
        for (const rb of b.rooms) {
          if (roomsA.has(rb.room_id)) {
            const rm = roomMap.get(rb.room_id);
            addIssue({
              code: 'ROOM_CONFLICT',
              severity: 'critical',
              examIds: [a.id, b.id],
              message: `${rm ? rm.code : `Salon #${rb.room_id}`} salonunda çakışma: ${courseA.code} ve ${courseB.code} (${a.exam_date} ${a.start_time}).`,
            });
          }
        }

        // Rule 3 (Critical): Instructor conflict
        const instB = getExamInstructorIds(b);
        for (const id of instA) {
          if (instB.includes(id)) {
            const inst = instructorMap.get(id);
            addIssue({
              code: 'INSTRUCTOR_CONFLICT',
              severity: 'critical',
              examIds: [a.id, b.id],
              message: `${inst ? `${inst.title} ${inst.full_name}` : `Hoca #${id}`} aynı saatte iki sınavda görevli: ${courseA.code} ve ${courseB.code}.`,
            });
          }
        }
      } else if (minRestMinutes > 0) {
        // Rule 7 (Warning): Break duration violation for same program or same instructor
        const gap = gapMinutesBetween(startA, a.duration_min, startB, b.duration_min);
        if (gap >= 0 && gap < minRestMinutes) {
          if (courseA.program_id === courseB.program_id) {
            const prog = programMap.get(courseA.program_id);
            addIssue({
              code: 'BREAK_VIOLATION',
              severity: 'warning',
              examIds: [a.id, b.id],
              message: `${prog ? prog.code : 'Sınıf'} için ${courseA.code} ve ${courseB.code} arasındaki mola (${gap} dk) minimum ${minRestMinutes} dk sınırının altında.`,
            });
          }
          const instB = getExamInstructorIds(b);
          const sharedInst = instA.find((id) => instB.includes(id));
          if (sharedInst !== undefined) {
            const inst = instructorMap.get(sharedInst);
            addIssue({
              code: 'BREAK_VIOLATION',
              severity: 'warning',
              examIds: [a.id, b.id],
              message: `${inst ? inst.full_name : `Hoca #${sharedInst}`} için ardışık sınav molası (${gap} dk) minimum ${minRestMinutes} dk sınırının altında.`,
            });
          }
        }
      }
    }
  }

  // Rule 5 (Warning): Same program having > maxExamsPerDaySoft (default 3+) exams on the same day
  const progDayMap = new Map<string, number[]>();
  for (const ex of ctx.exams) {
    const course = courseMap.get(ex.course_id);
    if (!course) continue;
    const key = `${course.program_id}|${ex.exam_date}`;
    const arr = progDayMap.get(key) || [];
    arr.push(ex.id);
    progDayMap.set(key, arr);
  }
  for (const [key, examIds] of progDayMap.entries()) {
    if (examIds.length > maxExamsPerDaySoft) {
      const [progIdStr, date] = key.split('|');
      const prog = programMap.get(Number(progIdStr));
      addIssue({
        code: 'DAILY_EXAM_LOAD',
        severity: 'warning',
        examIds,
        message: `${prog ? prog.name : `Program #${progIdStr}`} için ${date} tarihinde ${examIds.length} sınav bulunuyor (önerilen en fazla ${maxExamsPerDaySoft}).`,
      });
    }
  }

  // Rule 6b (Warning): Instructor exceeding max_daily_tasks
  const instDayMap = new Map<string, number[]>();
  for (const ex of ctx.exams) {
    for (const instId of getExamInstructorIds(ex)) {
      const key = `${instId}|${ex.exam_date}`;
      const arr = instDayMap.get(key) || [];
      arr.push(ex.id);
      instDayMap.set(key, arr);
    }
  }
  for (const [key, examIds] of instDayMap.entries()) {
    const [instIdStr, date] = key.split('|');
    const inst = instructorMap.get(Number(instIdStr));
    if (inst && examIds.length > inst.max_daily_tasks) {
      addIssue({
        code: 'INSTRUCTOR_DAILY_LIMIT',
        severity: 'warning',
        examIds,
        message: `${inst.title} ${inst.full_name} için ${date} tarihinde ${examIds.length} görev bulunuyor (günlük sınır: ${inst.max_daily_tasks}).`,
      });
    }
  }

  const scheduledCourseIds = new Set(ctx.exams.map((e) => e.course_id));
  const unscheduledCourseIds = ctx.courses
    .filter((c) => !scheduledCourseIds.has(c.id))
    .map((c) => c.id);

  const criticalCount = issues.filter((i) => i.severity === 'critical').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const qualityScore = Math.max(
    0,
    Math.min(100, 100 - criticalCount * 20 - warningCount * 5 - unscheduledCourseIds.length * 3)
  );

  return {
    issues,
    criticalCount,
    warningCount,
    qualityScore,
    scheduledCount: ctx.exams.length,
    unscheduledCourseIds,
    examStatusMap,
  };
}

// ============================================================================
// 2. Evaluate Live Drop Placement & Suggest Empty Slots
// ============================================================================

export function evaluatePlacement(
  ctx: SchedulerContext,
  courseId: number,
  examDate: string,
  startTime: string,
  existingExamId?: number
): SlotSuggestion {
  const course = ctx.courses.find((c) => c.id === courseId);
  if (!course) {
    return {
      exam_date: examDate,
      start_time: startTime,
      status: 'red',
      score: -1000,
      suggestedRooms: [],
      reasons: ['Ders bulunamadı.'],
    };
  }

  const otherExams = ctx.exams.filter((e) => e.id !== existingExamId && e.course_id !== courseId);
  const startMin = timeToMinutes(startTime);

  // Determine occupied rooms at this time window
  const occupiedRooms = new Set<number>();
  for (const ex of otherExams) {
    if (ex.exam_date !== examDate) continue;
    if (intervalsOverlap(startMin, course.exam_duration_min, timeToMinutes(ex.start_time), ex.duration_min)) {
      for (const r of ex.rooms) occupiedRooms.add(r.room_id);
    }
  }

  const roomAlloc = allocateRoomsForCourse(
    course.student_count,
    course.required_room_tags,
    ctx.rooms,
    occupiedRooms
  );

  const tempId = existingExamId ?? -99999;
  const candidateExam: ScheduledExamInput = {
    id: tempId,
    course_id: course.id,
    common_group_id: course.common_group_id,
    exam_date: examDate,
    start_time: startTime,
    duration_min: course.exam_duration_min,
    is_pinned: false,
    rooms: roomAlloc.allocations,
    invigilators: [],
  };

  const report = validateSchedule({
    ...ctx,
    exams: [...otherExams, candidateExam],
  });

  const relevantIssues = report.issues.filter((i) => i.examIds.includes(tempId));
  const crit = relevantIssues.filter((i) => i.severity === 'critical');
  const warn = relevantIssues.filter((i) => i.severity === 'warning');

  const status: 'green' | 'amber' | 'red' = crit.length > 0 ? 'red' : warn.length > 0 ? 'amber' : 'green';
  // Prefer fewer rooms (single room over split) and balanced days
  const splitPenalty = Math.max(0, roomAlloc.allocations.length - 1) * 3;
  const score = 100 - crit.length * 100 - warn.length * 15 - splitPenalty;

  return {
    exam_date: examDate,
    start_time: startTime,
    status,
    score,
    suggestedRooms: roomAlloc.allocations,
    reasons: relevantIssues.map((i) => i.message),
  };
}

export function suggestSlotsForCourse(
  ctx: SchedulerContext,
  courseId: number,
  limit = 8,
  existingExamId?: number
): SlotSuggestion[] {
  const dates = getActiveExamDates(ctx.term);
  const sessions = ctx.term.session_times || [];
  const suggestions: SlotSuggestion[] = [];

  for (const d of dates) {
    for (const s of sessions) {
      suggestions.push(evaluatePlacement(ctx, courseId, d, s, existingExamId));
    }
  }

  suggestions.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.exam_date !== b.exam_date) return a.exam_date.localeCompare(b.exam_date);
    return a.start_time.localeCompare(b.start_time);
  });

  return suggestions.slice(0, limit);
}

// ============================================================================
// 3. Auto-Distribute Exams (Deterministic, Pin-Safe, Common-Group-First)
// ============================================================================

export function autoDistributeExams(ctx: SchedulerContext): AutoDistributeResult {
  const dates = getActiveExamDates(ctx.term);
  const sessions = ctx.term.session_times || [];

  // Keep pinned exams untouched; re-place unpinned or unscheduled courses
  const pinnedExams = ctx.exams.filter((e) => e.is_pinned).map((e) => ({ ...e }));
  const pinnedCourseIds = new Set(pinnedExams.map((e) => e.course_id));

  let nextTempId =
    Math.max(0, ...ctx.exams.map((e) => e.id)) + 1;

  const workingExams: ScheduledExamInput[] = [...pinnedExams];
  const unplaced: UnplacedCourse[] = [];
  let placedCount = 0;

  const coursesToPlace = ctx.courses.filter((c) => !pinnedCourseIds.has(c.id));

  // Separate common-group courses vs standalone courses
  const groupBuckets = new Map<number, CourseDTO[]>();
  const standalone: CourseDTO[] = [];
  for (const c of coursesToPlace) {
    if (c.common_group_id !== null) {
      const list = groupBuckets.get(c.common_group_id) || [];
      list.push(c);
      groupBuckets.set(c.common_group_id, list);
    } else {
      standalone.push(c);
    }
  }

  // Step A: Place common course groups first (all courses in a group share exact date & start_time)
  const sortedGroupIds = Array.from(groupBuckets.keys()).sort((a, b) => a - b);
  for (const groupId of sortedGroupIds) {
    const groupCourses = groupBuckets.get(groupId)!;

    // Check if any course in this group is already pinned -> must use that exact slot!
    const pinnedSibling = pinnedExams.find((e) => e.common_group_id === groupId);
    const candidateSlots: Array<{ date: string; time: string }> = pinnedSibling
      ? [{ date: pinnedSibling.exam_date, time: pinnedSibling.start_time }]
      : dates.flatMap((date) => sessions.map((time) => ({ date, time })));

    let bestBatch: { exams: ScheduledExamInput[]; score: number } | null = null;
    let lastFailReason = 'Uygun zaman dilimi veya yeterli salon kapasitesi bulunamadı.';

    for (const slot of candidateSlots) {
      const trialExams: ScheduledExamInput[] = [];
      let trialValid = true;
      let totalScore = 0;

      for (const c of groupCourses) {
        const evalRes = evaluatePlacement(
          { ...ctx, exams: [...workingExams, ...trialExams] },
          c.id,
          slot.date,
          slot.time
        );
        if (evalRes.status === 'red') {
          trialValid = false;
          lastFailReason = evalRes.reasons[0] || lastFailReason;
          break;
        }
        totalScore += evalRes.score;
        trialExams.push({
          id: nextTempId++,
          course_id: c.id,
          common_group_id: groupId,
          exam_date: slot.date,
          start_time: slot.time,
          duration_min: c.exam_duration_min,
          is_pinned: false,
          rooms: evalRes.suggestedRooms,
          invigilators: [],
        });
      }

      if (trialValid && (!bestBatch || totalScore > bestBatch.score)) {
        bestBatch = { exams: trialExams, score: totalScore };
      }
    }

    if (bestBatch) {
      workingExams.push(...bestBatch.exams);
      placedCount += bestBatch.exams.length;
    } else {
      for (const c of groupCourses) {
        unplaced.push({
          course_id: c.id,
          course_code: c.code,
          course_name: c.name,
          reason: `Ortak grup yerleşemedi: ${lastFailReason}`,
        });
      }
    }
  }

  // Step B: Sort standalone courses by constraint weight (hardest to place first)
  const constraintWeight = (c: CourseDTO): number => {
    return (
      c.required_room_tags.length * 1000 +
      c.student_count * 5 +
      c.exam_duration_min * 2 +
      c.instructor_ids.length * 50
    );
  };
  standalone.sort((a, b) => {
    const diff = constraintWeight(b) - constraintWeight(a);
    return diff !== 0 ? diff : a.id - b.id;
  });

  // Step C: Greedily place each standalone course in the highest-scoring conflict-free slot
  for (const c of standalone) {
    let best: SlotSuggestion | null = null;
    let fallbackReason = 'Uygun zaman dilimi veya salon bulunamadı.';

    for (const d of dates) {
      for (const s of sessions) {
        const ev = evaluatePlacement({ ...ctx, exams: workingExams }, c.id, d, s);
        if (ev.status === 'red') {
          if (ev.reasons[0]) fallbackReason = ev.reasons[0];
          continue;
        }
        // Slight tie-breaker to spread exams evenly across dates
        const sameDayTotal = workingExams.filter((e) => e.exam_date === d).length;
        const adjustedScore = ev.score - sameDayTotal * 0.5;
        if (!best || adjustedScore > best.score) {
          best = { ...ev, score: adjustedScore };
        }
      }
    }

    if (best) {
      workingExams.push({
        id: nextTempId++,
        course_id: c.id,
        common_group_id: null,
        exam_date: best.exam_date,
        start_time: best.start_time,
        duration_min: c.exam_duration_min,
        is_pinned: false,
        rooms: best.suggestedRooms,
        invigilators: [],
      });
      placedCount++;
    } else {
      unplaced.push({
        course_id: c.id,
        course_code: c.code,
        course_name: c.name,
        reason: fallbackReason,
      });
    }
  }

  const report = validateSchedule({ ...ctx, exams: workingExams });
  return { exams: workingExams, placedCount, unplaced, report };
}

// ============================================================================
// 4. Fair Invigilator Distribution & Load Metrics
// ============================================================================

export function computeInstructorLoads(ctx: SchedulerContext): InstructorLoadSummary[] {
  const map = new Map<number, InstructorLoadSummary>();
  for (const inst of ctx.instructors) {
    map.set(inst.id, {
      instructor_id: inst.id,
      total: 0,
      morning: 0,
      afternoon: 0,
      weekStart: 0,
      weekEnd: 0,
      dailyCounts: {},
      exceededDailyLimit: false,
    });
  }

  for (const ex of ctx.exams) {
    const startMin = timeToMinutes(ex.start_time);
    const isMorning = startMin < 12 * 60;
    const dow = getIsoDayOfWeek(ex.exam_date);
    const isWeekStart = dow <= 3;

    // Count unique exam assignments per instructor
    const seenInExam = new Set<number>();
    for (const inv of ex.invigilators) {
      if (seenInExam.has(inv.instructor_id)) continue;
      seenInExam.add(inv.instructor_id);
      const summary = map.get(inv.instructor_id);
      if (!summary) continue;
      summary.total++;
      if (isMorning) summary.morning++;
      else summary.afternoon++;
      if (isWeekStart) summary.weekStart++;
      else summary.weekEnd++;
      summary.dailyCounts[ex.exam_date] = (summary.dailyCounts[ex.exam_date] || 0) + 1;
    }
  }

  for (const inst of ctx.instructors) {
    const summary = map.get(inst.id)!;
    summary.exceededDailyLimit = Object.values(summary.dailyCounts).some(
      (cnt) => cnt > inst.max_daily_tasks
    );
  }

  return Array.from(map.values());
}

export function autoAssignInvigilators(ctx: SchedulerContext): AutoInvigilatorResult {
  const courseMap = new Map(ctx.courses.map((c) => [c.id, c]));
  const eligibleInstructors = ctx.instructors.filter((i) => i.can_invigilate);

  // Clone exams, preserving pinned exams' existing invigilators
  const updatedExams: ScheduledExamInput[] = ctx.exams.map((ex) => ({
    ...ex,
    invigilators: ex.is_pinned ? [...ex.invigilators] : [],
  }));

  const unfilledSlots: Array<{ exam_id: number; room_id: number | null; reason: string }> = [];
  let assignedCount = 0;

  const isInstructorBusy = (
    instId: number,
    examDate: string,
    startTime: string,
    durationMin: number,
    currentExamId?: number
  ): boolean => {
    const startA = timeToMinutes(startTime);
    for (const ex of updatedExams) {
      if (ex.exam_date !== examDate) continue;
      if (!intervalsOverlap(startA, durationMin, timeToMinutes(ex.start_time), ex.duration_min)) continue;
      if (ex.invigilators.some((inv) => inv.instructor_id === instId)) return true;
      // Also prevent assigning an instructor to another exam while their own course exam runs
      if (ex.id !== currentExamId) {
        const c = courseMap.get(ex.course_id);
        if (c && c.instructor_ids.includes(instId)) return true;
      }
    }
    return false;
  };

  const getDailyLoad = (instId: number, examDate: string): number => {
    let cnt = 0;
    for (const ex of updatedExams) {
      if (ex.exam_date !== examDate) continue;
      const c = courseMap.get(ex.course_id);
      const isInvig = ex.invigilators.some((inv) => inv.instructor_id === instId);
      const isOwner = Boolean(c && c.instructor_ids.includes(instId));
      if (isInvig || isOwner) cnt++;
    }
    return cnt;
  };

  const getTotalLoad = (instId: number): number => {
    let cnt = 0;
    for (const ex of updatedExams) {
      if (ex.invigilators.some((inv) => inv.instructor_id === instId)) cnt++;
    }
    return cnt;
  };

  // Sort exams chronologically for deterministic assignment
  const order = updatedExams
    .map((ex, idx) => ({ ex, idx }))
    .sort((a, b) =>
      a.ex.exam_date !== b.ex.exam_date
        ? a.ex.exam_date.localeCompare(b.ex.exam_date)
        : a.ex.start_time.localeCompare(b.ex.start_time)
    );

  for (const { ex } of order) {
    const course = courseMap.get(ex.course_id);
    const roomIds: Array<number | null> =
      ex.rooms.length > 0 ? ex.rooms.map((r) => r.room_id) : [null];

    if (ex.is_pinned && ex.invigilators.length >= roomIds.length) continue;

    roomIds.forEach((roomId, roomIdx) => {
      if (ex.is_pinned && ex.invigilators.some((iv) => iv.room_id === roomId)) {
        return;
      }
      // 1. Prefer course's own instructor for the first room if eligible & free
      if (roomIdx === 0 && course && course.instructor_ids.length > 0) {
        const owner = eligibleInstructors.find(
          (inst) =>
            course.instructor_ids.includes(inst.id) &&
            !isInstructorBusy(inst.id, ex.exam_date, ex.start_time, ex.duration_min, ex.id) &&
            !isInstructorUnavailableAt(inst.id, ex.exam_date, ex.start_time, ctx.unavailability, ex.duration_min) &&
            getDailyLoad(inst.id, ex.exam_date) <= inst.max_daily_tasks
        );
        if (owner) {
          ex.invigilators.push({ room_id: roomId, instructor_id: owner.id, role: 'primary' });
          assignedCount++;
          return;
        }
      }

      // 2. Otherwise pick the least-loaded eligible free instructor
      const candidates = eligibleInstructors
        .filter(
          (inst) =>
            !isInstructorBusy(inst.id, ex.exam_date, ex.start_time, ex.duration_min, ex.id) &&
            !isInstructorUnavailableAt(inst.id, ex.exam_date, ex.start_time, ctx.unavailability, ex.duration_min) &&
            getDailyLoad(inst.id, ex.exam_date) < inst.max_daily_tasks
        )
        .sort((a, b) => {
          const loadDiff = getTotalLoad(a.id) - getTotalLoad(b.id);
          if (loadDiff !== 0) return loadDiff;
          const dailyDiff = getDailyLoad(a.id, ex.exam_date) - getDailyLoad(b.id, ex.exam_date);
          if (dailyDiff !== 0) return dailyDiff;
          return a.id - b.id;
        });

      if (candidates.length > 0) {
        ex.invigilators.push({
          room_id: roomId,
          instructor_id: candidates[0].id,
          role: roomIdx === 0 ? 'primary' : 'assistant',
        });
        assignedCount++;
      } else {
        unfilledSlots.push({
          exam_id: ex.id,
          room_id: roomId,
          reason: 'Bu seans için uygun ve günlük sınırı dolmamış gözetmen bulunamadı.',
        });
      }
    });
  }

  const loads = computeInstructorLoads({ ...ctx, exams: updatedExams });
  return { exams: updatedExams, assignedCount, unfilledSlots, loads };
}
