import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateRoomsForCourse,
  autoAssignInvigilators,
  autoDistributeExams,
  computeInstructorLoads,
  suggestSlotsForCourse,
  validateSchedule,
  type SchedulerContext,
} from './schedulerEngine.js';
import type { CourseDTO, ExamTermDTO, InstructorDTO, ProgramDTO, RoomDTO } from './types.js';

function makeTerm(overrides: Partial<ExamTermDTO> = {}): ExamTermDTO {
  return {
    id: 1,
    academic_year: '2025-2026',
    semester: 'Güz',
    exam_kind: 'Vize',
    start_date: '2025-11-10',
    end_date: '2025-11-14',
    excluded_dates: [],
    session_times: ['09:00', '10:30', '13:30', '15:00'],
    break_minutes: 15,
    is_active: true,
    parent_term_id: null,
    ...overrides,
  };
}

function makeBaseContext(): SchedulerContext {
  const programs: ProgramDTO[] = [
    { id: 1, department_id: 1, name: 'Yenilenebilir Enerji 1', code: 'YEK-1', grade_level: 1, education_type: 'NO', student_count: 40 },
    { id: 2, department_id: 1, name: 'Elektrik 1', code: 'ELK-1', grade_level: 1, education_type: 'NO', student_count: 45 },
  ];

  const instructors: InstructorDTO[] = [
    { id: 1, title: 'Öğr. Gör.', full_name: 'Emrah Oğuz', department_id: 1, email: null, phone: null, can_invigilate: true, exempt_reason: null, max_daily_tasks: 2, availability_token: 't1', availability_locked: false, notes: null },
    { id: 2, title: 'Dr. Öğr. Üyesi', full_name: 'Murat Yılmaz', department_id: 1, email: null, phone: null, can_invigilate: true, exempt_reason: null, max_daily_tasks: 2, availability_token: 't2', availability_locked: false, notes: null },
    { id: 3, title: 'Öğr. Gör.', full_name: 'Selin Kaya', department_id: 1, email: null, phone: null, can_invigilate: true, exempt_reason: null, max_daily_tasks: 2, availability_token: 't3', availability_locked: false, notes: null },
    { id: 4, title: 'Doç. Dr.', full_name: 'Hakan Çelik', department_id: 1, email: null, phone: null, can_invigilate: false, exempt_reason: 'İdari muafiyet', max_daily_tasks: 1, availability_token: 't4', availability_locked: false, notes: null },
  ];

  const rooms: RoomDTO[] = [
    { id: 1, building: 'Ana Bina', code: 'D-101', name: 'Derslik 101', room_type: 'classroom', normal_capacity: 50, exam_capacity: 45, features: ['Projeksiyon'], status: 'active', rows_count: 7, cols_count: 6, notes: null },
    { id: 2, building: 'Ana Bina', code: 'D-102', name: 'Derslik 102', room_type: 'classroom', normal_capacity: 50, exam_capacity: 45, features: ['Projeksiyon'], status: 'active', rows_count: 7, cols_count: 6, notes: null },
    { id: 3, building: 'Lab', code: 'LAB-1', name: 'Bilgisayar Labı 1', room_type: 'computer_lab', normal_capacity: 36, exam_capacity: 30, features: ['Bilgisayar'], status: 'active', rows_count: 6, cols_count: 5, notes: null },
  ];

  const courses: CourseDTO[] = [
    { id: 10, code: 'YEK101', name: 'Güneş Enerjisi', program_id: 1, instructor_ids: [1], student_count: 40, exam_duration_min: 60, exam_type: 'written', common_group_id: null, rule_tags: [], required_room_tags: [], notes: null, semester_label: 'Güz' },
    { id: 11, code: 'YEK102', name: 'Enerji Matematiği', program_id: 1, instructor_ids: [2], student_count: 40, exam_duration_min: 60, exam_type: 'written', common_group_id: null, rule_tags: [], required_room_tags: [], notes: null, semester_label: 'Güz' },
    { id: 12, code: 'ELK101', name: 'Devre Analizi', program_id: 2, instructor_ids: [2], student_count: 45, exam_duration_min: 60, exam_type: 'written', common_group_id: null, rule_tags: [], required_room_tags: [], notes: null, semester_label: 'Güz' },
    { id: 13, code: 'BLG101', name: 'PLC Uygulama', program_id: 2, instructor_ids: [3], student_count: 28, exam_duration_min: 60, exam_type: 'practical', common_group_id: null, rule_tags: [], required_room_tags: ['Bilgisayar'], notes: null, semester_label: 'Güz' },
  ];

  return {
    term: makeTerm(),
    programs,
    courses,
    rooms,
    instructors,
    unavailability: [],
    exams: [],
  };
}

