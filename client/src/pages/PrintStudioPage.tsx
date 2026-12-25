import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ExcelJS from 'exceljs';
import { AlertTriangle, FileSpreadsheet, Printer } from 'lucide-react';
import {
  DOC_THEME_LABELS,
  EXAM_TYPE_LABELS,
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

function formatTrDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return d && m && y ? `${d}.${m}.${y}` : iso;
}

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

export function PrintStudioPage() {
  const settings = useSettingsStore((s) => s.settings);
  const activeTermId = useSettingsStore((s) => s.activeTermId);

  const [drafts, setDrafts] = useState<DraftMeta[]>([]);
  const [selectedDraftId, setSelectedDraftId] = useState<number | null>(null);
  const [grid, setGrid] = useState<GridPayload | null>(null);

  // Studio controls
  const [template, setTemplate] = useState<PrintTemplate>('matrix');
  const [docTheme, setDocTheme] = useState<DocTheme>(settings?.default_doc_theme || 'corporate');
  const [axis, setAxis] = useState<AxisMode>('session-x-day');
  const [density, setDensity] = useState<DensityMode>('normal');
  const [scopeFilterId, setScopeFilterId] = useState<string>('');

  // Toggles
  const [showLogo, setShowLogo] = useState(true);
  const [showHeader, setShowHeader] = useState(true);
  const [showQr, setShowQr] = useState(true);
  const [showMetrics, setShowMetrics] = useState(true);
  const [showChangesBox, setShowChangesBox] = useState(true);
  const [showRules, setShowRules] = useState(true);
  const [showSignatories, setShowSignatories] = useState(true);
  const [showStudioCredit, setShowStudioCredit] = useState(Boolean(settings?.show_studio_credit_in_docs));

  // DOM Overflow detector
  const sheetRef = useRef<HTMLDivElement>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const [measuredHeight, setMeasuredHeight] = useState(0);

  useEffect(() => {
    if (settings) {
      setDocTheme(settings.default_doc_theme);
      setShowStudioCredit(settings.show_studio_credit_in_docs);
    }
  }, [settings]);

  const loadDrafts = useCallback(async () => {
    const q = activeTermId ? `?termId=${activeTermId}` : '';
    const res = await apiFetch<{ drafts: DraftMeta[] }>(`/api/scheduler/drafts${q}`);
    setDrafts(res.drafts);
    if (res.drafts.length > 0) {
      setSelectedDraftId((prev) => (prev && res.drafts.some((d) => d.id === prev) ? prev : res.drafts[0].id));
    } else {
      setSelectedDraftId(null);
      setGrid(null);
    }
  }, [activeTermId]);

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

  // Measure DOM overflow against A4 Landscape printable height (~718px at 96dpi with 8mm margins)
  useEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    const check = () => {
      const h = el.scrollHeight;
      setMeasuredHeight(h);
      const limit = template === 'matrix' ? 720 : 1045;
      setIsOverflowing(template === 'matrix' && h > limit);
    };
    check();
    const obs = new ResizeObserver(check);
    obs.observe(el);
    return () => obs.disconnect();
  }, [grid, template, axis, density, scopeFilterId, showMetrics, showRules, showSignatories, showChangesBox]);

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
    return list;
  }, [grid]);

  const courseMap = useMemo(() => new Map((grid?.courses || []).map((c) => [c.id, c])), [grid]);
  const programMap = useMemo(() => new Map((grid?.programs || []).map((p) => [p.id, p])), [grid]);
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

  const exportFormattedExcel = async () => {
    if (!grid) return;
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

    // Title Banner
    ws.mergeCells('A1:G1');
    const titleCell = ws.getCell('A1');
    titleCell.value = safeExcelCell(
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
      const invStr = ex.invigilators
        .map((iv) => {
          const i = instMap.get(iv.instructor_id);
          return i ? `${i.title} ${i.full_name}` : '';
        })
        .filter(Boolean)
        .join(', ');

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

  const densityClass =
    density === 'compact' ? 'text-[8px] p-1 leading-tight' : density === 'comfortable' ? 'text-[10.5px] p-2' : 'text-[9px] p-1.5 leading-snug';

  const termLabel = `${grid.term.academic_year} ${grid.term.semester} — ${grid.term.exam_kind}`;
  const docTitleMap: Record<PrintTemplate, string> = {
    matrix: 'GENEL SINAV PROGRAMI MATRİSİ',
    program: 'BÖLÜM / PROGRAM SINAV ÇİZELGESİ',
    instructor: 'ÖĞRETİM ELEMANI GÖREV ÇİZELGESİ',
    room: 'SINAV SALONU KAPI PROGRAMI',
  };

  // Build grouped pages for templates 2, 3, 4 (each group gets its own complete A4 sheet!)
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

  return (
    <div className="print-layout-grid grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Dynamic @page Orientation Rule (Landscape for Matrix, Portrait for Program/Instructor/Room) */}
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
            A4 {template === 'matrix' ? 'Yatay (297×210mm)' : 'Dikey (210×297mm)'} vektörel PDF ve biçimli Excel çıktısı.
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

          {/* Partial Scope Filter */}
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

          {/* Toggles */}
          <div className="pt-2 border-t border-[var(--border-hairline)] space-y-1.5">
            {(
              [
                ['Logo Göster', showLogo, setShowLogo],
                ['Üst Antet & Kimlik', showHeader, setShowHeader],
                ['QR Kod (Canlı Portal)', showQr, setShowQr],
                ['Özet Metrik Kutuları', showMetrics, setShowMetrics],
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

        {/* Overflow Warning */}
        {isOverflowing && (
          <div className="p-2.5 rounded-lg bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)] text-[11px] flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Tek A4 yatay yüksekliği aşılıyor ({measuredHeight}px). Yoğunluğu <strong>Sıkı</strong> yapabilir veya
              bölüm filtresi seçebilirsiniz.
            </span>
          </div>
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

      {/* Right Live Shadowed A4 Paper Preview */}
      <div className="print-preview-host xl:col-span-9 overflow-x-auto pb-6 space-y-6">
        {/* TEMPLATE 1: A4 LANDSCAPE MATRIX */}
        {template === 'matrix' && (
          <div
            ref={sheetRef}
            className="print-sheet mx-auto bg-white text-[#0D0D0F] border border-[#CBD5E1] shadow-lg p-5"
            style={{ width: '283mm', minHeight: '196mm' }}
          >
            {showHeader && (
              <DocumentHeader
                theme={docTheme}
                universityName={settings?.university_name || 'Çanakkale Onsekiz Mart Üniversitesi'}
                institutionName={settings?.institution_name || 'Biga Meslek Yüksekokulu'}
                documentTitle={docTitleMap.matrix}
                termLabel={termLabel}
                versionLabel={grid.draft.version_label}
                publicCode={grid.draft.public_code}
                showLogo={showLogo}
                showQr={showQr}
              />
            )}

            {showMetrics && (
              <div className="grid grid-cols-4 gap-2 mb-3 tabular-nums">
                {[
                  ['Toplam Sınav', String(filteredExams.length)],
                  ['Sınav Günü', String(activeDates.length)],
                  ['Kullanılan Salon', String(new Set(filteredExams.flatMap((e) => e.rooms.map((r) => r.room_id))).size)],
                  ['Görevli Hoca', String(new Set(filteredExams.flatMap((e) => e.invigilators.map((i) => i.instructor_id))).size)],
                ].map(([lbl, val]) => (
                  <div
                    key={lbl}
                    className="px-2.5 py-1.5 rounded border"
                    style={{ borderColor: pal.borderColor, backgroundColor: pal.subtleBg }}
                  >
                    <div className="text-[8px] uppercase tracking-wider text-[#64748B] font-semibold">{lbl}</div>
                    <div className="text-[14px] font-bold" style={{ color: pal.accentText }}>
                      {val}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {showChangesBox && modifiedExams.length > 0 && (
              <div
                className="mb-3 p-2 rounded border text-[9px]"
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
                    style={{ borderColor: pal.borderColor, width: axis === 'session-x-day' ? '52px' : '74px' }}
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
                              const rStr = ex.rooms
                                .map((r) => roomMap.get(r.room_id)?.code)
                                .filter(Boolean)
                                .join('+');
                              const invStr = ex.invigilators
                                .map((iv) => instMap.get(iv.instructor_id)?.full_name)
                                .filter(Boolean)
                                .join(', ');
                              return (
                                <div
                                  key={ex.id}
                                  className="p-1 rounded border"
                                  style={{
                                    borderColor: ex.is_modified ? '#D97706' : pal.borderColor,
                                    backgroundColor: ex.is_modified ? '#FFFBEB' : '#FFFFFF',
                                  }}
                                >
                                  <div className="font-bold leading-tight">
                                    {c.code} {c.name}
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

            <DocumentFooter
              theme={docTheme}
              rulesText={settings?.default_rules_text}
              signatories={settings?.signatories}
              showRules={showRules}
              showSignatories={showSignatories}
              showStudioCredit={showStudioCredit}
              pageLabel="Sayfa 1 / 1"
            />
          </div>
        )}

        {/* TEMPLATES 2, 3, 4: ONE FULL A4 PORTRAIT SHEET PER GROUP */}
        {template !== 'matrix' &&
          (groupedSheets.length === 0 ? (
            <div className="surface-card p-10 text-center text-[13px] text-[var(--text-secondary)]">
              Seçilen filtreye uygun yerleştirilmiş sınav bulunamadı.
            </div>
          ) : (
            groupedSheets.map((grp, gIdx) => (
              <div
                key={grp.title}
                className={`print-sheet mx-auto bg-white text-[#0D0D0F] border border-[#CBD5E1] shadow-lg p-6 flex flex-col justify-between ${
                  gIdx < groupedSheets.length - 1 ? 'print-page-break' : ''
                }`}
                style={{ width: '190mm', minHeight: '277mm' }}
              >
                <div>
                  {showHeader && (
                    <DocumentHeader
                      theme={docTheme}
                      universityName={settings?.university_name || 'Çanakkale Onsekiz Mart Üniversitesi'}
                      institutionName={settings?.institution_name || 'Biga Meslek Yüksekokulu'}
                      documentTitle={docTitleMap[template]}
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
                      <col style={{ width: '33%' }} />
                      <col style={{ width: '14%' }} />
                      <col style={{ width: '15%' }} />
                      <col style={{ width: '20%' }} />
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
                        <th className={`${densityClass} border text-left`} style={{ borderColor: pal.borderColor }}>
                          Gözetmen
                        </th>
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
                            <td className={`${densityClass} border`} style={{ borderColor: pal.borderColor }}>
                              {ex.invigilators
                                .map((iv) => instMap.get(iv.instructor_id)?.full_name)
                                .filter(Boolean)
                                .join(', ') || '—'}
                            </td>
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
              </div>
            ))
          ))}
      </div>
    </div>
  );
}
