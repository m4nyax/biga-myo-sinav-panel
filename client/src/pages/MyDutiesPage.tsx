import { useCallback, useEffect, useState } from 'react';
import { Calendar, CalendarPlus, CheckCircle2, Clock, Lock, MapPin, UserCheck } from 'lucide-react';
import {
  EXAM_TYPE_LABELS,
  formatTrDate,
  type ExamTermDTO,
  type ExamType,
  type InstructorLoadSummary,
  type InstructorUnavailabilityDTO,
} from '@sinav-panel/shared';
import { apiFetch } from '../lib/api';
import { useSettingsStore } from '../store/settingsStore';
import { toast } from '../store/uiStore';

interface MyDutyItem {
  exam_id: number;
  exam_date: string;
  start_time: string;
  duration_min: number;
  is_modified: boolean;
  course_code: string;
  course_name: string;
  exam_type: ExamType;
  program_label: string;
  is_course_owner: boolean;
  is_invigilator: boolean;
  rooms: string[];
}

interface MyDutiesPayload {
  instructor: {
    id: number;
    title: string;
    full_name: string;
    email: string | null;
    can_invigilate: boolean;
    max_daily_tasks: number;
    availability_locked: boolean;
  } | null;
  term: ExamTermDTO | null;
  draft: { id: number; name: string; version_label: string; status: string } | null;
  duties: MyDutyItem[];
  load: InstructorLoadSummary | null;
  unavailability: InstructorUnavailabilityDTO[];
}

const WEEKDAYS = [
  { num: 1, label: 'Pazartesi' },
  { num: 2, label: 'Salı' },
  { num: 3, label: 'Çarşamba' },
  { num: 4, label: 'Perşembe' },
  { num: 5, label: 'Cuma' },
];