describe('schedulerEngine — 4 Critical Rules', () => {
  it('detects CLASS_CONFLICT, ROOM_CONFLICT, INSTRUCTOR_CONFLICT, and CAPACITY_OVERFLOW', () => {
    const ctx = makeBaseContext();
    ctx.exams = [
      {
        id: 1,
        course_id: 10, // YEK-1, inst 1, 40 students
        common_group_id: null,
        exam_date: '2025-11-10',
        start_time: '09:00',
        duration_min: 60,
        is_pinned: false,
        rooms: [{ room_id: 3, allocated_count: 30 }], // cap 30 < 40 -> CAPACITY_OVERFLOW
        invigilators: [{ room_id: 3, instructor_id: 1, role: 'primary' }],
      },
      {
        id: 2,
        course_id: 11, // Same program YEK-1, same time -> CLASS_CONFLICT + ROOM_CONFLICT + INSTRUCTOR_CONFLICT
        common_group_id: null,
        exam_date: '2025-11-10',
        start_time: '09:30',
        duration_min: 60,
        is_pinned: false,
        rooms: [{ room_id: 3, allocated_count: 30 }],
        invigilators: [{ room_id: 3, instructor_id: 1, role: 'primary' }],
      },
    ];

    const report = validateSchedule(ctx);
    const codes = new Set(report.issues.map((i) => i.code));
    assert.ok(codes.has('CLASS_CONFLICT'));
    assert.ok(codes.has('ROOM_CONFLICT'));
    assert.ok(codes.has('INSTRUCTOR_CONFLICT'));
    assert.ok(codes.has('CAPACITY_OVERFLOW'));
    assert.equal(report.examStatusMap[1], 'red');
    assert.equal(report.examStatusMap[2], 'red');
  });

  it('does NOT flag CLASS_CONFLICT when two exams belong to the same common_group_id', () => {
    const ctx = makeBaseContext();
    ctx.courses.push(
      { id: 20, code: 'TD101', name: 'Türk Dili I', program_id: 1, instructor_ids: [1], student_count: 30, exam_duration_min: 45, exam_type: 'written', common_group_id: 99, rule_tags: [], required_room_tags: [], notes: null, semester_label: 'Güz' },
      { id: 21, code: 'TD101', name: 'Türk Dili I (Şube B)', program_id: 1, instructor_ids: [3], student_count: 30, exam_duration_min: 45, exam_type: 'written', common_group_id: 99, rule_tags: [], required_room_tags: [], notes: null, semester_label: 'Güz' }
    );
    ctx.exams = [
      { id: 1, course_id: 20, common_group_id: 99, exam_date: '2025-11-10', start_time: '09:00', duration_min: 45, is_pinned: false, rooms: [{ room_id: 1, allocated_count: 30 }], invigilators: [] },
      { id: 2, course_id: 21, common_group_id: 99, exam_date: '2025-11-10', start_time: '09:00', duration_min: 45, is_pinned: false, rooms: [{ room_id: 2, allocated_count: 30 }], invigilators: [] },
    ];

    const report = validateSchedule(ctx);
    assert.equal(report.criticalCount, 0);
  });
});

