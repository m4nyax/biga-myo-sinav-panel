import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Printer, Upload } from 'lucide-react';
import type {
  CourseDTO,
  DocTheme,
  ExamTermDTO,
  InstructorDTO,
  RoomDTO,
  ScheduledExamInput,
} from '@sinav-panel/shared';
import { apiFetch } from '../lib/api';
import { useSettingsStore } from '../store/settingsStore';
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

function formatTrDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return d && m && y ? `${d}.${m}.${y}` : iso;
}

export function DocumentsPage() {
  const settings = useSettingsStore((s) => s.settings);
  const activeTermId = useSettingsStore((s) => s.activeTermId);

  const [tab, setTab] = useState<EvrakTab>('split');
  const [docTheme, setDocTheme] = useState<DocTheme>(settings?.default_doc_theme || 'corporate');
  const [grid, setGrid] = useState<GridPayload | null>(null);
  const [selectedExamId, setSelectedExamId] = useState<number | null>(null);
  const [sortBy, setSortBy] = useState<'surname' | 'student_no'>('surname');
  const [splitData, setSplitData] = useState<SplitResult | null>(null);

  // Student paste import
  const [studentPaste, setStudentPaste] = useState('');
  const [importMsg, setImportMsg] = useState<string | null>(null);

  // Envelope layout (2 or 4 per A4)
  const [envelopePerPage, setEnvelopePerPage] = useState<2 | 4>(4);

  // Assignment letter selected instructor
  const [selectedInstructorId, setSelectedInstructorId] = useState<number | null>(null);

  // Announcements
  const [announcement, setAnnouncement] = useState<{
    modifiedCount: number;
    revisionText: string;
    fullText: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadGrid = useCallback(async () => {
    const q = activeTermId ? `?termId=${activeTermId}` : '';
    const dRes = await apiFetch<{ drafts: Array<{ id: number }> }>(`/api/scheduler/drafts${q}`);
    if (dRes.drafts.length === 0) return;
    const draftId = dRes.drafts[0].id;
    const g = await apiFetch<GridPayload>(`/api/scheduler/drafts/${draftId}/grid`);
    setGrid(g);
    if (g.exams.length > 0) setSelectedExamId((prev) => prev ?? g.exams[0].id);
    if (g.instructors.length > 0) setSelectedInstructorId((prev) => prev ?? g.instructors[0].id);

    const ann = await apiFetch<{ modifiedCount: number; revisionText: string; fullText: string }>(
      `/api/documents/announcements/${draftId}`
    );
    setAnnouncement(ann);
  }, [activeTermId]);

  useEffect(() => {
    loadGrid();
  }, [loadGrid]);

  const loadSplit = useCallback(async (examId: number, sort: 'surname' | 'student_no') => {
    const res = await apiFetch<SplitResult>(`/api/documents/exams/${examId}/split-students`, {
      method: 'POST',
      body: JSON.stringify({ sortBy: sort }),
    });
    setSplitData(res);
  }, []);

  useEffect(() => {
    if (selectedExamId) {
      loadSplit(selectedExamId, sortBy);
    }
  }, [selectedExamId, sortBy, loadSplit]);

  const handleImportStudents = async () => {
    if (!splitData || !studentPaste.trim()) return;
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

    if (students.length === 0) return;
    const res = await apiFetch<{ imported: number }>('/api/documents/enrollments/import', {
      method: 'POST',
      body: JSON.stringify({ course_id: splitData.course.id, students }),
    });
    setImportMsg(`${res.imported} öğrenci derse kaydedildi ve salonlara bölündü.`);
    setStudentPaste('');
    if (selectedExamId) await loadSplit(selectedExamId, sortBy);
  };

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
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

  return (
    <div className="space-y-5">
      {/* Header & Tabs (no-print) */}
      <div className="no-print space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-[22px] font-bold tracking-tight">Sınav Haftası Evrakları</h1>
            <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
              Öğrenci salon bölme, kapı/yoklama tutanağı, zarf etiketleri, görevlendirme yazısı, kroki ve duyurular.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={docTheme}
              onChange={(e) => setDocTheme(e.target.value as DocTheme)}
              className="input-field h-9 px-2.5 text-[12px]"
            >
              <option value="corporate">Resmi Kurumsal</option>
              <option value="odak">Odak / Stüdyo</option>
              <option value="mono">Ekonomik S/B</option>
            </select>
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
          <div className="no-print surface-card p-4 space-y-2.5">
            <div className="text-[13px] font-bold">
              Öğrenci Listesi Yapıştır (Öğrenci No [Tab/Virgül] Ad Soyad)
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
                Listeyi Kaydet ve Böl
              </button>
            </div>
            {importMsg && <div className="text-[12px] text-[var(--semantic-success)]">{importMsg}</div>}
          </div>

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
        </div>
      )}

      {/* TAB 2: DOOR LIST & ATTENDANCE ROSTER (PRINTABLE A4) */}
      {tab === 'attendance' && splitData && (
        <div className="space-y-6">
          {splitData.rooms.map((rm, rIdx) => (
            <div
              key={rm.room_id}
              className={`print-sheet mx-auto bg-white text-[#0D0D0F] border border-[#CBD5E1] shadow-lg p-6 ${
                rIdx < splitData.rooms.length - 1 ? 'print-page-break' : ''
              }`}
              style={{ width: '210mm', minHeight: '297mm' }}
            >
              <DocumentHeader
                theme={docTheme}
                universityName={settings?.university_name || 'Çanakkale Onsekiz Mart Üniversitesi'}
                institutionName={settings?.institution_name || 'Biga Meslek Yüksekokulu'}
                documentTitle="SINAV KAPI LİSTESİ VE YOKLAMA TUTANAĞI"
                subtitle={`${splitData.course.code} ${splitData.course.name} • Salon: ${rm.room_code} (${rm.room_name})`}
                termLabel={`${formatTrDate(splitData.exam.exam_date)} • ${splitData.exam.start_time}`}
                showQr={false}
              />

              <table className="w-full border-collapse text-[10px]">
                <thead>
                  <tr style={{ backgroundColor: pal.headerBg, color: pal.headerText }}>
                    <th className="p-1.5 border text-center w-10" style={{ borderColor: pal.borderColor }}>Sıra</th>
                    <th className="p-1.5 border text-left w-32" style={{ borderColor: pal.borderColor }}>Öğrenci No</th>
                    <th className="p-1.5 border text-left" style={{ borderColor: pal.borderColor }}>Adı Soyadı</th>
                    <th className="p-1.5 border text-center w-36" style={{ borderColor: pal.borderColor }}>İmza</th>
                  </tr>
                </thead>
                <tbody>
                  {rm.students.map((st) => (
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

              <div className="mt-4 p-3 rounded border text-[10px] grid grid-cols-3 gap-3" style={{ borderColor: pal.borderColor }}>
                <div>Toplam Öğrenci: <strong>{rm.students.length}</strong></div>
                <div>Sınava Giren: __________</div>
                <div>Sınava Girmeyen: __________</div>
              </div>

              <DocumentFooter
                theme={docTheme}
                showRules={false}
                showSignatories={true}
                signatories={[
                  { role: 'Gözetmen', title: 'İmza', name: '............................' },
                  { role: 'Ders Sorumlusu', title: 'İmza', name: '............................' },
                ]}
                showStudioCredit={Boolean(settings?.show_studio_credit_in_docs)}
                pageLabel={`Salon ${rIdx + 1} / ${splitData.rooms.length}`}
              />
            </div>
          ))}
        </div>
      )}

      {/* TAB 3: EXAM ENVELOPE LABELS (2 or 4 per A4 with dashed cut lines) */}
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

          <div
            className="print-sheet mx-auto bg-white text-[#0D0D0F] border border-[#CBD5E1] shadow-lg p-5 grid gap-4"
            style={{
              width: '210mm',
              minHeight: '297mm',
              gridTemplateColumns: envelopePerPage === 4 ? 'repeat(2, minmax(0, 1fr))' : '1fr',
            }}
          >
            {grid.exams.flatMap((ex) => {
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
                return (
                  <div
                    key={`${ex.id}-${idx}`}
                    className="border-2 border-dashed border-[#64748B] p-4 rounded flex flex-col justify-between print-avoid-break"
                  >
                    <div className="space-y-2">
                      <div
                        className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider flex justify-between"
                        style={{ backgroundColor: pal.headerBg, color: pal.headerText }}
                      >
                        <span>{settings?.institution_name || 'Biga Meslek Yüksekokulu'}</span>
                        <span>SINAV ZARFI</span>
                      </div>
                      <div className="text-[13px] font-bold">
                        {c.code} — {c.name}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 text-[10.5px] tabular-nums">
                        <div>Tarih: <strong>{formatTrDate(ex.exam_date)}</strong></div>
                        <div>Saat / Süre: <strong>{ex.start_time} ({ex.duration_min} dk)</strong></div>
                        <div>Salon: <strong>{rm ? `${rm.code} (${rm.name})` : '—'}</strong></div>
                        <div>Öğrenci Sayısı: <strong>{a.allocated_count}</strong></div>
                      </div>
                      <div className="text-[10px] text-[#334155]">
                        Gözetmen: <strong>{invs || 'Belirlenmedi'}</strong>
                      </div>
                    </div>
                    <div className="pt-3 mt-3 border-t border-[#CBD5E1] flex items-center justify-between text-[9.5px] text-[#475569]">
                      <span>☐ Soru Kağıtları</span>
                      <span>☐ Yoklama Tutanağı</span>
                      <span>☐ Cevap Kağıtları</span>
                    </div>
                  </div>
                );
              });
            })}
          </div>
        </div>
      )}

      {/* TAB 4: INVIGILATOR ASSIGNMENT LETTER */}
      {tab === 'assignment' && (
        <div className="space-y-4">
          <div className="no-print surface-card p-3.5 flex items-center gap-3">
            <label className="text-[12px] font-medium text-[var(--text-secondary)]">Öğretim Elemanı:</label>
            <select
              value={selectedInstructorId ?? ''}
              onChange={(e) => setSelectedInstructorId(Number(e.target.value))}
              className="input-field h-9 px-3 text-[13px]"
            >
              {grid.instructors.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.title} {i.full_name}
                </option>
              ))}
            </select>
          </div>

          {selectedInstructorId && (() => {
            const inst = instMap.get(selectedInstructorId);
            if (!inst) return null;
            const duties = grid.exams.filter((ex) =>
              ex.invigilators.some((iv) => iv.instructor_id === inst.id)
            );
            return (
              <div
                className="print-sheet mx-auto bg-white text-[#0D0D0F] border border-[#CBD5E1] shadow-lg p-8 flex flex-col justify-between"
                style={{ width: '210mm', minHeight: '297mm' }}
              >
                <div>
                  <DocumentHeader
                    theme={docTheme}
                    universityName={settings?.university_name || 'Çanakkale Onsekiz Mart Üniversitesi'}
                    institutionName={settings?.institution_name || 'Biga Meslek Yüksekokulu'}
                    documentTitle="SINAV GÖZETMENLİK GÖREVLENDİRME YAZISI"
                    termLabel={termLabel}
                    showQr={false}
                  />

                  <div className="my-5 text-[12px] leading-relaxed space-y-2">
                    <div>
                      <strong>Sayın {inst.title} {inst.full_name},</strong>
                    </div>
                    <p>
                      {termLabel} kapsamında aşağıda tarih, saat ve salon bilgileri belirtilen sınavlarda
                      gözetmen olarak görevlendirilmiş bulunmaktasınız. Sınav başlangıç saatinden en az 15
                      dakika önce sınav evraklarını teslim almanız hususunda gereğini rica ederim.
                    </p>
                  </div>

                  <table className="w-full border-collapse text-[10.5px]">
                    <thead>
                      <tr style={{ backgroundColor: pal.headerBg, color: pal.headerText }}>
                        <th className="p-2 border text-left" style={{ borderColor: pal.borderColor }}>Tarih / Saat</th>
                        <th className="p-2 border text-left" style={{ borderColor: pal.borderColor }}>Ders</th>
                        <th className="p-2 border text-left" style={{ borderColor: pal.borderColor }}>Salon</th>
                        <th className="p-2 border text-left" style={{ borderColor: pal.borderColor }}>Süre</th>
                      </tr>
                    </thead>
                    <tbody>
                      {duties.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="p-4 border text-center text-[#64748B]" style={{ borderColor: pal.borderColor }}>
                            Bu öğretim elemanına atanmış gözetmenlik görevi bulunmuyor.
                          </td>
                        </tr>
                      ) : (
                        duties.map((ex) => {
                          const c = courseMap.get(ex.course_id);
                          const myInv = ex.invigilators.find((iv) => iv.instructor_id === inst.id);
                          const rm = myInv?.room_id ? roomMap.get(myInv.room_id) : null;
                          return (
                            <tr key={ex.id}>
                              <td className="p-2 border font-mono tabular-nums" style={{ borderColor: pal.borderColor }}>
                                {formatTrDate(ex.exam_date)} {ex.start_time}
                              </td>
                              <td className="p-2 border font-semibold" style={{ borderColor: pal.borderColor }}>
                                {c?.code} — {c?.name}
                              </td>
                              <td className="p-2 border" style={{ borderColor: pal.borderColor }}>
                                {rm ? `${rm.code} (${rm.name})` : ex.rooms.map((r) => roomMap.get(r.room_id)?.code).join(', ')}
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
                />
              </div>
            );
          })()}
        </div>
      )}

      {/* TAB 5: ROWS x COLS SEATING PLAN WITH PODIUM (KÜRSÜ) */}
      {tab === 'seating' && splitData && (
        <div className="space-y-6">
          {splitData.rooms.map((rm, rIdx) => {
            const totalSeats = rm.rows_count * rm.cols_count;
            return (
              <div
                key={rm.room_id}
                className={`print-sheet mx-auto bg-white text-[#0D0D0F] border border-[#CBD5E1] shadow-lg p-6 ${
                  rIdx < splitData.rooms.length - 1 ? 'print-page-break' : ''
                }`}
                style={{ width: '210mm', minHeight: '297mm' }}
              >
                <DocumentHeader
                  theme={docTheme}
                  universityName={settings?.university_name || 'Çanakkale Onsekiz Mart Üniversitesi'}
                  institutionName={settings?.institution_name || 'Biga Meslek Yüksekokulu'}
                  documentTitle="SINAV SALONU OTURMA DÜZENİ KROKİSİ"
                  subtitle={`${splitData.course.code} ${splitData.course.name} • ${rm.room_code} (${rm.rows_count}×${rm.cols_count})`}
                  termLabel={`${formatTrDate(splitData.exam.exam_date)} • ${splitData.exam.start_time}`}
                  showQr={false}
                />

                {/* Podium / Board */}
                <div
                  className="mx-auto w-1/2 py-2 mb-5 text-center font-bold text-[11px] uppercase tracking-widest rounded border"
                  style={{ backgroundColor: pal.headerBg, color: pal.headerText, borderColor: pal.borderColor }}
                >
                  KÜRSÜ / YAZI TAHTASI
                </div>

                {/* Seating Grid */}
                <div
                  className="grid gap-2"
                  style={{ gridTemplateColumns: `repeat(${rm.cols_count}, minmax(0, 1fr))` }}
                >
                  {Array.from({ length: totalSeats }, (_, idx) => {
                    const student = rm.students[idx];
                    return (
                      <div
                        key={idx}
                        className="p-2 rounded border text-center min-h-[54px] flex flex-col justify-center"
                        style={{
                          borderColor: student ? pal.accentText : '#CBD5E1',
                          backgroundColor: student ? pal.subtleBg : '#FFFFFF',
                        }}
                      >
                        <div className="text-[9px] font-mono text-[#64748B] tabular-nums">Sıra {idx + 1}</div>
                        {student ? (
                          <>
                            <div className="text-[9.5px] font-bold leading-tight truncate">{student.full_name}</div>
                            <div className="text-[8.5px] font-mono text-[#475569] tabular-nums">{student.student_no}</div>
                          </>
                        ) : (
                          <div className="text-[9px] text-[#94A3B8]">Boş</div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <DocumentFooter
                  theme={docTheme}
                  showRules={false}
                  showSignatories={false}
                  showStudioCredit={Boolean(settings?.show_studio_credit_in_docs)}
                  pageLabel={`${rm.room_code} • ${rm.students.length} / ${totalSeats} sıra`}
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
                {copiedKey === 'rev' ? <Check className="w-3.5 h-3.5 text-black" /> : <Copy className="w-3.5 h-3.5 text-black" />}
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
