import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Maximize2,
  Printer,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  DOC_THEME_LABELS,
  EXAM_TYPE_LABELS,
  formatTrDate,
  getActiveExamDates,
  type CourseDTO,
  type DepartmentDTO,
  type DocTheme,
  type ExamTermDTO,
  type InstructorDTO,
  type ProgramDTO,
  type RoomDTO,
  type ScheduledExamInput,
} from '@sinav-panel/shared';
import { apiFetch } from '../lib/api';
import { useSettingsStore } from '../store/settingsStore';
import { DOC_THEME_PALETTES, DocumentFooter, DocumentHeader } from '../components/DocumentHeader';

interface DraftMeta {
  id: number;
  name: string;
  version_label: string;
  status: 'draft' | 'published';
  public_code: string;
}

interface HydratedExam extends ScheduledExamInput {
  is_modified: boolean;
  previous_snapshot: { exam_date: string; start_time: string } | null;
  note: string | null;
}

interface GridPayload {
  draft: DraftMeta;
  term: ExamTermDTO;
  departments: DepartmentDTO[];
  programs: ProgramDTO[];
  courses: CourseDTO[];
  rooms: RoomDTO[];
  instructors: InstructorDTO[];
  exams: HydratedExam[];
}

type PrintTemplate = 'matrix' | 'program' | 'instructor' | 'room';
type AxisMode = 'day-x-session' | 'session-x-day';
type DensityMode = 'compact' | 'normal' | 'comfortable';

// Exact A4 CSS pixel dimensions at 96 DPI (with 7mm landscape / 10mm portrait margins)
const A4_LANDSCAPE_W_PX = 1070; // 283mm printable width
const A4_LANDSCAPE_H_PX = 740;  // 196mm printable height
const A4_PORTRAIT_W_PX = 718;   // 190mm printable width
const A4_PORTRAIT_H_PX = 1047;  // 277mm printable height

function formatTrDayHeader(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  return d.toLocaleDateString('tr-TR', { weekday: 'short', day: '2-digit', month: '2-digit' });
}

function safeExcelCell(val: string): string {
  return /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
}

function sortExamsChronologically(exams: HydratedExam[]): HydratedExam[] {
  return [...exams].sort((a, b) =>
    a.exam_date !== b.exam_date ? a.exam_date.localeCompare(b.exam_date) : a.start_time.localeCompare(b.start_time)
  );
}

/**
 * Scaled A4 Sheet Host:
 * Scales the real A4 paper to fit 100% cleanly inside the preview stage (zero horizontal overflow or cutoff!),
 * while printing at true 100% vector A4 resolution via @media print.
 */