describe('schedulerEngine — 4 Soft Warning Rules', () => {
  it('detects DAILY_EXAM_LOAD (3+/day), INSTRUCTOR_UNAVAILABLE, INSTRUCTOR_DAILY_LIMIT, BREAK_VIOLATION, ROOM_TAG_MISMATCH', () => {
    const ctx = makeBaseContext();
    // Add 3rd course for program 1 so program 1 has 3 exams on 2025-11-10
    ctx.courses.push({
      id: 14, code: 'YEK103', name: 'Fizik', program_id: 1, instructor_ids: [1], student_count: 35, exam_duration_min: 60, exam_type: 'written', common_group_id: null, rule_tags: [], required_room_tags: [], notes: null, semester_label: 'Güz',
    });
    // Mark instructor 1 unavailable on Monday (1) at 09:00
    ctx.unavailability.push({
      id: 1, instructor_id: 1, term_id: null, day_of_week: 1, exam_date: null, session_label: '09:00', reason: 'Ders',
    });

    ctx.exams = [
      { id: 1, course_id: 10, common_group_id: null, exam_date: '2025-11-10', start_time: '09:00', duration_min: 60, is_pinned: false, rooms: [{ room_id: 1, allocated_count: 40 }], invigilators: [{ room_id: 1, instructor_id: 1, role: 'primary' }] },
      // Starts at 10:05 -> only 5 min break (< 15 min) -> BREAK_VIOLATION
      { id: 2, course_id: 11, common_group_id: null, exam_date: '2025-11-10', start_time: '10:05', duration_min: 60, is_pinned: false, rooms: [{ room_id: 1, allocated_count: 40 }], invigilators: [{ room_id: 1, instructor_id: 1, role: 'primary' }] },
      // 3rd exam for program 1 and 3rd task for instructor 1 (max 2) -> DAILY_EXAM_LOAD + INSTRUCTOR_DAILY_LIMIT
      { id: 3, course_id: 14, common_group_id: null, exam_date: '2025-11-10', start_time: '13:30', duration_min: 60, is_pinned: false, rooms: [{ room_id: 1, allocated_count: 35 }], invigilators: [{ room_id: 1, instructor_id: 1, role: 'primary' }] },
      // PLC requires 'Bilgisayar' but placed in regular classroom D-102 -> ROOM_TAG_MISMATCH
      { id: 4, course_id: 13, common_group_id: null, exam_date: '2025-11-11', start_time: '09:00', duration_min: 60, is_pinned: false, rooms: [{ room_id: 2, allocated_count: 28 }], invigilators: [] },
    ];

    const report = validateSchedule(ctx);
    const codes = new Set(report.issues.map((i) => i.code));
    assert.equal(report.criticalCount, 0);
    assert.ok(codes.has('DAILY_EXAM_LOAD'));
    assert.ok(codes.has('INSTRUCTOR_UNAVAILABLE'));
    assert.ok(codes.has('INSTRUCTOR_DAILY_LIMIT'));
    assert.ok(codes.has('BREAK_VIOLATION'));
    assert.ok(codes.has('ROOM_TAG_MISMATCH'));
    assert.equal(report.examStatusMap[4], 'amber');
  });
});

