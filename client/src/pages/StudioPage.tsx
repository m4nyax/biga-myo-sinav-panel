import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  GitCompare,
  Link2,
  Pin,
  PinOff,
  Plus,
  Redo2,
  Send,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  EXAM_TYPE_LABELS,
  evaluatePlacement,
  getActiveExamDates,
  suggestSlotsForCourse,
  type CommonCourseGroupDTO,
  type CourseDTO,
  type DepartmentDTO,
  type ExamTermDTO,
  type InstructorDTO,
  type InstructorUnavailabilityDTO,
  type ProgramDTO,
  type RoomDTO,
  type ScheduleValidationReport,
  type ScheduledExamInput,
  type SchedulerContext,
  type SlotSuggestion,
} from '@sinav-panel/shared';
import { apiFetch } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { useSettingsStore } from '../store/settingsStore';
import { confirmDialog, toast as globalToast } from '../store/uiStore';

interface DraftMeta {
  id: number;
  term_id: number;
  name: string;
  version_label: string;
  status: 'draft' | 'published';
  published_at: string | null;
  public_code: string;
}

interface HydratedExam extends ScheduledExamInput {
  is_modified: boolean;
  previous_snapshot: { exam_date: string; start_time: string; rooms?: number[] } | null;
  note: string | null;
}

interface GridPayload {
  draft: DraftMeta;
  term: ExamTermDTO;
  departments: DepartmentDTO[];
  programs: ProgramDTO[];
  commonGroups: CommonCourseGroupDTO[];
  courses: CourseDTO[];
  rooms: RoomDTO[];
  instructors: InstructorDTO[];
  unavailability: InstructorUnavailabilityDTO[];
  exams: HydratedExam[];
  report: ScheduleValidationReport;
}

type ViewMode = 'matrix' | 'program' | 'instructor' | 'room' | 'list' | 'project';

interface MoveAction {
  courseId: number;
  prevDate: string | null;
  prevTime: string | null;
  nextDate: string | null;
  nextTime: string | null;
}

function formatTrDay(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  return d.toLocaleDateString('tr-TR', { weekday: 'short', day: '2-digit', month: '2-digit' });
}

function DraggablePoolCard({
  course,
  programCode,
  deptColor,
  commonCode,
}: {
  course: CourseDTO;
  programCode: string;
  deptColor: string;
  commonCode: string | null;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `pool-${course.id}`,
    data: { courseId: course.id, fromPool: true },
  });

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      style={{ borderLeft: `3px solid ${deptColor}` }}
      className={`p-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] cursor-grab active:cursor-grabbing select-none transition-opacity ${
        isDragging ? 'opacity-40' : 'hover:border-[var(--text-primary)]'
      }`}
    >
      <div className="flex items-center justify-between gap-1.5">
        <span className="font-mono text-[11px] font-bold">{course.code}</span>
        <span className="text-[10px] tabular-nums text-[var(--text-secondary)]">
          {course.student_count} öğr • {course.exam_duration_min} dk
        </span>
      </div>
      <div className="text-[12px] font-medium truncate mt-0.5">{course.name}</div>
      <div className="flex flex-wrap items-center gap-1 mt-1">
        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
          {programCode}
        </span>
        {commonCode && (
          <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-[var(--semantic-info-bg)] text-[var(--semantic-info)] font-medium">
            <Link2 className="w-2.5 h-2.5" />
            {commonCode}
          </span>
        )}
        {course.exam_type !== 'written' && (
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)]">
            {EXAM_TYPE_LABELS[course.exam_type]}
          </span>
        )}
      </div>
    </div>
  );
}