function ScaledPaperSheet({
  paperWidthPx,
  paperMinHeightPx,
  previewScale,
  printZoom = 1,
  pageBreakAfter = false,
  contentRef,
  children,
}: {
  paperWidthPx: number;
  paperMinHeightPx: number;
  previewScale: number;
  printZoom?: number;
  pageBreakAfter?: boolean;
  contentRef?: React.RefObject<HTMLDivElement | null>;
  children: React.ReactNode;
}) {
  const innerSheetRef = useRef<HTMLDivElement>(null);
  const [sheetHeightPx, setSheetHeightPx] = useState(paperMinHeightPx);

  useEffect(() => {
    const el = innerSheetRef.current;
    if (!el) return;
    const measure = () => setSheetHeightPx(Math.max(paperMinHeightPx, el.offsetHeight));
    measure();
    const obs = new ResizeObserver(measure);
    obs.observe(el);
    return () => obs.disconnect();
  }, [paperMinHeightPx, children]);

  return (
    <div
      className={`print-scale-wrapper mx-auto relative ${pageBreakAfter ? 'print-page-break' : ''}`}
      style={{
        width: Math.round(paperWidthPx * previewScale),
        height: Math.round(sheetHeightPx * previewScale),
      }}
    >
      <div
        className="print-scale-inner origin-top-left"
        style={{
          width: paperWidthPx,
          transform: `scale(${previewScale})`,
        }}
      >
        <div
          ref={innerSheetRef}
          className="print-sheet bg-white text-[#0D0D0F] border border-[#CBD5E1] shadow-[0_12px_36px_rgba(0,0,0,0.22)] rounded-[2px] p-5 flex flex-col justify-between"
          style={{
            width: paperWidthPx,
            minHeight: paperMinHeightPx,
            zoom: printZoom < 1 ? printZoom : undefined,
          }}
        >
          <div ref={contentRef} className="w-full flex flex-col justify-between flex-1">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

export function PrintStudioPage() {
  const settings = useSettingsStore((s) => s.settings);
  const activeTermId = useSettingsStore((s) => s.activeTermId);
  const termsLoaded = useSettingsStore((s) => s.termsLoaded);

  const [drafts, setDrafts] = useState<DraftMeta[]>([]);
  const [selectedDraftId, setSelectedDraftId] = useState<number | null>(null);
  const [grid, setGrid] = useState<GridPayload | null>(null);

  // Studio controls
  const [template, setTemplate] = useState<PrintTemplate>('matrix');
  const [docTheme, setDocTheme] = useState<DocTheme>(settings?.default_doc_theme || 'corporate');
  const [axis, setAxis] = useState<AxisMode>('session-x-day');
  const [density, setDensity] = useState<DensityMode>('normal');
  const [scopeFilterId, setScopeFilterId] = useState<string>('');
  const [customTitle, setCustomTitle] = useState('');

  // Toggles
  const [showLogo, setShowLogo] = useState(true);
  const [showHeader, setShowHeader] = useState(true);
  const [showQr, setShowQr] = useState(true);
  const [showMetrics, setShowMetrics] = useState(true);
  const [showChangesBox, setShowChangesBox] = useState(true);
  const [showInvigilators, setShowInvigilators] = useState(true);
  const [showProgramBadge, setShowProgramBadge] = useState(true);
  const [hideEmptyDates, setHideEmptyDates] = useState(false);
  const [autoFitOnePage, setAutoFitOnePage] = useState(true);
  const [showRules, setShowRules] = useState(true);
  const [showSignatories, setShowSignatories] = useState(true);
  const [showStudioCredit, setShowStudioCredit] = useState(Boolean(settings?.show_studio_credit_in_docs));

  // Responsive preview zoom & accurate content height measurement
  const stageRef = useRef<HTMLDivElement>(null);
  const matrixContentRef = useRef<HTMLDivElement>(null);
  const [stageWidth, setStageWidth] = useState(900);
  const [zoomMode, setZoomMode] = useState<'fit' | number>('fit');
  const [matrixContentHeight, setMatrixContentHeight] = useState(0);

  useEffect(() => {
    if (settings) {
      setDocTheme(settings.default_doc_theme);
      setShowStudioCredit(settings.show_studio_credit_in_docs);
    }
  }, [settings]);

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
    }
  }, [activeTermId, termsLoaded]);

  useEffect(() => {
    loadDrafts();
  }, [loadDrafts]);

  useEffect(() => {
    if (!selectedDraftId) {
      setGrid(null);
      return;
    }
    apiFetch<GridPayload>(`/api/scheduler/drafts/${selectedDraftId}/grid`)
      .then((res) => setGrid(res))
      .catch(() => setGrid(null));
  }, [selectedDraftId]);

  // Track preview stage width for zero-overflow auto-fit scaling
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => setStageWidth(Math.max(320, el.clientWidth - 32));
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, [grid]);

  // Measure ACTUAL inner content height of the matrix (not minHeight!) to detect real A4 overflow
  useEffect(() => {
    const el = matrixContentRef.current;
    if (!el || template !== 'matrix') {
      setMatrixContentHeight(0);
      return;
    }
    const measure = () => {
      // Sum actual rendered children height (excluding flex spacer)
      let total = 40; // p-5 top+bottom padding (20px * 2)
      for (const child of Array.from(el.children)) {
        const htmlEl = child as HTMLElement;
        const style = window.getComputedStyle(htmlEl);
        total +=
          htmlEl.offsetHeight +
          parseFloat(style.marginTop || '0') +
          parseFloat(style.marginBottom || '0');
      }
      setMatrixContentHeight(Math.round(total));
    };
    const raf = requestAnimationFrame(measure);
    const obs = new ResizeObserver(measure);
    obs.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      obs.disconnect();
    };
  }, [
    grid,
    template,
    axis,
    density,
    scopeFilterId,
    showHeader,
    showMetrics,
    showRules,
    showSignatories,
    showChangesBox,
    showInvigilators,
    showProgramBadge,
    hideEmptyDates,
  ]);

  const courseMap = useMemo(() => new Map((grid?.courses || []).map((c) => [c.id, c])), [grid]);
  const programMap = useMemo(() => new Map((grid?.programs || []).map((p) => [p.id, p])), [grid]);
  const deptMap = useMemo(() => new Map((grid?.departments || []).map((d) => [d.id, d])), [grid]);
  const roomMap = useMemo(() => new Map((grid?.rooms || []).map((r) => [r.id, r])), [grid]);
  const instMap = useMemo(() => new Map((grid?.instructors || []).map((i) => [i.id, i])), [grid]);

  const filteredExams = useMemo(() => {
    if (!grid) return [];
    return grid.exams.filter((ex) => {
      const c = courseMap.get(ex.course_id);
      if (!c) return false;
      if (!scopeFilterId) return true;
      const id = Number(scopeFilterId);
      if (template === 'program') return c.program_id === id;
      if (template === 'instructor') {
        return c.instructor_ids.includes(id) || ex.invigilators.some((i) => i.instructor_id === id);
      }
      if (template === 'room') return ex.rooms.some((r) => r.room_id === id);
      const prog = programMap.get(c.program_id);
      return prog?.department_id === id;
    });
  }, [grid, courseMap, programMap, scopeFilterId, template]);

  const allDates = useMemo(() => {
    if (!grid) return [];
    const list: string[] = [];
    const cur = new Date(`${grid.term.start_date}T12:00:00Z`);
    const last = new Date(`${grid.term.end_date}T12:00:00Z`);
    let guard = 0;
    while (cur <= last && guard < 120) {
      list.push(cur.toISOString().slice(0, 10));
      cur.setUTCDate(cur.getUTCDate() + 1);
      guard++;
    }
    if (!hideEmptyDates) return list;
    const usedDates = new Set(filteredExams.map((e) => e.exam_date));
    const nonEmpty = list.filter((d) => usedDates.has(d));
    return nonEmpty.length > 0 ? nonEmpty : list;
  }, [grid, hideEmptyDates, filteredExams]);

  const exportFormattedExcel = async () => {
    if (!grid) return;
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    wb.creator = settings?.institution_name || 'Biga Meslek Yüksekokulu';
    const ws = wb.addWorksheet('Sınav Programı', {
      pageSetup: {
        paperSize: 9,
        orientation: 'landscape',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
      },
    });

    ws.mergeCells('A1:G1');
    const titleCell = ws.getCell('A1');
    titleCell.value = safeExcelCell(
      customTitle.trim() ||
        `${settings?.university_name || 'Çanakkale Onsekiz Mart Üniversitesi'} — ${
          settings?.institution_name || 'Biga Meslek Yüksekokulu'
        } (${grid.term.academic_year} ${grid.term.semester} ${grid.term.exam_kind})`
    );
    titleCell.font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
    titleCell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: docTheme === 'corporate' ? 'FF0F2744' : 'FF0D0D0F' },
    };
    titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getRow(1).height = 28;

    const headers = ['Tarih', 'Saat', 'Program', 'Ders Kodu & Adı', 'Süre / Tür', 'Salonlar', 'Gözetmenler'];
    const headerRow = ws.addRow(headers);
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF334155' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = {
        top: { style: 'thin' },
        left: { style: 'thin' },
        bottom: { style: 'thin' },
        right: { style: 'thin' },
      };
    });
    headerRow.height = 22;

    const sortedExams = sortExamsChronologically(filteredExams);
    sortedExams.forEach((ex, idx) => {
      const c = courseMap.get(ex.course_id);
      if (!c) return;
      const prog = programMap.get(c.program_id);
      const rStr = ex.rooms
        .map((r) => `${roomMap.get(r.room_id)?.code || `#${r.room_id}`} (${r.allocated_count})`)
        .join(', ');
      const invStr = showInvigilators
        ? ex.invigilators
            .map((iv) => {
              const i = instMap.get(iv.instructor_id);
              return i ? `${i.title} ${i.full_name}` : '';
            })
            .filter(Boolean)
            .join(', ')
        : '—';

      const row = ws.addRow([
        formatTrDate(ex.exam_date),
        ex.start_time,
        safeExcelCell(prog ? `${prog.code} — ${prog.name}` : ''),
        safeExcelCell(`${c.code} ${c.name}`),
        `${ex.duration_min} dk / ${EXAM_TYPE_LABELS[c.exam_type]}`,
        safeExcelCell(rStr || '—'),
        safeExcelCell(invStr || '—'),
      ]);
      row.eachCell((cell) => {
        cell.font = { size: 10 };
        cell.alignment = { vertical: 'middle', wrapText: true };
        if (idx % 2 === 1) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
        }
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        };
      });
    });

    ws.columns = [
      { width: 13 },
      { width: 9 },
      { width: 28 },
      { width: 32 },
      { width: 16 },
      { width: 22 },
      { width: 28 },
    ];

    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Biga-MYO-${grid.term.academic_year}-${grid.term.exam_kind}-Program.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!grid) {
    return (
      <div className="surface-card p-10 text-center text-[13px] text-[var(--text-secondary)]">
        Baskı Stüdyosu için aktif bir sınav taslağı bulunamadı.
      </div>
    );
  }

  const pal = DOC_THEME_PALETTES[docTheme];
  const excludedSet = new Set(grid.term.excluded_dates || []);
  const activeDates = getActiveExamDates(grid.term);
  const modifiedExams = filteredExams.filter((e) => e.is_modified);

  const paperW = template === 'matrix' ? A4_LANDSCAPE_W_PX : A4_PORTRAIT_W_PX;
  const paperH = template === 'matrix' ? A4_LANDSCAPE_H_PX : A4_PORTRAIT_H_PX;

  // Compute responsive preview scale (never overflows right side!)
  const fitScale = Math.min(1, Math.max(0.45, stageWidth / paperW));
  const previewScale = zoomMode === 'fit' ? fitScale : zoomMode;

  // Real overflow detection against A4 landscape printable height (740px)
  const isOverflowing = template === 'matrix' && matrixContentHeight > A4_LANDSCAPE_H_PX + 8;
  const autoPrintZoom =
    template === 'matrix' && autoFitOnePage && matrixContentHeight > A4_LANDSCAPE_H_PX
      ? Math.max(0.65, Number((A4_LANDSCAPE_H_PX / matrixContentHeight).toFixed(3)))
      : 1;

  const densityClass =
    density === 'compact'
      ? 'text-[8px] p-1 leading-tight'
      : density === 'comfortable'
        ? 'text-[10.5px] p-2'
        : 'text-[9px] p-1.5 leading-snug';

  const termLabel = `${grid.term.academic_year} ${grid.term.semester} — ${grid.term.exam_kind}`;
  const docTitleMap: Record<PrintTemplate, string> = {
    matrix: 'GENEL SINAV PROGRAMI MATRİSİ',
    program: 'BÖLÜM / PROGRAM SINAV ÇİZELGESİ',
    instructor: 'ÖĞRETİM ELEMANI GÖREV ÇİZELGESİ',
    room: 'SINAV SALONU KAPI PROGRAMI',
  };
  const resolvedDocTitle = customTitle.trim() || docTitleMap[template];

  // Grouped A4 portrait pages for templates 2, 3, 4
  const groupedSheets: Array<{ title: string; subtitle: string; items: HydratedExam[] }> = [];
  if (template === 'program') {
    for (const p of grid.programs) {
      if (scopeFilterId && p.id !== Number(scopeFilterId)) continue;
      const items = sortExamsChronologically(
        filteredExams.filter((e) => courseMap.get(e.course_id)?.program_id === p.id)
      );
      if (items.length > 0) {
        groupedSheets.push({
          title: `${p.code} — ${p.name}`,
          subtitle: `${p.grade_level}. Sınıf (${p.education_type === 'IO' ? 'İkinci Öğretim' : 'Normal Öğretim'})`,
          items,
        });
      }
    }
  } else if (template === 'instructor') {
    for (const i of grid.instructors) {
      if (scopeFilterId && i.id !== Number(scopeFilterId)) continue;
      const items = sortExamsChronologically(
        filteredExams.filter(
          (e) =>
            courseMap.get(e.course_id)?.instructor_ids.includes(i.id) ||
            e.invigilators.some((iv) => iv.instructor_id === i.id)
        )
      );
      if (items.length > 0) {
        groupedSheets.push({
          title: `${i.title} ${i.full_name}`,
          subtitle: `Toplam ${items.length} sınav görevi`,
          items,
        });
      }
    }
  } else if (template === 'room') {
    for (const r of grid.rooms) {
      if (scopeFilterId && r.id !== Number(scopeFilterId)) continue;
      const items = sortExamsChronologically(
        filteredExams.filter((e) => e.rooms.some((a) => a.room_id === r.id))
      );
      if (items.length > 0) {
        groupedSheets.push({
          title: `${r.code} — ${r.name}`,
          subtitle: `${r.building} • Sınav Kapasitesi: ${r.exam_capacity} öğrenci`,
          items,
        });
      }
    }
  }

  const totalPages = template === 'matrix' ? 1 : Math.max(1, groupedSheets.length);

  return (
    <div className="print-layout-grid grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Dynamic @page Orientation Rule */}
      <style media="print">{`
        @page {
          size: A4 ${template === 'matrix' ? 'landscape' : 'portrait'};
          margin: ${template === 'matrix' ? '7mm' : '10mm'};
        }
      `}</style>

      {/* Left Control Panel (hidden on print) */}
      <div className="no-print xl:col-span-3 surface-card p-4 space-y-4">
        <div>
          <h1 className="text-[17px] font-bold">Baskı & Tasarım Stüdyosu</h1>
          <p className="text-[11px] text-[var(--text-secondary)]">
            A4 {template === 'matrix' ? 'Yatay (297×210 mm)' : 'Dikey (210×297 mm)'} vektörel PDF ve biçimli Excel çıktısı.
          </p>
        </div>

        <div className="space-y-3 text-[12px]">
          <div>
            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">Taslak</label>
            <select
              value={selectedDraftId ?? ''}
              onChange={(e) => setSelectedDraftId(Number(e.target.value))}
              className="input-field w-full h-8 px-2"
            >
              {drafts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.version_label})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">Şablon</label>
            <select
              value={template}
              onChange={(e) => {
                setTemplate(e.target.value as PrintTemplate);
                setScopeFilterId('');
                setZoomMode('fit');
              }}
              className="input-field w-full h-8 px-2"
            >
              <option value="matrix">1. Genel Yatay Matris (A4 Yatay)</option>
              <option value="program">2. Bölüm / Sınıf Ayrı Sayfa (A4 Dikey)</option>
              <option value="instructor">3. Hoca Görev Çizelgesi (A4 Dikey)</option>
              <option value="room">4. Salon Kapı Programı (A4 Dikey)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">Belge Teması</label>
            <div className="grid grid-cols-3 gap-1">
              {(['corporate', 'odak', 'mono'] as DocTheme[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setDocTheme(t)}
                  className={`py-1.5 px-1 rounded border text-[10px] font-semibold cursor-pointer ${
                    docTheme === t
                      ? 'bg-[#CCFF00] text-black border-black/20'
                      : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
                  }`}
                >
                  {DOC_THEME_LABELS[t].split(' ')[0]}
                </button>
              ))}
            </div>
          </div>

          {template === 'matrix' && (
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">Eksen Yönü</label>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => setAxis('session-x-day')}
                  className={`py-1.5 rounded border text-[11px] font-medium cursor-pointer ${
                    axis === 'session-x-day'
                      ? 'bg-[var(--bg-subtle)] border-[var(--text-primary)] font-semibold'
                      : 'border-[var(--border-hairline)]'
                  }`}
                >
                  Saat × Gün
                </button>
                <button
                  type="button"
                  onClick={() => setAxis('day-x-session')}
                  className={`py-1.5 rounded border text-[11px] font-medium cursor-pointer ${
                    axis === 'day-x-session'
                      ? 'bg-[var(--bg-subtle)] border-[var(--text-primary)] font-semibold'
                      : 'border-[var(--border-hairline)]'
                  }`}
                >
                  Gün × Saat
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">Yoğunluk / Font</label>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ['compact', 'Sıkı'],
                  ['normal', 'Normal'],
                  ['comfortable', 'Geniş'],
                ] as Array<[DensityMode, string]>
              ).map(([m, lbl]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDensity(m)}
                  className={`py-1 rounded border text-[11px] cursor-pointer ${
                    density === m
                      ? 'bg-[var(--bg-subtle)] border-[var(--text-primary)] font-semibold'
                      : 'border-[var(--border-hairline)]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">Kısmi Çıktı Filtresi</label>
            <select
              value={scopeFilterId}
              onChange={(e) => setScopeFilterId(e.target.value)}
              className="input-field w-full h-8 px-2"
            >
              <option value="">Tümü</option>
              {template === 'matrix' &&
                grid.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    Bölüm: {d.name}
                  </option>
                ))}
              {template === 'program' &&
                grid.programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              {template === 'instructor' &&
                grid.instructors.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.title} {i.full_name}
                  </option>
                ))}
              {template === 'room' &&
                grid.rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.code} — {r.name}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
              Özel Belge Başlığı (İsteğe Bağlı)
            </label>
            <input
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder={docTitleMap[template]}
              className="input-field w-full h-8 px-2.5 text-[11.5px]"
            />
          </div>

          {/* Toggles */}
          <div className="pt-2 border-t border-[var(--border-hairline)] space-y-1.5">
            {(
              [
                ['Logo Göster', showLogo, setShowLogo],
                ['Üst Antet & Kimlik', showHeader, setShowHeader],
                ['QR Kod (Canlı Portal)', showQr, setShowQr],
                ['Özet Metrik Kutuları', showMetrics, setShowMetrics],
                ['Gözetmen İsimleri', showInvigilators, setShowInvigilators],
                ...(template === 'matrix'
                  ? ([
                      ['Program Kodu Rozeti', showProgramBadge, setShowProgramBadge],
                      ['Boş Günleri Gizle', hideEmptyDates, setHideEmptyDates],
                      ['Tek A4 Sayfaya Sığdır', autoFitOnePage, setAutoFitOnePage],
                    ] as Array<[string, boolean, (v: boolean) => void]>)
                  : []),
                ['Değişiklik Kutusu', showChangesBox, setShowChangesBox],
                ['Sınav Kuralları', showRules, setShowRules],
                ['İmza Bloğu', showSignatories, setShowSignatories],
                ['Sayın Studio İmzası', showStudioCredit, setShowStudioCredit],
              ] as Array<[string, boolean, (v: boolean) => void]>
            ).map(([label, val, setter]) => (
              <label key={label} className="flex items-center justify-between cursor-pointer text-[12px]">
                <span>{label}</span>
                <input type="checkbox" checked={val} onChange={(e) => setter(e.target.checked)} />
              </label>
            ))}
          </div>
        </div>

        {/* Accurate A4 Fit Status */}
        {template === 'matrix' && (
          isOverflowing ? (
            <div className="p-2.5 rounded-lg bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)] text-[11px] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                İçerik yüksekliği A4 yatay sınırını ({A4_LANDSCAPE_H_PX}px) aşıyor ({matrixContentHeight}px).{' '}
                {autoFitOnePage
                  ? `Otomatik ölçekleme (%${Math.round(autoPrintZoom * 100)}) ile tek A4 sayfasına sığdırıldı.`
                  : 'Tek A4 Sayfaya Sığdır veya Sıkı yoğunluk açabilirsiniz.'}
              </span>
            </div>
          ) : (
            <div className="p-2.5 rounded-lg bg-[var(--semantic-success-bg)] text-[var(--semantic-success)] text-[11px] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Tek A4 yatay sayfasına tam sığıyor ({matrixContentHeight || '—'}px / {A4_LANDSCAPE_H_PX}px).</span>
            </div>
          )
        )}

        {/* Export Buttons */}
        <div className="space-y-2 pt-2 border-t border-[var(--border-hairline)]">
          <button
            type="button"
            onClick={() => window.print()}
            className="btn-lime w-full h-9 inline-flex items-center justify-center gap-2 text-[13px] cursor-pointer"
          >
            <Printer className="w-4 h-4 text-black" />
            Vektörel PDF / Yazdır
          </button>
          <button
            type="button"
            onClick={exportFormattedExcel}
            className="w-full h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[12px] font-semibold inline-flex items-center justify-center gap-2 hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-[var(--semantic-success)]" />
            Biçimli Excel (.xlsx) İndir
          </button>
        </div>
      </div>

      {/* Right Preview Stage with Auto-Fit Scaling & Zoom Toolbar */}
      <div className="print-preview-host xl:col-span-9 space-y-3 min-w-0">
        {/* Preview Stage Toolbar (hidden on print) */}
        <div className="no-print surface-card px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <div className="flex items-center gap-2 tabular-nums">
            <span className="px-2 py-0.5 rounded-md bg-[var(--bg-subtle)] font-semibold">
              {template === 'matrix' ? 'A4 Yatay • 297×210 mm' : 'A4 Dikey • 210×297 mm'}
            </span>
            <span className="text-[var(--text-secondary)]">
              {totalPages} Sayfa • {filteredExams.length} Sınav
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setZoomMode('fit')}
              className={`h-7 px-2.5 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                zoomMode === 'fit'
                  ? 'bg-[#CCFF00] text-black border-black/20'
                  : 'border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <Maximize2 className="w-3 h-3" />
              Ekrana Sığdır
            </button>
            <button
              type="button"
              onClick={() => setZoomMode((z) => Math.max(0.45, Number(((z === 'fit' ? fitScale : z) - 0.1).toFixed(2))))}
              title="Uzaklaştır"
              className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="w-12 text-center font-mono text-[11px] tabular-nums">
              %{Math.round(previewScale * 100)}
            </span>
            <button
              type="button"
              onClick={() => setZoomMode((z) => Math.min(1.25, Number(((z === 'fit' ? fitScale : z) + 0.1).toFixed(2))))}
              title="Yakınlaştır"
              className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Drafting Canvas Stage */}
        <div
          ref={stageRef}
          className="print-preview-host rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/70 p-4 overflow-x-auto space-y-6"
        >
          {/* TEMPLATE 1: A4 LANDSCAPE MATRIX */}
          {template === 'matrix' && (
            <ScaledPaperSheet
              paperWidthPx={paperW}
              paperMinHeightPx={paperH}
              previewScale={previewScale}
              printZoom={autoPrintZoom}
              contentRef={matrixContentRef}
            >
              <div>
                {showHeader && (
                  <DocumentHeader
                    theme={docTheme}
                    universityName={settings?.university_name || 'Çanakkale Onsekiz Mart Üniversitesi'}
                    institutionName={settings?.institution_name || 'Biga Meslek Yüksekokulu'}
                    documentTitle={resolvedDocTitle}
                    termLabel={termLabel}
                    versionLabel={grid.draft.version_label}
                    publicCode={grid.draft.public_code}
                    showLogo={showLogo}
                    showQr={showQr}
                  />
                )}

                {showMetrics && (
                  <div className="grid grid-cols-4 gap-2 mb-2.5 tabular-nums">
                    {[
                      ['Toplam Sınav', String(filteredExams.length)],
                      ['Sınav Günü', String(activeDates.length)],
                      [
                        'Kullanılan Salon',
                        String(new Set(filteredExams.flatMap((e) => e.rooms.map((r) => r.room_id))).size),
                      ],
                      [
                        'Görevli Hoca',
                        String(new Set(filteredExams.flatMap((e) => e.invigilators.map((i) => i.instructor_id))).size),
                      ],
                    ].map(([lbl, val]) => (
                      <div
                        key={lbl}
                        className="px-2.5 py-1.5 rounded border"
                        style={{ borderColor: pal.borderColor, backgroundColor: pal.subtleBg }}
                      >
                        <div className="text-[7.5px] uppercase tracking-wider text-[#64748B] font-semibold">{lbl}</div>
                        <div className="text-[13.5px] font-bold" style={{ color: pal.accentText }}>
                          {val}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {showChangesBox && modifiedExams.length > 0 && (
                  <div
                    className="mb-2.5 p-2 rounded border text-[8.5px]"
                    style={{ borderColor: '#D97706', backgroundColor: '#FFFBEB', color: '#92400E' }}
                  >
                    <strong>Son Revizyonlar ({modifiedExams.length}):</strong>{' '}
                    {modifiedExams
                      .map((ex) => {
                        const c = courseMap.get(ex.course_id);
                        return `${c?.code} (${formatTrDate(ex.exam_date)} ${ex.start_time})`;
                      })
                      .join(' • ')}
                  </div>
                )}

                <table className="print-table-fixed">
                  <thead>
                    <tr style={{ backgroundColor: pal.headerBg, color: pal.headerText }}>
                      <th
                        className={`${densityClass} border text-center font-bold`}
                        style={{ borderColor: pal.borderColor, width: axis === 'session-x-day' ? '50px' : '74px' }}
                      >
                        {axis === 'session-x-day' ? 'Seans' : 'Tarih'}
                      </th>
                      {(axis === 'session-x-day' ? allDates : grid.term.session_times).map((col) => (
                        <th
                          key={col}
                          className={`${densityClass} border text-center font-bold tabular-nums`}
                          style={{ borderColor: pal.borderColor }}
                        >
                          {axis === 'session-x-day' ? formatTrDayHeader(col) : col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(axis === 'session-x-day' ? grid.term.session_times : allDates).map((rowKey) => (
                      <tr key={rowKey}>
                        <td
                          className={`${densityClass} border font-mono font-bold text-center tabular-nums`}
                          style={{ borderColor: pal.borderColor, backgroundColor: pal.subtleBg }}
                        >
                          {axis === 'session-x-day' ? rowKey : formatTrDayHeader(rowKey)}
                        </td>
                        {(axis === 'session-x-day' ? allDates : grid.term.session_times).map((colKey) => {
                          const date = axis === 'session-x-day' ? colKey : rowKey;
                          const session = axis === 'session-x-day' ? rowKey : colKey;
                          if (excludedSet.has(date)) {
                            return (
                              <td
                                key={colKey}
                                className={`${densityClass} border print-holiday-hatch text-center text-[#64748B]`}
                                style={{ borderColor: pal.borderColor }}
                              >
                                Tatil
                              </td>
                            );
                          }
                          const cellExams = filteredExams.filter(
                            (e) => e.exam_date === date && e.start_time === session
                          );
                          return (
                            <td
                              key={colKey}
                              className={`${densityClass} border align-top`}
                              style={{ borderColor: pal.borderColor }}
                            >
                              <div className="space-y-1">
                                {cellExams.map((ex) => {
                                  const c = courseMap.get(ex.course_id);
                                  if (!c) return null;
                                  const prog = programMap.get(c.program_id);
                                  const deptColor =
                                    docTheme === 'mono'
                                      ? '#000000'
                                      : (prog && deptMap.get(prog.department_id)?.color_hex) || pal.topStripe;
                                  const rStr = ex.rooms
                                    .map((r) => roomMap.get(r.room_id)?.code)
                                    .filter(Boolean)
                                    .join('+');
                                  const invStr = showInvigilators
                                    ? ex.invigilators
                                        .map((iv) => instMap.get(iv.instructor_id)?.full_name)
                                        .filter(Boolean)
                                        .join(', ')
                                    : '';
                                  return (
                                    <div
                                      key={ex.id}
                                      className="p-1 rounded border"
                                      style={{
                                        borderColor: ex.is_modified ? '#D97706' : pal.borderColor,
                                        borderLeftWidth: '3px',
                                        borderLeftColor: ex.is_modified ? '#D97706' : deptColor,
                                        backgroundColor: ex.is_modified ? '#FFFBEB' : '#FFFFFF',
                                      }}
                                    >
                                      <div className="flex items-start justify-between gap-1">
                                        <span className="font-bold leading-tight">
                                          {c.code} {c.name}
                                        </span>
                                        {showProgramBadge && prog && (
                                          <span
                                            className="px-1 rounded text-[7px] font-mono font-bold shrink-0"
                                            style={{ backgroundColor: pal.subtleBg, color: pal.accentText }}
                                          >
                                            {prog.code}
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[#475569] tabular-nums">
                                        {ex.start_time} • {ex.duration_min} dk • {EXAM_TYPE_LABELS[c.exam_type]}
                                      </div>
                                      <div className="text-[#334155]">
                                        {rStr || '—'}
                                        {invStr ? ` | ${invStr}` : ''}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <DocumentFooter
                theme={docTheme}
                rulesText={settings?.default_rules_text}
                signatories={settings?.signatories}
                showRules={showRules}
                showSignatories={showSignatories}
                showStudioCredit={showStudioCredit}
                pageLabel="Sayfa 1 / 1"
              />
            </ScaledPaperSheet>
          )}

          {/* TEMPLATES 2, 3, 4: ONE FULL A4 PORTRAIT SHEET PER GROUP */}
          {template !== 'matrix' &&
            (groupedSheets.length === 0 ? (
              <div className="surface-card p-10 text-center text-[13px] text-[var(--text-secondary)]">
                Seçilen filtreye uygun yerleştirilmiş sınav bulunamadı.
              </div>
            ) : (
              groupedSheets.map((grp, gIdx) => (
                <ScaledPaperSheet
                  key={grp.title}
                  paperWidthPx={paperW}
                  paperMinHeightPx={paperH}
                  previewScale={previewScale}
                  pageBreakAfter={gIdx < groupedSheets.length - 1}
                >
                  <div>
                    {showHeader && (
                      <DocumentHeader
                        theme={docTheme}
                        universityName={settings?.university_name || 'Çanakkale Onsekiz Mart Üniversitesi'}
                        institutionName={settings?.institution_name || 'Biga Meslek Yüksekokulu'}
                        documentTitle={resolvedDocTitle}
                        subtitle={`${grp.title} • ${grp.subtitle}`}
                        termLabel={termLabel}
                        versionLabel={grid.draft.version_label}
                        publicCode={grid.draft.public_code}
                        showLogo={showLogo}
                        showQr={showQr}
                      />
                    )}

                    <div
                      className="px-3 py-1.5 font-bold text-[11px] mb-2 rounded-t"
                      style={{ backgroundColor: pal.headerBg, color: pal.headerText }}
                    >
                      {grp.title}
                    </div>

                    <table className="print-table-fixed">
                      <colgroup>
                        <col style={{ width: '18%' }} />
                        <col style={{ width: showInvigilators ? '33%' : '45%' }} />
                        <col style={{ width: '15%' }} />
                        <col style={{ width: showInvigilators ? '15%' : '22%' }} />
                        {showInvigilators && <col style={{ width: '19%' }} />}
                      </colgroup>
                      <thead>
                        <tr style={{ backgroundColor: pal.subtleBg }}>
                          <th className={`${densityClass} border text-left`} style={{ borderColor: pal.borderColor }}>
                            Tarih / Saat
                          </th>
                          <th className={`${densityClass} border text-left`} style={{ borderColor: pal.borderColor }}>
                            Ders
                          </th>
                          <th className={`${densityClass} border text-left`} style={{ borderColor: pal.borderColor }}>
                            Süre / Tür
                          </th>
                          <th className={`${densityClass} border text-left`} style={{ borderColor: pal.borderColor }}>
                            Salon
                          </th>
                          {showInvigilators && (
                            <th className={`${densityClass} border text-left`} style={{ borderColor: pal.borderColor }}>
                              Gözetmen
                            </th>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {grp.items.map((ex) => {
                          const c = courseMap.get(ex.course_id);
                          return (
                            <tr key={ex.id}>
                              <td
                                className={`${densityClass} border font-mono tabular-nums`}
                                style={{ borderColor: pal.borderColor }}
                              >
                                {formatTrDate(ex.exam_date)} {ex.start_time}
                              </td>
                              <td className={`${densityClass} border font-semibold`} style={{ borderColor: pal.borderColor }}>
                                {c?.code} — {c?.name}
                              </td>
                              <td className={`${densityClass} border tabular-nums`} style={{ borderColor: pal.borderColor }}>
                                {ex.duration_min} dk / {c ? EXAM_TYPE_LABELS[c.exam_type] : ''}
                              </td>
                              <td className={`${densityClass} border`} style={{ borderColor: pal.borderColor }}>
                                {ex.rooms
                                  .map((a) => roomMap.get(a.room_id)?.code)
                                  .filter(Boolean)
                                  .join(', ') || '—'}
                              </td>
                              {showInvigilators && (
                                <td className={`${densityClass} border`} style={{ borderColor: pal.borderColor }}>
                                  {ex.invigilators
                                    .map((iv) => instMap.get(iv.instructor_id)?.full_name)
                                    .filter(Boolean)
                                    .join(', ') || '—'}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <DocumentFooter
                    theme={docTheme}
                    rulesText={settings?.default_rules_text}
                    signatories={settings?.signatories}
                    showRules={showRules}
                    showSignatories={showSignatories}
                    showStudioCredit={showStudioCredit}
                    pageLabel={`Sayfa ${gIdx + 1} / ${groupedSheets.length}`}
                  />
                </ScaledPaperSheet>
              ))
            ))}
        </div>
      </div>
    </div>
  );
}