describe('schedulerEngine — Multi-Room Splitting & Auto-Distributor', () => {
  it('automatically splits a 90-student crowded course into 45 + 45 across two rooms', () => {
    const ctx = makeBaseContext();
    const res = allocateRoomsForCourse(90, [], ctx.rooms, new Set());
    assert.equal(res.shortfall, 0);
    assert.equal(res.allocations.length, 2);
    const totalAllocated = res.allocations.reduce((s, a) => s + a.allocated_count, 0);
    assert.equal(totalAllocated, 90);
    assert.equal(res.allocations[0].allocated_count, 45);
    assert.equal(res.allocations[1].allocated_count, 45);
  });

  it('preserves pinned exams, aligns common course groups to the exact same slot, and leaves impossible courses in unplaced', () => {
    const ctx = makeBaseContext();
    // Add common group courses (2 programs taking TD101 simultaneously)
    ctx.courses.push(
      { id: 30, code: 'TD101', name: 'Türk Dili (YEK)', program_id: 1, instructor_ids: [1], student_count: 40, exam_duration_min: 45, exam_type: 'written', common_group_id: 5, rule_tags: [], required_room_tags: [], notes: null, semester_label: 'Güz' },
      { id: 31, code: 'TD101', name: 'Türk Dili (ELK)', program_id: 2, instructor_ids: [3], student_count: 45, exam_duration_min: 45, exam_type: 'written', common_group_id: 5, rule_tags: [], required_room_tags: [], notes: null, semester_label: 'Güz' },
      // Impossible course: 500 students > total school exam capacity (120)
      { id: 32, code: 'MEGA999', name: 'Kapasite Aşan Ders', program_id: 2, instructor_ids: [2], student_count: 500, exam_duration_min: 60, exam_type: 'written', common_group_id: null, rule_tags: [], required_room_tags: [], notes: null, semester_label: 'Güz' }
    );

    // Pin course 10 on Tuesday 13:30
    ctx.exams = [
      {
        id: 100,
        course_id: 10,
        common_group_id: null,
        exam_date: '2025-11-11',
        start_time: '13:30',
        duration_min: 60,
        is_pinned: true,
        rooms: [{ room_id: 1, allocated_count: 40 }],
        invigilators: [],
      },
    ];

    const result = autoDistributeExams(ctx);

    // Pinned exam untouched
    const pinned = result.exams.find((e) => e.course_id === 10);
    assert.ok(pinned);
    assert.equal(pinned.exam_date, '2025-11-11');
    assert.equal(pinned.start_time, '13:30');
    assert.equal(pinned.is_pinned, true);

    // Common group courses share exact date & time and use distinct rooms
    const td1 = result.exams.find((e) => e.course_id === 30);
    const td2 = result.exams.find((e) => e.course_id === 31);
    assert.ok(td1 && td2);
    assert.equal(td1.exam_date, td2.exam_date);
    assert.equal(td1.start_time, td2.start_time);
    assert.notEqual(td1.rooms[0].room_id, td2.rooms[0].room_id);

    // Impossible 500-student course left in unplaced with reason
    assert.equal(result.unplaced.length, 1);
    assert.equal(result.unplaced[0].course_id, 32);
    assert.ok(result.unplaced[0].reason.length > 5);

    // Zero critical conflicts among all placed exams
    assert.equal(result.report.criticalCount, 0);
  });

  it('suggests top conflict-free slots for a course', () => {
    const ctx = makeBaseContext();
    const suggestions = suggestSlotsForCourse(ctx, 13, 6);
    assert.equal(suggestions.length, 6);
    assert.equal(suggestions[0].status, 'green');
    // PLC requires Bilgisayar -> LAB-1 (id: 3)
    assert.equal(suggestions[0].suggestedRooms[0].room_id, 3);
  });
});

describe('schedulerEngine — Fair Invigilator Distribution', () => {
  it('skips exempt instructors, prefers course owner first, and balances loads fairly', () => {
    const ctx = makeBaseContext();
    const dist = autoDistributeExams(ctx);
    const invig = autoAssignInvigilators({ ...ctx, exams: dist.exams });

    assert.equal(invig.unfilledSlots.length, 0);
    assert.ok(invig.assignedCount >= 4);

    // Instructor 4 is exempt (can_invigilate = false) -> must have 0 assignments
    const exemptLoad = invig.loads.find((l) => l.instructor_id === 4);
    assert.equal(exemptLoad?.total, 0);

    // Course 10 belongs to instructor 1 -> should be assigned to instructor 1
    const ex10 = invig.exams.find((e) => e.course_id === 10);
    assert.equal(ex10?.invigilators[0].instructor_id, 1);

    const recomputed = computeInstructorLoads({ ...ctx, exams: invig.exams });
    assert.equal(recomputed.length, 4);
  });
});
