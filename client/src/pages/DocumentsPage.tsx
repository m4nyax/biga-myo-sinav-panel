import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Check, Copy, FileArchive, FileSpreadsheet, Printer, Trash2, Upload } from 'lucide-react';
import {
  formatTrDate,
  type CourseDTO,
  type DocTheme,
  type ExamTermDTO,
  type InstructorDTO,
  type RoomDTO,
  type ScheduledExamInput,
} from '@sinav-panel/shared';
import { apiFetch } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { useSettingsStore } from '../store/settingsStore';
import { confirmDialog, toast } from '../store/uiStore';
import { DOC_THEME_PALETTES, DocumentFooter, DocumentHeader } from '../components/DocumentHeader';

type EvrakTab = 'split' | 'attendance' | 'envelopes' | 'assignment' | 'seating' | 'announcement';

interface GridPayload {
  draft: { id: number; name: string; version_label: string; public_code: string };
  term: ExamTermDTO;
  courses: CourseDTO[];
  rooms: RoomDTO[];
  instructors: InstructorDTO[];
  exams: ScheduledExamInput[];
}

interface SplitResult {
  exam: { id: number; exam_date: string; start_time: string; duration_min: number };
  course: { id: number; code: string; name: string; student_count: number };
  isPlaceholder: boolean;
  totalStudents: number;
  sortBy: 'surname' | 'student_no';
  rooms: Array<{
    room_id: number;
    room_code: string;
    room_name: string;
    rows_count: number;
    cols_count: number;
    students: Array<{ seat_no: number; student_no: string; full_name: string; surname: string }>;
  }>;
}

function chunkArray<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