function DraggableExamCard({
  exam,
  course,
  roomCodes,
  deptColor,
  status,
  selected,
  onSelect,
}: {
  exam: HydratedExam;
  course: CourseDTO;
  roomCodes: string;
  deptColor: string;
  status: 'green' | 'amber' | 'red';
  selected: boolean;
  onSelect: () => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `exam-${exam.id}`,
    data: { courseId: exam.course_id, examId: exam.id, fromPool: false },
    disabled: exam.is_pinned,
  });

  const statusDot =
    status === 'red'
      ? 'bg-[var(--semantic-danger)]'
      : status === 'amber'
        ? 'bg-[var(--semantic-warning)]'
        : 'bg-[var(--semantic-success)]';

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      style={{ borderLeft: `3px solid ${deptColor}` }}
      className={`p-2 rounded-md border text-left transition-all select-none ${
        exam.is_pinned ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
      } ${isDragging ? 'opacity-35' : ''} ${
        selected
          ? 'ring-2 ring-[#CCFF00] border-[var(--text-primary)] bg-[var(--bg-surface)]'
          : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--text-secondary)]'
      }`}
    >
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-1 min-w-0">
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusDot}`} />
          <span className="font-mono text-[11px] font-bold truncate">{course.code}</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {exam.is_modified && (
            <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)]">
              DEĞİŞTİ
            </span>
          )}
          {exam.is_pinned && <Pin className="w-3 h-3 text-[var(--text-secondary)]" />}
        </div>
      </div>
      <div className="text-[11px] font-medium truncate mt-0.5">{course.name}</div>
      <div className="text-[10px] text-[var(--text-secondary)] truncate mt-0.5 tabular-nums">
        {roomCodes || 'Salon atanmadı'} • {exam.duration_min} dk
      </div>
    </div>
  );
}

function DroppableCell({
  date,
  session,
  hoverColor,
  children,
}: {
  date: string;
  session: string;
  hoverColor: 'green' | 'amber' | 'red' | null;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `cell|${date}|${session}`,
    data: { examDate: date, startTime: session },
  });

  let bgClass = 'bg-[var(--bg-canvas)]/40';
  if (isOver && hoverColor === 'green') {
    bgClass = 'bg-[var(--semantic-success-bg)] ring-2 ring-inset ring-[var(--semantic-success)]';
  } else if (isOver && hoverColor === 'amber') {
    bgClass = 'bg-[var(--semantic-warning-bg)] ring-2 ring-inset ring-[var(--semantic-warning)]';
  } else if (isOver && hoverColor === 'red') {
    bgClass = 'bg-[var(--semantic-danger-bg)] ring-2 ring-inset ring-[var(--semantic-danger)]';
  } else if (hoverColor === 'green') {
    bgClass = 'bg-[var(--semantic-success-bg)]/35';
  }

  return (
    <td
      ref={setNodeRef}
      className={`p-1.5 align-top border border-[var(--border-hairline)] min-w-[168px] h-[96px] transition-colors ${bgClass}`}
    >
      <div className="space-y-1.5">{children}</div>
    </td>
  );
}

export function StudioPage() {
  const user = useAuthStore((s) => s.user);
  const canEdit = user?.role === 'admin' || user?.role === 'department_head';
  const activeTermId = useSettingsStore((s) => s.activeTermId);
  const termsLoaded = useSettingsStore((s) => s.termsLoaded);
  const [preserveInvigilators, setPreserveInvigilators] = useState(true);

  const [drafts, setDrafts] = useState<DraftMeta[]>([]);
  const [selectedDraftId, setSelectedDraftId] = useState<number | null>(null);
  const [grid, setGrid] = useState<GridPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [viewMode, setViewMode] = useState<ViewMode>('matrix');
  const [viewFilterId, setViewFilterId] = useState<string>('');
  const [poolSearch, setPoolSearch] = useState('');
  const [poolProjectOnly, setPoolProjectOnly] = useState(false);

  const [selectedExamId, setSelectedExamId] = useState<number | null>(null);
  const [suggestions, setSuggestions] = useState<SlotSuggestion[]>([]);
  const [noteDraft, setNoteDraft] = useState('');

  // Drag state
  const [draggingCourseId, setDraggingCourseId] = useState<number | null>(null);
  const [draggingExamId, setDraggingExamId] = useState<number | undefined>(undefined);

  // Undo / Redo stacks
  const [undoStack, setUndoStack] = useState<MoveAction[]>([]);
  const [redoStack, setRedoStack] = useState<MoveAction[]>([]);

  // Modals
  const [newDraftOpen, setNewDraftOpen] = useState(false);
  const [newDraftForm, setNewDraftForm] = useState({ name: '', version_label: 'v1.1', clone: true });
  const [diffOpen, setDiffOpen] = useState(false);
  const [diffTargetId, setDiffTargetId] = useState<number | null>(null);
  const [diffRows, setDiffRows] = useState<
    Array<{ course_code: string; course_name: string; change: string; from: string | null; to: string | null }>
  >([]);
  const [toast, setToast] = useState<string | null>(null);
  const [errorToast, setErrorToast] = useState<string | null>(null);
  const fetchLiveStatus = useSettingsStore((s) => s.fetchLiveStatus);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const showToast = (msg: string) => {
    globalToast.success(msg);
  };

  const showError = (err: unknown, fallback: string) => {
    globalToast.error(err instanceof Error ? err.message : fallback);
  };

  const loadDrafts = useCallback(async () => {
    if (!termsLoaded) return;
    const q = activeTermId ? `?termId=${activeTermId}` : '';
    const res = await apiFetch<{ drafts: DraftMeta[] }>(`/api/scheduler/drafts${q}`);
    setDrafts(res.drafts);
    if (res.drafts.length > 0) {
      setSelectedDraftId((prev) => (prev && res.drafts.some((d) => d.id === prev) ? prev : res.drafts[0].id));
    } else {
      setSelectedDraftId(null);
      setGrid(null);
      setLoading(false);
    }
  }, [activeTermId, termsLoaded]);

  const loadGrid = useCallback(async (draftId: number) => {
    setLoading(true);
    try {
      const data = await apiFetch<GridPayload>(`/api/scheduler/drafts/${draftId}/grid`);
      setGrid(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDrafts();
  }, [loadDrafts]);

  useEffect(() => {
    if (selectedDraftId) {
      loadGrid(selectedDraftId);
      setSelectedExamId(null);
      setUndoStack([]);
      setRedoStack([]);
    }
  }, [selectedDraftId, loadGrid]);

  const selectedExam = useMemo(
    () => grid?.exams.find((e) => e.id === selectedExamId) || null,
    [grid, selectedExamId]
  );

  useEffect(() => {
    if (selectedExamId && grid) {
      const ex = grid.exams.find((e) => e.id === selectedExamId);
      setNoteDraft(ex?.note || '');
      apiFetch<{ suggestions: SlotSuggestion[] }>(`/api/scheduler/exams/${selectedExamId}/suggestions`)
        .then((res) => setSuggestions(res.suggestions))
        .catch(() => setSuggestions([]));
    } else {
      setSuggestions([]);
    }
    // Intentionally keyed on selectedExamId so editing rooms/invigilators does not wipe unsaved noteDraft
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedExamId]);

  const schedulerCtx: SchedulerContext | null = useMemo(() => {
    if (!grid) return null;
    return {
      term: grid.term,
      programs: grid.programs,
      courses: grid.courses,
      rooms: grid.rooms,
      instructors: grid.instructors,
      unavailability: grid.unavailability,
      exams: grid.exams,
    };
  }, [grid]);

  const performMove = useCallback(
    async (
      courseId: number,
      examDate: string | null,
      startTime: string | null,
      recordUndo = true
    ) => {
      if (!selectedDraftId || !grid) return;
      const existing = grid.exams.find((e) => e.course_id === courseId);
      const action: MoveAction = {
        courseId,
        prevDate: existing?.exam_date ?? null,
        prevTime: existing?.start_time ?? null,
        nextDate: examDate,
        nextTime: startTime,
      };

      try {
        const res = await apiFetch<{ exams: HydratedExam[]; report: ScheduleValidationReport }>(
          '/api/scheduler/exams/move',
          {
            method: 'POST',
            body: JSON.stringify({
              draft_id: selectedDraftId,
              course_id: courseId,
              exam_date: examDate,
              start_time: startTime,
            }),
          }
        );
        setGrid((prev) => (prev ? { ...prev, exams: res.exams, report: res.report } : prev));
        fetchLiveStatus();
        if (recordUndo) {
          setUndoStack((s) => [...s.slice(-24), action]);
          setRedoStack([]);
        }
      } catch (err) {
        showError(err, 'Sınav taşınamadı.');
      }
    },
    [selectedDraftId, grid, fetchLiveStatus]
  );

  const handleUndo = useCallback(async () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, last]);
    await performMove(last.courseId, last.prevDate, last.prevTime, false);
  }, [undoStack, performMove]);

  const handleRedo = useCallback(async () => {
    const last = redoStack[redoStack.length - 1];
    if (!last) return;
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, last]);
    await performMove(last.courseId, last.nextDate, last.nextTime, false);
  }, [redoStack, performMove]);

  // Ctrl+Z / Ctrl+Y shortcuts (ignored when typing inside form inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (
        el &&
        (el.tagName === 'INPUT' ||
          el.tagName === 'TEXTAREA' ||
          el.tagName === 'SELECT' ||
          (el as HTMLElement).isContentEditable)
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as { courseId: number; examId?: number } | undefined;
    if (data) {
      setDraggingCourseId(data.courseId);
      setDraggingExamId(data.examId);
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const activeData = event.active.data.current as { courseId: number } | undefined;
    const overData = event.over?.data.current as { examDate: string; startTime: string } | undefined;
    setDraggingCourseId(null);
    setDraggingExamId(undefined);

    if (activeData && overData) {
      await performMove(activeData.courseId, overData.examDate, overData.startTime, true);
    }
  };

  const handleAutoDistribute = async () => {
    if (!selectedDraftId || !grid || !canEdit) return;
    const unpinnedCount = grid.exams.filter((e) => !e.is_pinned).length;
    if (unpinnedCount > 0) {
      const ok = await confirmDialog({
        title: 'Otomatik Dağıtım',
        message: `Kilitli olmayan ${unpinnedCount} sınav yeniden yerleştirilecek${
          preserveInvigilators ? ' (mevcut gözetmenler korunacak)' : ' ve mevcut gözetmen atamaları sıfırlanacak'
        }. Devam edilsin mi?`,
        confirmLabel: 'Otomatik Dağıt',
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{
        placedCount: number;
        unplaced: Array<{ course_code: string; reason: string }>;
        exams: HydratedExam[];
        report: ScheduleValidationReport;
      }>(`/api/scheduler/drafts/${selectedDraftId}/auto-distribute`, {
        method: 'POST',
        body: JSON.stringify({ preserve_invigilators: preserveInvigilators }),
      });
      setGrid((prev) => (prev ? { ...prev, exams: res.exams, report: res.report } : prev));
      setSelectedExamId(null);
      fetchLiveStatus();
      showToast(
        `Otomatik dağıtım: ${res.placedCount} sınav yerleştirildi${
          res.unplaced.length > 0 ? `, ${res.unplaced.length} ders havuzda kaldı.` : '.'
        }`
      );
    } catch (err) {
      showError(err, 'Otomatik dağıtım başarısız oldu.');
    } finally {
      setBusy(false);
    }
  };

  const handlePublish = async () => {
    if (!selectedDraftId || !canEdit) return;
    const ok = await confirmDialog({
      title: 'Taslağı Yayınla',
      message:
        'Bu taslak öğrenci QR portalında yayınlansın mı? Sonraki değişiklikler DEĞİŞTİ etiketiyle takip edilir.',
      confirmLabel: 'Yayınla',
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/scheduler/drafts/${selectedDraftId}/publish`, { method: 'POST' });
      await loadDrafts();
      await loadGrid(selectedDraftId);
      fetchLiveStatus();
      showToast('Taslak yayınlandı ve revizyon takibi etkinleştirildi.');
    } catch (err) {
      showError(err, 'Taslak yayınlanamadı.');
    }
  };

  const handleQuickResolveIssue = async (examId: number) => {
    if (!grid || !schedulerCtx || !canEdit) return;
    const ex = grid.exams.find((e) => e.id === examId);
    if (!ex) return;
    const suggestionsList = suggestSlotsForCourse(schedulerCtx, ex.course_id, 5, ex.id);
    const best = suggestionsList.find((s) => s.status === 'green') || suggestionsList.find((s) => s.status === 'amber');
    if (!best) {
      globalToast.error('Bu sınav için çakışmasız boş zaman dilimi bulunamadı.');
      return;
    }
    await performMove(ex.course_id, best.exam_date, best.start_time, true);
    showToast(`Sınav en uygun boş dilime taşındı: ${best.exam_date} ${best.start_time}`);
  };

  const handleCreateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grid) return;
    try {
      const res = await apiFetch<{ draft: DraftMeta }>('/api/scheduler/drafts', {
        method: 'POST',
        body: JSON.stringify({
          term_id: grid.term.id,
          name: newDraftForm.name,
          version_label: newDraftForm.version_label,
          clone_from_draft_id: newDraftForm.clone ? grid.draft.id : null,
        }),
      });
      setNewDraftOpen(false);
      await loadDrafts();
      setSelectedDraftId(res.draft.id);
      showToast(`Yeni taslak oluşturuldu: ${res.draft.name}`);
    } catch (err) {
      showError(err, 'Taslak oluşturulamadı.');
    }
  };

  const runDiff = async (otherId: number) => {
    if (!selectedDraftId) return;
    setDiffTargetId(otherId);
    try {
      const res = await apiFetch<{
        diffs: Array<{ course_code: string; course_name: string; change: string; from: string | null; to: string | null }>;
      }>(`/api/scheduler/drafts/${selectedDraftId}/diff/${otherId}`);
      setDiffRows(res.diffs);
    } catch (err) {
      showError(err, 'Taslaklar karşılaştırılamadı.');
    }
  };

  const togglePin = async (ex: HydratedExam) => {
    try {
      const res = await apiFetch<{ exams: HydratedExam[]; report: ScheduleValidationReport }>(
        `/api/scheduler/exams/${ex.id}/pin`,
        { method: 'POST', body: JSON.stringify({ is_pinned: !ex.is_pinned }) }
      );
      setGrid((prev) => (prev ? { ...prev, exams: res.exams, report: res.report } : prev));
    } catch (err) {
      showError(err, 'Kilit durumu güncellenemedi.');
    }
  };

  const saveRoomsForExam = async (ex: HydratedExam, rooms: Array<{ room_id: number; allocated_count: number }>) => {
    try {
      const res = await apiFetch<{ exams: HydratedExam[]; report: ScheduleValidationReport }>(
        `/api/scheduler/exams/${ex.id}/rooms`,
        { method: 'POST', body: JSON.stringify({ rooms }) }
      );
      setGrid((prev) => (prev ? { ...prev, exams: res.exams, report: res.report } : prev));
      fetchLiveStatus();
    } catch (err) {
      showError(err, 'Salon dağılımı güncellenemedi.');
    }
  };

  const saveInvigilatorsForExam = async (
    ex: HydratedExam,
    invigilators: Array<{ room_id: number | null; instructor_id: number; role: 'primary' | 'assistant' | 'jury' }>
  ) => {
    try {
      const res = await apiFetch<{ exams: HydratedExam[]; report: ScheduleValidationReport }>(
        `/api/scheduler/exams/${ex.id}/invigilators`,
        { method: 'POST', body: JSON.stringify({ invigilators }) }
      );
      setGrid((prev) => (prev ? { ...prev, exams: res.exams, report: res.report } : prev));
      fetchLiveStatus();
    } catch (err) {
      showError(err, 'Gözetmen ataması güncellenemedi.');
    }
  };

  const saveNoteForExam = async (ex: HydratedExam) => {
    try {
      const res = await apiFetch<{ exams: HydratedExam[]; report: ScheduleValidationReport }>(
        `/api/scheduler/exams/${ex.id}/note`,
        { method: 'POST', body: JSON.stringify({ note: noteDraft }) }
      );
      setGrid((prev) => (prev ? { ...prev, exams: res.exams, report: res.report } : prev));
      showToast('Sınav notu kaydedildi.');
    } catch (err) {
      showError(err, 'Not kaydedilemedi.');
    }
  };

  if (loading && !grid) {
    return <div className="surface-card p-10 text-center text-[13px] text-[var(--text-secondary)]">Sınav Stüdyosu yükleniyor...</div>;
  }

  if (!grid) {
    return (
      <div className="surface-card p-10 text-center space-y-2">
        <div className="font-bold text-[15px]">Aktif Sınav Dönemi veya Taslak Bulunamadı</div>
        <p className="text-[13px] text-[var(--text-secondary)]">
          Önce Akademik Takvim sayfasından bir sınav dönemi oluşturun veya demo verisi yükleyin.
        </p>
      </div>
    );
  }

  const dates = getActiveExamDates(grid.term);
  const sessions = grid.term.session_times;
  const courseMap = new Map(grid.courses.map((c) => [c.id, c]));
  const programMap = new Map(grid.programs.map((p) => [p.id, p]));
  const deptMap = new Map(grid.departments.map((d) => [d.id, d]));
  const roomMap = new Map(grid.rooms.map((r) => [r.id, r]));
  const commonMap = new Map(grid.commonGroups.map((g) => [g.id, g]));

  const scheduledCourseIds = new Set(grid.exams.map((e) => e.course_id));
  const poolCourses = grid.courses.filter((c) => {
    if (scheduledCourseIds.has(c.id)) return false;
    if (poolProjectOnly && !['project', 'jury', 'oral'].includes(c.exam_type)) return false;
    if (poolSearch.trim()) {
      const q = poolSearch.toLocaleLowerCase('tr-TR');
      return c.code.toLocaleLowerCase('tr-TR').includes(q) || c.name.toLocaleLowerCase('tr-TR').includes(q);
    }
    return true;
  });

  // Filter exams based on active ViewMode
  const visibleExams = grid.exams.filter((ex) => {
    const c = courseMap.get(ex.course_id);
    if (!c) return false;
    if (viewMode === 'project') return ['project', 'jury', 'oral'].includes(c.exam_type);
    if (viewMode === 'program' && viewFilterId) return c.program_id === Number(viewFilterId);
    if (viewMode === 'instructor' && viewFilterId) {
      const id = Number(viewFilterId);
      return c.instructor_ids.includes(id) || ex.invigilators.some((i) => i.instructor_id === id);
    }
    if (viewMode === 'room' && viewFilterId) {
      return ex.rooms.some((r) => r.room_id === Number(viewFilterId));
    }
    return true;
  });

  const deptColorForCourse = (c: CourseDTO) => {
    const prog = programMap.get(c.program_id);
    return (prog && deptMap.get(prog.department_id)?.color_hex) || '#2563EB';
  };

  return (
    <div className="space-y-4">
      {toast && (
        <div className="p-3 rounded-lg text-[13px] bg-[var(--semantic-success-bg)] text-[var(--semantic-success)] flex items-center justify-between">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {errorToast && (
        <div className="p-3 rounded-lg text-[13px] bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)] flex items-center justify-between">
          <span>{errorToast}</span>
          <button type="button" onClick={() => setErrorToast(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top Studio Toolbar */}
      <div className="surface-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedDraftId ?? ''}
            onChange={(e) => setSelectedDraftId(Number(e.target.value))}
            className="input-field h-9 px-3 text-[13px] font-semibold"
          >
            {drafts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.version_label}) {d.status === 'published' ? '• YAYINDA' : ''}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              setNewDraftForm({ name: `${grid.draft.name} Kopya`, version_label: 'v1.1', clone: true });
              setNewDraftOpen(true);
            }}
            className="h-9 px-2.5 rounded-lg border border-[var(--border-hairline)] text-[12px] font-medium inline-flex items-center gap-1 hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            Yeni Taslak
          </button>

          {drafts.length > 1 && (
            <button
              type="button"
              onClick={() => {
                setDiffOpen(true);
                const other = drafts.find((d) => d.id !== selectedDraftId);
                if (other) runDiff(other.id);
              }}
              className="h-9 px-2.5 rounded-lg border border-[var(--border-hairline)] text-[12px] font-medium inline-flex items-center gap-1 hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <GitCompare className="w-3.5 h-3.5" />
              Karşılaştır
            </button>
          )}

          <div className="flex items-center gap-1 border-l border-[var(--border-hairline)] pl-2">
            <button
              type="button"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              title="Geri Al (Ctrl+Z)"
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-[var(--border-hairline)] disabled:opacity-40 hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={redoStack.length === 0}
              onClick={handleRedo}
              title="Yinele (Ctrl+Y)"
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-[var(--border-hairline)] disabled:opacity-40 hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Live Validation Summary */}
          <span
            className={`px-2.5 py-1 rounded-md text-[12px] font-semibold tabular-nums inline-flex items-center gap-1 ${
              grid.report.criticalCount > 0
                ? 'bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]'
                : 'bg-[var(--semantic-success-bg)] text-[var(--semantic-success)]'
            }`}
          >
            {grid.report.criticalCount > 0 ? (
              <AlertTriangle className="w-3.5 h-3.5" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" />
            )}
            {grid.report.criticalCount} Kritik • {grid.report.warningCount} Uyarı • Puan: {grid.report.qualityScore}
          </span>

          {canEdit && (
            <>
              <label className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--text-secondary)] cursor-pointer select-none px-2">
                <input
                  type="checkbox"
                  checked={preserveInvigilators}
                  onChange={(e) => setPreserveInvigilators(e.target.checked)}
                />
                Gözetmenleri Koru
              </label>

              <button
                type="button"
                onClick={handlePublish}
                className="h-9 px-3 rounded-lg border border-[var(--border-hairline)] text-[12px] font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {grid.draft.status === 'published' ? 'Revizyonu Yayınla' : 'Yayınla'}
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={handleAutoDistribute}
                className="btn-lime h-9 px-3.5 inline-flex items-center gap-1.5 text-[13px] cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-black" />
                {busy ? 'Dağıtılıyor...' : 'Otomatik Dağıt'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* 6 View Mode Tabs + View Filter */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] gap-0.5">
          {(
            [
              ['matrix', 'Genel Matris'],
              ['program', 'Bölüm / Sınıf'],
              ['instructor', 'Hoca'],
              ['room', 'Salon'],
              ['list', 'Liste'],
              ['project', 'Proje / Jüri'],
            ] as Array<[ViewMode, string]>
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => {
                setViewMode(mode);
                setViewFilterId('');
              }}
              className={`px-3 py-1.5 rounded-md text-[12px] font-semibold cursor-pointer ${
                viewMode === mode
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {viewMode === 'program' && (
          <select
            value={viewFilterId}
            onChange={(e) => setViewFilterId(e.target.value)}
            className="input-field h-8 px-2.5 text-[12px]"
          >
            <option value="">Tüm Programlar</option>
            {grid.programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>
        )}
        {viewMode === 'instructor' && (
          <select
            value={viewFilterId}
            onChange={(e) => setViewFilterId(e.target.value)}
            className="input-field h-8 px-2.5 text-[12px]"
          >
            <option value="">Tüm Hocalar</option>
            {grid.instructors.map((i) => (
              <option key={i.id} value={i.id}>
                {i.title} {i.full_name}
              </option>
            ))}
          </select>
        )}
        {viewMode === 'room' && (
          <select
            value={viewFilterId}
            onChange={(e) => setViewFilterId(e.target.value)}
            className="input-field h-8 px-2.5 text-[12px]"
          >
            <option value="">Tüm Salonlar</option>
            {grid.rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.code} — {r.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* 3-Region Workspace */}
      <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* 1. Left Pool Panel */}
          <div className="xl:col-span-3 surface-card p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-[13px] font-bold">Ders Havuzu ({poolCourses.length})</h2>
              <label className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={poolProjectOnly}
                  onChange={(e) => setPoolProjectOnly(e.target.checked)}
                />
                Proje/Jüri
              </label>
            </div>
            <input
              type="text"
              value={poolSearch}
              onChange={(e) => setPoolSearch(e.target.value)}
              placeholder="Havuzda ders ara..."
              className="input-field w-full h-8 px-2.5 text-[12px]"
            />
            <div className="space-y-2 max-h-[560px] overflow-y-auto pr-0.5">
              {poolCourses.length === 0 ? (
                <div className="py-8 text-center text-[12px] text-[var(--text-secondary)]">
                  Tüm dersler takvime yerleştirildi.
                </div>
              ) : (
                poolCourses.map((c) => (
                  <DraggablePoolCard
                    key={c.id}
                    course={c}
                    programCode={programMap.get(c.program_id)?.code || ''}
                    deptColor={deptColorForCourse(c)}
                    commonCode={c.common_group_id ? commonMap.get(c.common_group_id)?.code || null : null}
                  />
                ))
              )}
            </div>
          </div>

          {/* 2. Center Calendar / Matrix or List */}
          <div className={selectedExam ? 'xl:col-span-6' : 'xl:col-span-9'}>
            {viewMode === 'list' ? (
              <div className="surface-card overflow-x-auto">
                <table className="w-full text-left border-collapse text-[12px]">
                  <thead className="bg-[var(--bg-subtle)] text-[11px] uppercase text-[var(--text-secondary)]">
                    <tr>
                      <th className="px-3 py-2 border-b border-[var(--border-hairline)]">Tarih / Saat</th>
                      <th className="px-3 py-2 border-b border-[var(--border-hairline)]">Ders</th>
                      <th className="px-3 py-2 border-b border-[var(--border-hairline)]">Salonlar</th>
                      <th className="px-3 py-2 border-b border-[var(--border-hairline)]">Durum</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)]">
                    {visibleExams.map((ex) => {
                      const c = courseMap.get(ex.course_id);
                      if (!c) return null;
                      const st = grid.report.examStatusMap[ex.id] || 'green';
                      return (
                        <tr
                          key={ex.id}
                          onClick={() => setSelectedExamId(ex.id)}
                          className="hover:bg-[var(--bg-subtle)]/50 cursor-pointer"
                        >
                          <td className="px-3 py-2 font-mono tabular-nums">
                            {ex.exam_date} {ex.start_time}
                          </td>
                          <td className="px-3 py-2 font-semibold">
                            {c.code} — {c.name}
                          </td>
                          <td className="px-3 py-2">
                            {ex.rooms.map((r) => `${roomMap.get(r.room_id)?.code || r.room_id} (${r.allocated_count})`).join(', ')}
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                                st === 'red'
                                  ? 'bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]'
                                  : st === 'amber'
                                    ? 'bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)]'
                                    : 'bg-[var(--semantic-success-bg)] text-[var(--semantic-success)]'
                              }`}
                            >
                              {st === 'red' ? 'Çakışma' : st === 'amber' ? 'Uyarı' : 'Uygun'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="surface-card overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="bg-[var(--bg-subtle)]">
                      <th className="p-2 text-[11px] font-semibold text-[var(--text-secondary)] border border-[var(--border-hairline)] w-[72px]">
                        Seans
                      </th>
                      {dates.map((d) => (
                        <th
                          key={d}
                          className="p-2 text-[12px] font-bold text-center border border-[var(--border-hairline)] tabular-nums"
                        >
                          {formatTrDay(d)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {sessions.map((session) => (
                      <tr key={session}>
                        <td className="p-2 text-center font-mono text-[12px] font-bold tabular-nums bg-[var(--bg-subtle)]/50 border border-[var(--border-hairline)]">
                          {session}
                        </td>
                        {dates.map((date) => {
                          const cellExams = visibleExams.filter(
                            (e) => e.exam_date === date && e.start_time === session
                          );
                          const hoverColor =
                            draggingCourseId && schedulerCtx
                              ? evaluatePlacement(schedulerCtx, draggingCourseId, date, session, draggingExamId).status
                              : null;

                          return (
                            <DroppableCell key={`${date}|${session}`} date={date} session={session} hoverColor={hoverColor}>
                              {cellExams.map((ex) => {
                                const c = courseMap.get(ex.course_id);
                                if (!c) return null;
                                const rCodes = ex.rooms
                                  .map((r) => roomMap.get(r.room_id)?.code || `#${r.room_id}`)
                                  .join(' + ');
                                return (
                                  <DraggableExamCard
                                    key={ex.id}
                                    exam={ex}
                                    course={c}
                                    roomCodes={rCodes}
                                    deptColor={deptColorForCourse(c)}
                                    status={grid.report.examStatusMap[ex.id] || 'green'}
                                    selected={selectedExamId === ex.id}
                                    onSelect={() => setSelectedExamId(ex.id)}
                                  />
                                );
                              })}
                            </DroppableCell>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Live Issues List (if any) */}
            {grid.report.issues.length > 0 && (
              <div className="surface-card p-3.5 mt-4 space-y-1.5">
                <div className="text-[12px] font-bold">Doğrulama Raporu ({grid.report.issues.length})</div>
                <div className="space-y-1 max-h-40 overflow-y-auto text-[12px]">
                  {grid.report.issues.map((iss, idx) => (
                    <div
                      key={idx}
                      className={`px-2.5 py-1.5 rounded flex items-center justify-between gap-2 ${
                        iss.severity === 'critical'
                          ? 'bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]'
                          : 'bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)]'
                      }`}
                    >
                      <span>{iss.message}</span>
                      {canEdit && iss.examIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleQuickResolveIssue(iss.examIds[0])}
                          className="px-2 py-0.5 rounded-md bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)] text-[11px] font-semibold hover:bg-[var(--bg-subtle)] shrink-0 cursor-pointer"
                        >
                          Otomatik Çöz
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 3. Right Inspector Drawer */}
          {selectedExam && (() => {
            const c = courseMap.get(selectedExam.course_id);
            if (!c) return null;
            const totalAlloc = selectedExam.rooms.reduce((s, r) => s + r.allocated_count, 0);

            return (
              <div className="xl:col-span-3 surface-card p-4 space-y-4">
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-[var(--border-hairline)]">
                  <div className="min-w-0">
                    <div className="font-mono text-[12px] font-bold">{c.code}</div>
                    <div className="text-[14px] font-bold leading-snug">{c.name}</div>
                    <div className="text-[11px] text-[var(--text-secondary)] tabular-nums mt-0.5">
                      {selectedExam.exam_date} • {selectedExam.start_time} ({selectedExam.duration_min} dk) • {c.student_count} öğr
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedExamId(null)}
                    className="p-1 rounded hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Pin & Remove Actions */}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => togglePin(selectedExam)}
                    className="flex-1 h-8 px-2.5 rounded-lg border border-[var(--border-hairline)] text-[12px] font-medium inline-flex items-center justify-center gap-1.5 hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    {selectedExam.is_pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                    {selectedExam.is_pinned ? 'Kilidi Aç' : 'Kilitle'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await performMove(selectedExam.course_id, null, null, true);
                      setSelectedExamId(null);
                    }}
                    className="h-8 px-2.5 rounded-lg border border-[var(--border-hairline)] text-[12px] text-[var(--semantic-danger)] hover:bg-[var(--semantic-danger-bg)] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Havuza Al
                  </button>
                </div>

                {selectedExam.is_modified && selectedExam.previous_snapshot && (
                  <div className="p-2.5 rounded-lg text-[11px] bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)]">
                    <strong>Revizyon:</strong> Önceki saat {selectedExam.previous_snapshot.exam_date}{' '}
                    {selectedExam.previous_snapshot.start_time}
                  </div>
                )}

                {/* Multi-Room Allocation Editor */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-bold">Salon Bölme</span>
                    <span className="tabular-nums text-[var(--text-secondary)]">
                      {totalAlloc} / {c.student_count} öğr
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {selectedExam.rooms.map((alloc, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <select
                          value={alloc.room_id}
                          onChange={(e) => {
                            const next = selectedExam.rooms.map((r, i) =>
                              i === idx ? { ...r, room_id: Number(e.target.value) } : r
                            );
                            saveRoomsForExam(selectedExam, next);
                          }}
                          className="input-field flex-1 h-8 px-2 text-[11px]"
                        >
                          {grid.rooms.map((rm) => (
                            <option key={rm.id} value={rm.id}>
                              {rm.code} ({rm.exam_capacity})
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={0}
                          value={alloc.allocated_count}
                          onChange={(e) => {
                            const next = selectedExam.rooms.map((r, i) =>
                              i === idx ? { ...r, allocated_count: Number(e.target.value) } : r
                            );
                            saveRoomsForExam(selectedExam, next);
                          }}
                          className="input-field w-14 h-8 px-1.5 text-[11px] tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            saveRoomsForExam(
                              selectedExam,
                              selectedExam.rooms.filter((_, i) => i !== idx)
                            )
                          }
                          className="p-1 text-[var(--text-secondary)] hover:text-[var(--semantic-danger)] cursor-pointer"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const unused = grid.rooms.find(
                        (rm) => rm.status === 'active' && !selectedExam.rooms.some((r) => r.room_id === rm.id)
                      );
                      if (unused) {
                        saveRoomsForExam(selectedExam, [
                          ...selectedExam.rooms,
                          { room_id: unused.id, allocated_count: Math.max(1, c.student_count - totalAlloc) },
                        ]);
                      }
                    }}
                    className="w-full h-7 rounded border border-dashed border-[var(--border-hairline)] text-[11px] font-medium hover:bg-[var(--bg-subtle)] inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    Ek Salon Ekle
                  </button>
                </div>

                {/* Invigilators */}
                <div className="space-y-1.5">
                  <div className="text-[12px] font-bold">Gözetmenler</div>
                  <div className="flex flex-wrap gap-1">
                    {grid.instructors
                      .filter((i) => i.can_invigilate)
                      .map((inst) => {
                        const active = selectedExam.invigilators.some((iv) => iv.instructor_id === inst.id);
                        return (
                          <button
                            key={inst.id}
                            type="button"
                            onClick={() => {
                              const next = active
                                ? selectedExam.invigilators.filter((iv) => iv.instructor_id !== inst.id)
                                : [
                                    ...selectedExam.invigilators,
                                    {
                                      room_id: selectedExam.rooms[0]?.room_id ?? null,
                                      instructor_id: inst.id,
                                      role: 'primary' as const,
                                    },
                                  ];
                              saveInvigilatorsForExam(selectedExam, next);
                            }}
                            className={`px-2 py-0.5 rounded text-[10px] border cursor-pointer ${
                              active
                                ? 'bg-[#CCFF00] text-black border-black/20 font-semibold'
                                : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {inst.full_name}
                          </button>
                        );
                      })}
                  </div>
                </div>

                {/* Empty Slot Suggestions */}
                <div className="space-y-1.5">
                  <div className="text-[12px] font-bold">Boş Yer Önerileri</div>
                  <div className="space-y-1 max-h-40 overflow-y-auto">
                    {suggestions.slice(0, 6).map((s, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-[var(--bg-subtle)] text-[11px]"
                      >
                        <div className="tabular-nums">
                          <span
                            className={`inline-block w-2 h-2 rounded-full mr-1.5 ${
                              s.status === 'green'
                                ? 'bg-[var(--semantic-success)]'
                                : s.status === 'amber'
                                  ? 'bg-[var(--semantic-warning)]'
                                  : 'bg-[var(--semantic-danger)]'
                            }`}
                          />
                          {formatTrDay(s.exam_date)} • {s.start_time}
                        </div>
                        <button
                          type="button"
                          onClick={() => performMove(selectedExam.course_id, s.exam_date, s.start_time, true)}
                          className="text-[11px] font-semibold text-[var(--semantic-info)] hover:underline cursor-pointer"
                        >
                          Taşı
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Revision Note */}
                <div className="space-y-1.5">
                  <div className="text-[12px] font-bold">Revizyon / Sınav Notu</div>
                  <textarea
                    rows={2}
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Özel not veya değişiklik gerekçesi..."
                    className="input-field w-full p-2 text-[12px]"
                  />
                  <button
                    type="button"
                    onClick={() => saveNoteForExam(selectedExam)}
                    className="h-7 px-3 rounded border border-[var(--border-hairline)] text-[11px] font-medium hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    Notu Kaydet
                  </button>
                </div>
              </div>
            );
          })()}
        </div>

        <DragOverlay>
          {draggingCourseId && courseMap.get(draggingCourseId) ? (
            <div className="p-2.5 rounded-lg border border-black/20 bg-[#CCFF00] text-black font-bold text-[12px] shadow-md">
              {courseMap.get(draggingCourseId)!.code} — {courseMap.get(draggingCourseId)!.name}
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {/* New / Clone Draft Modal */}
      {newDraftOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" onClick={() => setNewDraftOpen(false)}>
          <form
            onSubmit={handleCreateDraft}
            onClick={(e) => e.stopPropagation()}
            className="surface-card w-full max-w-md p-5 space-y-4"
          >
            <h2 className="text-[16px] font-bold">Yeni Taslak Oluştur</h2>
            <div>
              <label className="block text-[12px] text-[var(--text-secondary)] mb-1">Taslak Adı *</label>
              <input
                required
                value={newDraftForm.name}
                onChange={(e) => setNewDraftForm({ ...newDraftForm, name: e.target.value })}
                className="input-field w-full h-9 px-3 text-[13px]"
              />
            </div>
            <div>
              <label className="block text-[12px] text-[var(--text-secondary)] mb-1">Sürüm Etiketi</label>
              <input
                value={newDraftForm.version_label}
                onChange={(e) => setNewDraftForm({ ...newDraftForm, version_label: e.target.value })}
                className="input-field w-full h-9 px-3 text-[13px] font-mono"
              />
            </div>
            <label className="flex items-center gap-2 text-[13px] cursor-pointer">
              <input
                type="checkbox"
                checked={newDraftForm.clone}
                onChange={(e) => setNewDraftForm({ ...newDraftForm, clone: e.target.checked })}
              />
              Mevcut taslaktaki yerleşimleri kopyala
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setNewDraftOpen(false)} className="h-9 px-4 rounded-lg border border-[var(--border-hairline)] text-[13px] cursor-pointer">
                İptal
              </button>
              <button type="submit" className="btn-lime h-9 px-4 text-[13px] cursor-pointer">
                Oluştur
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Draft Diff Modal */}
      {diffOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" onClick={() => setDiffOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="surface-card w-full max-w-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-bold">Taslak Karşılaştırma</h2>
              <button type="button" onClick={() => setDiffOpen(false)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <select
              value={diffTargetId ?? ''}
              onChange={(e) => runDiff(Number(e.target.value))}
              className="input-field w-full h-9 px-3 text-[13px]"
            >
              {drafts
                .filter((d) => d.id !== selectedDraftId)
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    Karşılaştırılan: {d.name} ({d.version_label})
                  </option>
                ))}
            </select>
            <div className="max-h-72 overflow-y-auto divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] rounded-lg text-[12px]">
              {diffRows.length === 0 ? (
                <div className="p-6 text-center text-[var(--text-secondary)]">İki taslak arasında fark bulunmuyor.</div>
              ) : (
                diffRows.map((row, idx) => (
                  <div key={idx} className="p-2.5 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-bold mr-1.5">{row.course_code}</span>
                      <span>{row.course_name}</span>
                    </div>
                    <div className="tabular-nums text-[11px] text-[var(--text-secondary)]">
                      {row.from || 'Havuz'} → <strong className="text-[var(--text-primary)]">{row.to || 'Havuz'}</strong>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