export function MyDutiesPage() {
  const activeTermId = useSettingsStore((s) => s.activeTermId);
  const termsLoaded = useSettingsStore((s) => s.termsLoaded);
  const [data, setData] = useState<MyDutiesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailKeys, setUnavailKeys] = useState<Set<string>>(new Set());
  const [savingGrid, setSavingGrid] = useState(false);

  const loadData = useCallback(async () => {
    if (!termsLoaded) return;
    setLoading(true);
    try {
      const q = activeTermId ? `?termId=${activeTermId}` : '';
      const res = await apiFetch<MyDutiesPayload>(`/api/scheduler/my-duties${q}`);
      setData(res);
      const s = new Set<string>();
      for (const u of res.unavailability || []) {
        if (u.day_of_week) s.add(`${u.day_of_week}|${u.session_label}`);
      }
      setUnavailKeys(s);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Görevler yüklenemedi.');
    } finally {
      setLoading(false);
    }
  }, [activeTermId, termsLoaded]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleSlot = async (day: number, session: string) => {
    if (!data?.instructor) return;
    if (data.instructor.availability_locked) {
      toast.error('Müsaitlik girişi yönetici tarafından kilitlenmiştir.');
      return;
    }
    const key = `${day}|${session}`;
    const next = new Set(unavailKeys);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setUnavailKeys(next);

    setSavingGrid(true);
    try {
      const slots = Array.from(next).map((k) => {
        const [d, sess] = k.split('|');
        return { day_of_week: Number(d), session_label: sess, reason: 'Müsait değil' };
      });
      await apiFetch(`/api/academic/instructors/${data.instructor.id}/unavailability`, {
        method: 'PUT',
        body: JSON.stringify({ term_id: null, slots }),
      });
      toast.success('Müsaitlik tercihiniz kaydedildi.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Müsaitlik kaydedilemedi.');
    } finally {
      setSavingGrid(false);
    }
  };

  if (loading) {
    return (
      <div className="surface-card p-10 text-center text-[13px] text-[var(--text-secondary)]">
        Görevleriniz yükleniyor...
      </div>
    );
  }

  if (!data?.instructor) {
    return (
      <div className="surface-card p-10 text-center space-y-2 max-w-xl mx-auto">
        <UserCheck className="w-8 h-8 mx-auto text-[var(--text-secondary)]" />
        <h1 className="text-[16px] font-bold">Eşleşen Öğretim Elemanı Kaydı Bulunamadı</h1>
        <p className="text-[13px] text-[var(--text-secondary)]">
          Hesabınızın e-posta adresi veya Ad Soyad bilgisi <strong>Öğretim Elemanları</strong> listesindeki bir
          kayıtla eşleştiğinde kişisel sınav görevleriniz ve müsaitlik ızgaranız burada otomatik görünür.
        </p>
      </div>
    );
  }

  const sessions = data.term?.session_times?.length ? data.term.session_times : ['09:00', '10:30', '13:30', '15:00'];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight">Benim Görevlerim</h1>
          <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
            Sayın <strong>{data.instructor.title} {data.instructor.full_name}</strong>
            {data.term ? ` • ${data.term.academic_year} ${data.term.semester} ${data.term.exam_kind}` : ''}
          </p>
        </div>

        <a
          href={`/api/academic/instructors/${data.instructor.id}/ics`}
          className="btn-lime h-9 px-4 inline-flex items-center gap-2 text-[13px] shrink-0"
        >
          <CalendarPlus className="w-4 h-4 text-black" />
          Takvime Ekle (.ics)
        </a>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 tabular-nums">
        <div className="surface-card p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Toplam Sınav / Görev</div>
          <div className="text-[24px] font-bold mt-1">{data.duties.length}</div>
        </div>
        <div className="surface-card p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Gözetmenlik Yükü</div>
          <div className="text-[24px] font-bold mt-1">{data.load?.total ?? 0}</div>
        </div>
        <div className="surface-card p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Sabah / Öğleden Sonra</div>
          <div className="text-[24px] font-bold mt-1">
            {data.load?.morning ?? 0} / {data.load?.afternoon ?? 0}
          </div>
        </div>
        <div className="surface-card p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Günlük Maks. Sınır</div>
          <div className="text-[24px] font-bold mt-1">{data.instructor.max_daily_tasks}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Duties List */}
        <div className="lg:col-span-7 surface-card p-5 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-[var(--border-hairline)]">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[var(--text-secondary)]" />
              <h2 className="text-[15px] font-bold">Sınav & Gözetmenlik Programım</h2>
            </div>
            {data.draft && (
              <span className="text-[11px] px-2 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                {data.draft.version_label}
              </span>
            )}
          </div>

          {data.duties.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-[var(--text-secondary)]">
              <CheckCircle2 className="w-6 h-6 mx-auto mb-2 text-[var(--semantic-success)]" />
              Bu dönem için atanmış sınav göreviniz bulunmuyor.
            </div>
          ) : (
            <div className="space-y-2.5">
              {data.duties.map((d) => (
                <div
                  key={d.exam_id}
                  className="p-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/40 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-[13.5px]">
                      <span className="font-mono mr-1.5">{d.course_code}</span>
                      {d.course_name}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {d.is_course_owner && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[var(--semantic-info-bg)] text-[var(--semantic-info)]">
                          Ders Sorumlusu
                        </span>
                      )}
                      {d.is_invigilator && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[#CCFF00] text-black">
                          Gözetmen
                        </span>
                      )}
                      {d.is_modified && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)]">
                          DEĞİŞTİ
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[12px] text-[var(--text-secondary)] tabular-nums">
                    <span className="inline-flex items-center gap-1 font-semibold text-[var(--text-primary)]">
                      <Clock className="w-3.5 h-3.5" />
                      {formatTrDate(d.exam_date)} • {d.start_time} ({d.duration_min} dk)
                    </span>
                    <span>{EXAM_TYPE_LABELS[d.exam_type]}</span>
                    {d.program_label && <span>{d.program_label}</span>}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-[var(--text-secondary)]">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>{d.rooms.length > 0 ? d.rooms.join(', ') : 'Salon henüz atanmadı'}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Own Availability Grid */}
        <div className="lg:col-span-5 surface-card p-5 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-[var(--border-hairline)]">
            <div>
              <h2 className="text-[15px] font-bold">Müsaitlik Tercihlerim</h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Uygun olmadığınız saatlere dokunarak işaretleyin.
              </p>
            </div>
            {data.instructor.availability_locked ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-semibold bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)]">
                <Lock className="w-3 h-3" />
                Kilitli
              </span>
            ) : (
              <span className="text-[11px] text-[var(--text-secondary)]">
                {savingGrid ? 'Kaydediliyor...' : 'Otomatik kaydolur'}
              </span>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[11.5px]">
              <thead>
                <tr>
                  <th className="p-1.5 text-left text-[var(--text-secondary)]">Seans</th>
                  {WEEKDAYS.map((w) => (
                    <th key={w.num} className="p-1.5 text-center font-semibold">
                      {w.label.slice(0, 3)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sessions.map((sess) => (
                  <tr key={sess}>
                    <td className="p-1.5 font-mono font-bold tabular-nums text-[var(--text-secondary)]">{sess}</td>
                    {WEEKDAYS.map((w) => {
                      const isUnavail = unavailKeys.has(`${w.num}|${sess}`);
                      return (
                        <td key={w.num} className="p-1">
                          <button
                            type="button"
                            disabled={data.instructor!.availability_locked}
                            onClick={() => toggleSlot(w.num, sess)}
                            className={`w-full h-9 rounded-lg border text-[10px] font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                              isUnavail
                                ? 'bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)] border-[var(--semantic-danger)]/40'
                                : 'bg-[var(--semantic-success-bg)] text-[var(--semantic-success)] border-[var(--semantic-success)]/30'
                            }`}
                          >
                            {isUnavail ? 'Kapalı' : 'Müsait'}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