export function DocumentsPage() {
  const user = useAuthStore((s) => s.user);
  const canEdit = user?.role === 'admin' || user?.role === 'department_head';
  const settings = useSettingsStore((s) => s.settings);
  const activeTermId = useSettingsStore((s) => s.activeTermId);
  const termsLoaded = useSettingsStore((s) => s.termsLoaded);

  const [tab, setTab] = useState<EvrakTab>('split');
  const [docTheme, setDocTheme] = useState<DocTheme>(settings?.default_doc_theme || 'corporate');
  const [grid, setGrid] = useState<GridPayload | null>(null);
  const [selectedExamId, setSelectedExamId] = useState<number | null>(null);
  const [sortBy, setSortBy] = useState<'surname' | 'student_no'>('surname');
  const [splitData, setSplitData] = useState<SplitResult | null>(null);

  // Student paste import
  const [studentPaste, setStudentPaste] = useState('');
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Envelope layout (2 or 4 per A4)
  const [envelopePerPage, setEnvelopePerPage] = useState<2 | 4>(4);

  // Assignment letter selected instructor ('all' or instructor id)
  const [selectedInstructorId, setSelectedInstructorId] = useState<string>('');

  // Announcements
  const [announcement, setAnnouncement] = useState<{
    modifiedCount: number;
    revisionText: string;
    fullText: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (settings?.default_doc_theme) {
      setDocTheme(settings.default_doc_theme);
    }
  }, [settings?.default_doc_theme]);

  const loadGrid = useCallback(async () => {
    if (!termsLoaded) return;
    const q = activeTermId ? `?termId=${activeTermId}` : '';
    const dRes = await apiFetch<{ drafts: Array<{ id: number }> }>(`/api/scheduler/drafts${q}`);
    if (dRes.drafts.length === 0) {
      setGrid(null);
      setSelectedExamId(null);
      setSplitData(null);
      setAnnouncement(null);
      return;
    }
    const draftId = dRes.drafts[0].id;
    const g = await apiFetch<GridPayload>(`/api/scheduler/drafts/${draftId}/grid`);
    setGrid(g);
    setSelectedExamId((prev) => (prev && g.exams.some((e) => e.id === prev) ? prev : g.exams[0]?.id ?? null));
    setSelectedInstructorId((prev) => {
      if (prev === 'all') return 'all';
      if (prev && g.instructors.some((i) => String(i.id) === prev)) return prev;
      return g.instructors[0] ? String(g.instructors[0].id) : '';
    });

    const ann = await apiFetch<{ modifiedCount: number; revisionText: string; fullText: string }>(
      `/api/documents/announcements/${draftId}`
    );
    setAnnouncement(ann);
  }, [activeTermId, termsLoaded]);

  useEffect(() => {
    loadGrid();
  }, [loadGrid]);

  const loadSplit = useCallback(async (examId: number, sort: 'surname' | 'student_no') => {
    try {
      const res = await apiFetch<SplitResult>(`/api/documents/exams/${examId}/split-students`, {
        method: 'POST',
        body: JSON.stringify({ sortBy: sort }),
      });
      setSplitData(res);
    } catch {
      setSplitData(null);
    }
  }, []);

  useEffect(() => {
    if (selectedExamId) {
      loadSplit(selectedExamId, sortBy);
    } else {
      setSplitData(null);
    }
  }, [selectedExamId, sortBy, loadSplit]);

  const handleImportStudents = async () => {
    if (!splitData || !studentPaste.trim()) return;
    setErrorMsg(null);
    setImportMsg(null);
    const lines = studentPaste
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const students = lines
      .map((line) => {
        const parts = line.split(/[\t;,]/).map((p) => p.trim());
        if (parts.length < 2) return null;
        return { student_no: parts[0], full_name: parts[1], surname: parts[2] };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    if (students.length === 0) {
      setErrorMsg('Geçerli öğrenci satırı bulunamadı (Öğrenci No ve Ad Soyad gereklidir).');
      return;
    }
    try {
      const res = await apiFetch<{ imported: number }>('/api/documents/enrollments/import', {
        method: 'POST',
        body: JSON.stringify({ course_id: splitData.course.id, students }),
      });
      setImportMsg(`${res.imported} öğrenci derse kaydedildi ve salonlara bölündü.`);
      setStudentPaste('');
      if (selectedExamId) await loadSplit(selectedExamId, sortBy);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Öğrenci listesi aktarılamadı.');
    }
  };

  const handleImportStudentExcel = async (file: File | undefined) => {
    if (!file || !splitData) return;
    setErrorMsg(null);
    setImportMsg(null);
    try {
      const students: Array<{ student_no: string; full_name: string; surname?: string }> = [];
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
        const text = (await file.text()).replace(/^\uFEFF/, '');
        const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        const delim = lines[0]?.includes('\t') ? '\t' : lines[0]?.includes(';') ? ';' : ',';
        lines.forEach((line, idx) => {
          const cols = line.split(delim).map((c) => c.replace(/^"|"$/g, '').trim());
          if (idx === 0 && /no|numara|ad/i.test(cols[0])) return;
          if (cols.length >= 2 && cols[0] && cols[1]) {
            const fullName = cols.length >= 3 && cols[2] ? `${cols[1]} ${cols[2]}` : cols[1];
            students.push({ student_no: cols[0], full_name: fullName, surname: cols[2] || undefined });
          }
        });
      } else {
        const ExcelJS = (await import('exceljs')).default;
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(await file.arrayBuffer());
        const ws = wb.worksheets[0];
        if (!ws) throw new Error('Excel sayfası bulunamadı.');
        ws.eachRow((row, rowNum) => {
          const vals = (Array.isArray(row.values) ? row.values.slice(1) : []).map((v) => String(v ?? '').trim());
          if (rowNum === 1 && /no|numara|öğrenci/i.test(vals[0] || '')) return;
          if (vals.length >= 2 && vals[0] && vals[1]) {
            const fullName = vals.length >= 3 && vals[2] ? `${vals[1]} ${vals[2]}` : vals[1];
            students.push({ student_no: vals[0], full_name: fullName, surname: vals[2] || undefined });
          }
        });
      }
      if (students.length === 0) {
        setErrorMsg('Dosyada geçerli öğrenci satırı bulunamadı (1. sütun Öğrenci No, 2. sütun Ad Soyad).');
        return;
      }
      const res = await apiFetch<{ imported: number }>('/api/documents/enrollments/import', {
        method: 'POST',
        body: JSON.stringify({ course_id: splitData.course.id, students }),
      });
      toast.success(`${res.imported} öğrenci Excel/CSV dosyasından aktarıldı.`);
      if (selectedExamId) await loadSplit(selectedExamId, sortBy);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Excel öğrenci dosyası okunamadı.');
    }
  };

  const handleClearStudents = async () => {
    if (!splitData) return;
    const ok = await confirmDialog({
      title: 'Öğrenci Listesini Temizle',
      message: `${splitData.course.code} ${splitData.course.name} dersine kayıtlı tüm öğrenciler listeden çıkarılsın mı?`,
      confirmLabel: 'Listeyi Temizle',
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await apiFetch<{ removed: number }>(`/api/documents/enrollments/${splitData.course.id}`, {
        method: 'DELETE',
      });
      toast.success(`${res.removed} öğrenci kaydı temizlendi.`);
      if (selectedExamId) await loadSplit(selectedExamId, sortBy);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Liste temizlenemedi.');
    }
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setErrorMsg('Panoya kopyalama izni reddedildi.');
    }
  };

  if (!grid) {
    return (
      <div className="surface-card p-10 text-center text-[13px] text-[var(--text-secondary)]">
        Sınav evrakları için önce aktif bir sınav taslağı oluşturun.
      </div>
    );
  }

  const pal = DOC_THEME_PALETTES[docTheme];
  const courseMap = new Map(grid.courses.map((c) => [c.id, c]));
  const roomMap = new Map(grid.rooms.map((r) => [r.id, r]));
  const instMap = new Map(grid.instructors.map((i) => [i.id, i]));
  const termLabel = `${grid.term.academic_year} ${grid.term.semester} — ${grid.term.exam_kind}`;

  // Prepare chunked A4 pages for Envelopes (Tab 3)
  const allEnvelopeCards = grid.exams.flatMap((ex) => {
    const c = courseMap.get(ex.course_id);
    if (!c) return [];
    const allocs = ex.rooms.length > 0 ? ex.rooms : [{ room_id: 0, allocated_count: c.student_count }];
    return allocs.map((a, idx) => {
      const rm = roomMap.get(a.room_id);
      const invs = ex.invigilators
        .filter((iv) => !a.room_id || iv.room_id === a.room_id || iv.room_id === null)
        .map((iv) => instMap.get(iv.instructor_id)?.full_name)
        .filter(Boolean)
        .join(', ');
      return {
        key: `${ex.id}-${idx}`,
        courseCode: c.code,
        courseName: c.name,
        examDate: ex.exam_date,
        startTime: ex.start_time,
        durationMin: ex.duration_min,
        roomLabel: rm ? `${rm.code} (${rm.name})` : '—',
        studentCount: a.allocated_count,
        invigilators: invs || 'Belirlenmedi',
      };
    });
  });
  const envelopePages = chunkArray(allEnvelopeCards, envelopePerPage);

  // Prepare assignment letter instructors (Tab 4)
  const assignmentInstructors =
    selectedInstructorId === 'all'
      ? grid.instructors.filter((inst) =>
          grid.exams.some((ex) => ex.invigilators.some((iv) => iv.instructor_id === inst.id))
        )
      : selectedInstructorId && instMap.get(Number(selectedInstructorId))
        ? [instMap.get(Number(selectedInstructorId))!]
        : [];

  return (
    <div className="space-y-5">
      {/* A4 Portrait print page setup for all exam documents */}
      <style media="print">{`
        @page {
          size: A4 portrait;
          margin: 10mm;
        }
      `}</style>

      {/* Header & Tabs (no-print) */}
      <div className="no-print space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-[22px] font-bold tracking-tight">Sınav Haftası Evrakları</h1>
            <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
              Öğrenci salon bölme, A4 kapı/yoklama tutanağı, 2'li/4'lü zarf etiketleri, görevlendirme yazısı, kroki ve duyurular.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={docTheme}
              onChange={(e) => setDocTheme(e.target.value as DocTheme)}
              className="input-field h-9 px-2.5 text-[12px]"
            >
              <option value="corporate">Resmi Kurumsal</option>
              <option value="odak">Odak / Stüdyo</option>
              <option value="mono">Ekonomik S/B</option>
            </select>
            <a
              href={`/api/documents/package/${grid.draft.id}`}
              className="h-9 px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[12px] font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--bg-subtle)]"
            >
              <FileArchive className="w-4 h-4 text-[var(--semantic-info)]" />
              Toplu Paket (.zip)
            </a>
            <button
              type="button"
              onClick={() => window.print()}
              className="btn-lime h-9 px-4 inline-flex items-center gap-1.5 text-[13px] cursor-pointer"
            >
              <Printer className="w-4 h-4 text-black" />
              Yazdır / PDF
            </button>
          </div>
        </div>

        <div className="inline-flex flex-wrap p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] gap-0.5">
          {(
            [
              ['split', '1. Öğrenci Bölme'],
              ['attendance', '2. Kapı & Yoklama Tutanağı'],
              ['envelopes', '3. Zarf Etiketleri (2/4)'],
              ['assignment', '4. Görevlendirme Yazısı'],
              ['seating', '5. Oturma Krokisi'],
              ['announcement', '6. Duyuru Metni'],
            ] as Array<[EvrakTab, string]>
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`px-3 py-1.5 rounded-md text-[12px] font-semibold cursor-pointer ${
                tab === k
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        {errorMsg && (
          <div className="p-3 rounded-lg text-[12px] bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]">
            {errorMsg}
          </div>
        )}

        {/* Shared Exam Selector for tabs 1, 2, 5 */}
        {['split', 'attendance', 'seating'].includes(tab) && (
          <div className="surface-card p-3.5 flex flex-wrap items-center gap-3">
            <select
              value={selectedExamId ?? ''}
              onChange={(e) => setSelectedExamId(Number(e.target.value))}
              className="input-field h-9 px-3 text-[13px] min-w-[260px]"
            >
              {grid.exams.map((ex) => {
                const c = courseMap.get(ex.course_id);
                return (
                  <option key={ex.id} value={ex.id}>
                    {c?.code} {c?.name} — {formatTrDate(ex.exam_date)} {ex.start_time}
                  </option>
                );
              })}
            </select>

            <div className="inline-flex p-0.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12px]">
              <button
                type="button"
                onClick={() => setSortBy('surname')}
                className={`px-2.5 py-1 rounded cursor-pointer ${
                  sortBy === 'surname' ? 'bg-[var(--bg-surface)] font-semibold' : 'text-[var(--text-secondary)]'
                }`}
              >
                Türkçe Soyad (A–Z)
              </button>
              <button
                type="button"
                onClick={() => setSortBy('student_no')}
                className={`px-2.5 py-1 rounded cursor-pointer ${
                  sortBy === 'student_no' ? 'bg-[var(--bg-surface)] font-semibold' : 'text-[var(--text-secondary)]'
                }`}
              >
                Öğrenci No
              </button>
            </div>
          </div>
        )}
      </div>

      {/* TAB 1: STUDENT IMPORT & ROOM SPLIT */}
      {tab === 'split' && splitData && (
        <div className="space-y-4">
          {canEdit && (
            <div className="no-print surface-card p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[13px] font-bold">
                  Öğrenci Listesi Yükle (OBS Excel / CSV veya Yapıştır)
                </div>
                <div className="flex items-center gap-2">
                  <label className="h-8 px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[12px] font-medium inline-flex items-center gap-1.5 hover:bg-[var(--bg-subtle)] cursor-pointer">
                    <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--semantic-success)]" />
                    Excel / CSV Seç
                    <input
                      type="file"
                      accept=".xlsx,.csv,.txt"
                      className="hidden"
                      onChange={(e) => {
                        handleImportStudentExcel(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {!splitData.isPlaceholder && (
                    <button
                      type="button"
                      onClick={handleClearStudents}
                      className="h-8 px-2.5 rounded-lg border border-[var(--border-hairline)] text-[12px] text-[var(--semantic-danger)] hover:bg-[var(--semantic-danger-bg)] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Listeyi Temizle
                    </button>
                  )}
                </div>
              </div>
              <textarea
                rows={4}
                value={studentPaste}
                onChange={(e) => setStudentPaste(e.target.value)}
                placeholder={'250101001\tAhmet Yılmaz\n250101002\tAyşe Çelik\n250101003\tMehmet Şahin'}
                className="input-field w-full p-2.5 text-[12px] font-mono"
              />
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-[var(--text-secondary)]">
                  {splitData.isPlaceholder
                    ? 'Henüz gerçek liste yüklenmedi; önizleme için örnek numaralı liste üretildi.'
                    : `${splitData.totalStudents} kayıtlı öğrenci salonlara bölündü.`}
                </span>
                <button
                  type="button"
                  onClick={handleImportStudents}
                  className="btn-lime h-8 px-3.5 text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-black" />
                  Yapıştırılanı Kaydet
                </button>
              </div>
              {importMsg && <div className="text-[12px] text-[var(--semantic-success)]">{importMsg}</div>}
            </div>
          )}

          {splitData.rooms.length === 0 ? (
            <div className="surface-card p-6 text-center text-[13px] text-[var(--semantic-warning)]">
              Bu sınava henüz salon atanmamış. Önce Sınav Stüdyosu'ndan salon atayın.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {splitData.rooms.map((rm) => (
                <div key={rm.room_id} className="surface-card p-4 space-y-2">
                  <div className="flex items-center justify-between font-bold text-[14px]">
                    <span>
                      {rm.room_code} — {rm.room_name}
                    </span>
                    <span className="tabular-nums text-[12px] text-[var(--text-secondary)]">
                      {rm.students.length} öğrenci
                    </span>
                  </div>
                  <div className="max-h-64 overflow-y-auto divide-y divide-[var(--border-hairline)] text-[12px]">
                    {rm.students.map((st) => (
                      <div key={st.student_no} className="py-1.5 flex items-center justify-between">
                        <span>
                          <strong className="tabular-nums mr-2">{st.seat_no}.</strong>
                          {st.full_name}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--text-secondary)]">{st.student_no}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: DOOR LIST & ATTENDANCE ROSTER (PAGINATED A4 PORTRAIT SHEETS) */}
      {tab === 'attendance' && splitData && (
        <div className="space-y-6">
          {splitData.rooms.flatMap((rm, rIdx) => {
            const studentPages = chunkArray(rm.students, 28);
            const pages = studentPages.length > 0 ? studentPages : [[]];
            return pages.map((pageStudents, pIdx) => {
              const isLastRoomPage = pIdx === pages.length - 1;
              const isVeryLastSheet = rIdx === splitData.rooms.length - 1 && isLastRoomPage;
              return (
                <div
                  key={`${rm.room_id}-p${pIdx}`}
                  className={`print-sheet mx-auto bg-white text-[#0D0D0F] border border-[#CBD5E1] shadow-lg p-6 flex flex-col justify-between ${
                    !isVeryLastSheet ? 'print-page-break' : ''
                  }`}
                  style={{ width: '190mm', minHeight: '277mm' }}
                >
                  <div>
                    <DocumentHeader
                      theme={docTheme}
                      universityName={settings?.university_name || 'Çanakkale Onsekiz Mart Üniversitesi'}
                      institutionName={settings?.institution_name || 'Biga Meslek Yüksekokulu'}
                      documentTitle="SINAV KAPI LİSTESİ VE YOKLAMA TUTANAĞI"
                      subtitle={`${splitData.course.code} ${splitData.course.name} • Salon: ${rm.room_code} (${rm.room_name})`}
                      termLabel={`${formatTrDate(splitData.exam.exam_date)} • ${splitData.exam.start_time}`}
                      versionLabel={grid.draft.version_label}
                      showQr={false}
                    />

                    <table className="print-table-fixed text-[9.5px]">
                      <colgroup>
                        <col style={{ width: '8%' }} />
                        <col style={{ width: '24%' }} />
                        <col style={{ width: '44%' }} />
                        <col style={{ width: '24%' }} />
                      </colgroup>
                      <thead>
                        <tr style={{ backgroundColor: pal.headerBg, color: pal.headerText }}>
                          <th className="p-1.5 border text-center" style={{ borderColor: pal.borderColor }}>
                            Sıra
                          </th>
                          <th className="p-1.5 border text-left" style={{ borderColor: pal.borderColor }}>
                            Öğrenci No
                          </th>
                          <th className="p-1.5 border text-left" style={{ borderColor: pal.borderColor }}>
                            Adı Soyadı
                          </th>
                          <th className="p-1.5 border text-center" style={{ borderColor: pal.borderColor }}>
                            İmza
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {pageStudents.map((st) => (
                          <tr key={st.student_no}>
                            <td className="p-1.5 border text-center tabular-nums" style={{ borderColor: pal.borderColor }}>
                              {st.seat_no}
                            </td>
                            <td className="p-1.5 border font-mono tabular-nums" style={{ borderColor: pal.borderColor }}>
                              {st.student_no}
                            </td>
                            <td className="p-1.5 border font-medium" style={{ borderColor: pal.borderColor }}>
                              {st.full_name}
                            </td>
                            <td className="p-1.5 border" style={{ borderColor: pal.borderColor }} />
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    {isLastRoomPage && (
                      <div
                        className="mt-3 p-2.5 rounded border text-[9.5px] grid grid-cols-3 gap-3"
                        style={{ borderColor: pal.borderColor }}
                      >
                        <div>
                          Toplam Öğrenci: <strong>{rm.students.length}</strong>
                        </div>
                        <div>Sınava Giren: __________</div>
                        <div>Sınava Girmeyen: __________</div>
                      </div>
                    )}
                  </div>

                  <DocumentFooter
                    theme={docTheme}
                    showRules={false}
                    showSignatories={isLastRoomPage}
                    signatories={[
                      { role: 'Gözetmen', title: 'İmza', name: '............................' },
                      { role: 'Ders Sorumlusu', title: 'İmza', name: '............................' },
                    ]}
                    showStudioCredit={Boolean(settings?.show_studio_credit_in_docs)}
                    pageLabel={`${rm.room_code} • Sayfa ${pIdx + 1} / ${pages.length}`}
                  />
                </div>
              );
            });
          })}
        </div>
      )}

      {/* TAB 3: EXAM ENVELOPE LABELS (EXPLICIT A4 PAGES, ZERO SPLIT CARDS) */}
      {tab === 'envelopes' && (
        <div className="space-y-4">
          <div className="no-print flex items-center gap-2">
            <span className="text-[12px] font-medium text-[var(--text-secondary)]">Sayfa Düzeni:</span>
            {([2, 4] as const).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setEnvelopePerPage(n)}
                className={`px-3 py-1 rounded-lg border text-[12px] font-semibold cursor-pointer ${
                  envelopePerPage === n ? 'bg-[#CCFF00] text-black border-black/20' : 'border-[var(--border-hairline)]'
                }`}
              >
                A4'te {n}'li Etiket
              </button>
            ))}
          </div>

          <div className="space-y-6">
            {envelopePages.map((pageCards, pIdx) => (
              <div
                key={pIdx}
                className={`print-sheet mx-auto bg-white text-[#0D0D0F] border border-[#CBD5E1] shadow-lg p-4 grid gap-4 ${
                  pIdx < envelopePages.length - 1 ? 'print-page-break' : ''
                }`}
                style={{
                  width: '190mm',
                  height: '275mm',
                  gridTemplateColumns: envelopePerPage === 4 ? 'repeat(2, minmax(0, 1fr))' : '1fr',
                  gridTemplateRows: 'repeat(2, minmax(0, 1fr))',
                }}
              >
                {pageCards.map((card) => (
                  <div
                    key={card.key}
                    className="border-2 border-dashed border-[#64748B] p-4 rounded flex flex-col justify-between print-avoid-break overflow-hidden"
                  >
                    <div className="space-y-2">
                      <div
                        className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider flex justify-between"
                        style={{ backgroundColor: pal.headerBg, color: pal.headerText }}
                      >
                        <span className="truncate">{settings?.institution_name || 'Biga Meslek Yüksekokulu'}</span>
                        <span className="shrink-0 ml-2">SINAV ZARFI</span>
                      </div>
                      <div className="text-[12.5px] font-bold leading-snug">
                        {card.courseCode} — {card.courseName}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 text-[10px] tabular-nums">
                        <div>
                          Tarih: <strong>{formatTrDate(card.examDate)}</strong>
                        </div>
                        <div>
                          Saat / Süre: <strong>{card.startTime} ({card.durationMin} dk)</strong>
                        </div>
                        <div>
                          Salon: <strong>{card.roomLabel}</strong>
                        </div>
                        <div>
                          Öğrenci: <strong>{card.studentCount}</strong>
                        </div>
                      </div>
                      <div className="text-[10px] text-[#334155]">
                        Gözetmen: <strong>{card.invigilators}</strong>
                      </div>
                    </div>
                    <div className="pt-2.5 mt-2 border-t border-[#CBD5E1] flex items-center justify-between text-[9px] text-[#475569]">
                      <span>☐ Soru Kağıtları</span>
                      <span>☐ Yoklama Tutanağı</span>
                      <span>☐ Cevap Kağıtları</span>
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: INVIGILATOR ASSIGNMENT LETTER (SINGLE OR ALL INSTRUCTORS) */}
      {tab === 'assignment' && (
        <div className="space-y-4">
          <div className="no-print surface-card p-3.5 flex flex-wrap items-center gap-3">
            <label className="text-[12px] font-medium text-[var(--text-secondary)]">Öğretim Elemanı:</label>
            <select
              value={selectedInstructorId}
              onChange={(e) => setSelectedInstructorId(e.target.value)}
              className="input-field h-9 px-3 text-[13px]"
            >
              <option value="all">Görevli Tüm Hocalar (Her Hoca Ayrı A4 Sayfa)</option>
              {grid.instructors.map((i) => (
                <option key={i.id} value={String(i.id)}>
                  {i.title} {i.full_name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-6">
            {assignmentInstructors.map((inst, instIdx) => {
              // Flatten duties so an instructor assigned to 2 rooms in the same exam sees BOTH rows
              const dutyRows = grid.exams
                .flatMap((ex) =>
                  ex.invigilators
                    .filter((iv) => iv.instructor_id === inst.id)
                    .map((iv, idx) => ({ ex, iv, key: `${ex.id}-${idx}` }))
                )
                .sort((a, b) =>
                  a.ex.exam_date !== b.ex.exam_date
                    ? a.ex.exam_date.localeCompare(b.ex.exam_date)
                    : a.ex.start_time.localeCompare(b.ex.start_time)
                );

              return (
                <div
                  key={inst.id}
                  className={`print-sheet mx-auto bg-white text-[#0D0D0F] border border-[#CBD5E1] shadow-lg p-7 flex flex-col justify-between ${
                    instIdx < assignmentInstructors.length - 1 ? 'print-page-break' : ''
                  }`}
                  style={{ width: '190mm', minHeight: '277mm' }}
                >
                  <div>
                    <DocumentHeader
                      theme={docTheme}
                      universityName={settings?.university_name || 'Çanakkale Onsekiz Mart Üniversitesi'}
                      institutionName={settings?.institution_name || 'Biga Meslek Yüksekokulu'}
                      documentTitle="SINAV GÖZETMENLİK GÖREVLENDİRME YAZISI"
                      termLabel={termLabel}
                      versionLabel={grid.draft.version_label}
                      showQr={false}
                    />

                    <div className="my-5 text-[11.5px] leading-relaxed space-y-2">
                      <div>
                        <strong>
                          Sayın {inst.title} {inst.full_name},
                        </strong>
                      </div>
                      <p>
                        {termLabel} kapsamında aşağıda tarih, saat ve salon bilgileri belirtilen sınavlarda gözetmen
                        olarak görevlendirilmiş bulunmaktasınız. Sınav başlangıç saatinden en az 15 dakika önce sınav
                        evraklarını teslim almanız hususunda gereğini rica ederim.
                      </p>
                    </div>

                    <table className="print-table-fixed text-[10px]">
                      <colgroup>
                        <col style={{ width: '22%' }} />
                        <col style={{ width: '40%' }} />
                        <col style={{ width: '26%' }} />
                        <col style={{ width: '12%' }} />
                      </colgroup>
                      <thead>
                        <tr style={{ backgroundColor: pal.headerBg, color: pal.headerText }}>
                          <th className="p-2 border text-left" style={{ borderColor: pal.borderColor }}>
                            Tarih / Saat
                          </th>
                          <th className="p-2 border text-left" style={{ borderColor: pal.borderColor }}>
                            Ders
                          </th>
                          <th className="p-2 border text-left" style={{ borderColor: pal.borderColor }}>
                            Salon
                          </th>
                          <th className="p-2 border text-left" style={{ borderColor: pal.borderColor }}>
                            Süre
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {dutyRows.length === 0 ? (
                          <tr>
                            <td
                              colSpan={4}
                              className="p-4 border text-center text-[#64748B]"
                              style={{ borderColor: pal.borderColor }}
                            >
                              Bu öğretim elemanına atanmış gözetmenlik görevi bulunmuyor.
                            </td>
                          </tr>
                        ) : (
                          dutyRows.map(({ ex, iv, key }) => {
                            const c = courseMap.get(ex.course_id);
                            const rm = iv.room_id ? roomMap.get(iv.room_id) : null;
                            return (
                              <tr key={key}>
                                <td
                                  className="p-2 border font-mono tabular-nums"
                                  style={{ borderColor: pal.borderColor }}
                                >
                                  {formatTrDate(ex.exam_date)} {ex.start_time}
                                </td>
                                <td className="p-2 border font-semibold" style={{ borderColor: pal.borderColor }}>
                                  {c?.code} — {c?.name}
                                </td>
                                <td className="p-2 border" style={{ borderColor: pal.borderColor }}>
                                  {rm
                                    ? `${rm.code} (${rm.name})`
                                    : ex.rooms
                                        .map((r) => roomMap.get(r.room_id)?.code)
                                        .filter(Boolean)
                                        .join(', ') || '—'}
                                </td>
                                <td className="p-2 border tabular-nums" style={{ borderColor: pal.borderColor }}>
                                  {ex.duration_min} dk
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  <DocumentFooter
                    theme={docTheme}
                    showRules={false}
                    showSignatories={true}
                    signatories={settings?.signatories}
                    showStudioCredit={Boolean(settings?.show_studio_credit_in_docs)}
                    pageLabel={`Sayfa ${instIdx + 1} / ${assignmentInstructors.length}`}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 5: ROWS x COLS SEATING PLAN WITH PODIUM (AUTO-EXPANDS IF OVERFLOW) */}
      {tab === 'seating' && splitData && (
        <div className="space-y-6">
          {splitData.rooms.map((rm, rIdx) => {
            const cols = Math.max(1, rm.cols_count);
            const configuredSeats = rm.rows_count * cols;
            const exceedsConfigured = rm.students.length > configuredSeats;
            const effectiveRows = Math.max(rm.rows_count, Math.ceil(rm.students.length / cols));
            const totalSeats = effectiveRows * cols;
            const compactSeat = effectiveRows >= 8 || cols >= 6;

            return (
              <div
                key={rm.room_id}
                className={`print-sheet mx-auto bg-white text-[#0D0D0F] border border-[#CBD5E1] shadow-lg p-6 flex flex-col justify-between ${
                  rIdx < splitData.rooms.length - 1 ? 'print-page-break' : ''
                }`}
                style={{ width: '190mm', minHeight: '277mm' }}
              >
                <div>
                  <DocumentHeader
                    theme={docTheme}
                    universityName={settings?.university_name || 'Çanakkale Onsekiz Mart Üniversitesi'}
                    institutionName={settings?.institution_name || 'Biga Meslek Yüksekokulu'}
                    documentTitle="SINAV SALONU OTURMA DÜZENİ KROKİSİ"
                    subtitle={`${splitData.course.code} ${splitData.course.name} • ${rm.room_code} (${effectiveRows}×${cols})`}
                    termLabel={`${formatTrDate(splitData.exam.exam_date)} • ${splitData.exam.start_time}`}
                    versionLabel={grid.draft.version_label}
                    showQr={false}
                  />

                  {exceedsConfigured && (
                    <div className="no-print mb-3 p-2.5 rounded-lg bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)] text-[11px] flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>
                        Bu salonda {rm.students.length} öğrenci var ancak tanımlı kroki {configuredSeats} sıralık (
                        {rm.rows_count}×{cols}). Eksik öğrenci kalmaması için {effectiveRows}×{cols} olarak genişletildi.
                      </span>
                    </div>
                  )}

                  {/* Podium / Board */}
                  <div
                    className="mx-auto w-1/2 py-1.5 mb-4 text-center font-bold text-[10.5px] uppercase tracking-widest rounded border"
                    style={{ backgroundColor: pal.headerBg, color: pal.headerText, borderColor: pal.borderColor }}
                  >
                    KÜRSÜ / YAZI TAHTASI
                  </div>

                  {/* Seating Grid */}
                  <div
                    className="grid gap-1.5"
                    style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
                  >
                    {Array.from({ length: totalSeats }, (_, idx) => {
                      const student = rm.students[idx];
                      return (
                        <div
                          key={idx}
                          className={`${compactSeat ? 'p-1 min-h-[42px]' : 'p-2 min-h-[54px]'} rounded border text-center flex flex-col justify-center overflow-hidden`}
                          style={{
                            borderColor: student ? pal.accentText : '#CBD5E1',
                            backgroundColor: student ? pal.subtleBg : '#FFFFFF',
                          }}
                        >
                          <div className="text-[8px] font-mono text-[#64748B] tabular-nums">Sıra {idx + 1}</div>
                          {student ? (
                            <>
                              <div className={`${compactSeat ? 'text-[8.5px]' : 'text-[9.5px]'} font-bold leading-tight truncate`}>
                                {student.full_name}
                              </div>
                              <div className="text-[8px] font-mono text-[#475569] tabular-nums truncate">
                                {student.student_no}
                              </div>
                            </>
                          ) : (
                            <div className="text-[8.5px] text-[#94A3B8]">Boş</div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <DocumentFooter
                  theme={docTheme}
                  showRules={false}
                  showSignatories={false}
                  showStudioCredit={Boolean(settings?.show_studio_credit_in_docs)}
                  pageLabel={`${rm.room_code} • ${rm.students.length} / ${totalSeats} sıra • Sayfa ${rIdx + 1} / ${splitData.rooms.length}`}
                />
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 6: WHATSAPP / OBS ANNOUNCEMENT TEXT */}
      {tab === 'announcement' && announcement && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="surface-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-[15px] font-bold">Değişiklik / Revizyon Duyurusu</h2>
                <p className="text-[12px] text-[var(--text-secondary)]">
                  WhatsApp ve OBS duyurusu için hazır metin ({announcement.modifiedCount} değişiklik).
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyText('rev', announcement.revisionText)}
                className="btn-lime h-8 px-3 text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedKey === 'rev' ? (
                  <Check className="w-3.5 h-3.5 text-black" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-black" />
                )}
                {copiedKey === 'rev' ? 'Kopyalandı' : 'Kopyala'}
              </button>
            </div>
            <pre className="p-3.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12px] whitespace-pre-wrap font-sans leading-relaxed">
              {announcement.revisionText}
            </pre>
          </div>

          <div className="surface-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-[15px] font-bold">Tam Program Duyurusu</h2>
                <p className="text-[12px] text-[var(--text-secondary)]">
                  Tüm sınavların özet listesi (WhatsApp / e-posta uyumlu).
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyText('full', announcement.fullText)}
                className="h-8 px-3 rounded-lg border border-[var(--border-hairline)] text-[12px] font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                {copiedKey === 'full' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'full' ? 'Kopyalandı' : 'Kopyala'}
              </button>
            </div>
            <pre className="p-3.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12px] whitespace-pre-wrap font-sans leading-relaxed max-h-96 overflow-y-auto">
              {announcement.fullText}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
