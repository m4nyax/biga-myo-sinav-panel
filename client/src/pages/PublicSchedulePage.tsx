import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CalendarPlus, MapPin, Search } from 'lucide-react';
import { EXAM_TYPE_LABELS, type ExamType } from '@sinav-panel/shared';
import { BrandLogo } from '../components/BrandLogo';

interface PublicSchedulePayload {
  institution: {
    institution_name: string;
    university_name: string;
    default_rules_text: string;
  };
  term: {
    academic_year: string;
    semester: string;
    exam_kind: string;
  };
  draft: {
    name: string;
    version_label: string;
    published_at: string | null;
    public_code: string;
  };
  programs: Array<{ id: number; code: string; name: string }>;
  exams: Array<{
    id: number;
    exam_date: string;
    start_time: string;
    duration_min: number;
    is_modified: boolean;
    previous_date: string | null;
    previous_time: string | null;
    course_code: string;
    course_name: string;
    exam_type: ExamType;
    rule_tags: string[];
    program_id: number | null;
    program_code: string;
    program_name: string;
    rooms: Array<{ code: string; name: string; building: string }>;
  }>;
}

function formatTrDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return d && m && y ? `${d}.${m}.${y}` : iso;
}

export function PublicSchedulePage() {
  const { publicCode } = useParams<{ publicCode: string }>();
  const [data, setData] = useState<PublicSchedulePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [programId, setProgramId] = useState('');

  useEffect(() => {
    if (!publicCode) return;
    fetch(`/api/public/schedule/${encodeURIComponent(publicCode)}`)
      .then(async (res) => {
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error || 'Program bulunamadı.');
        }
        return res.json();
      })
      .then((d) => setData(d))
      .catch((err) => setError(err.message));
  }, [publicCode]);

  const downloadIcs = (exams: PublicSchedulePayload['exams']) => {
    const pad = (n: number) => String(n).padStart(2, '0');
    const esc = (s: string) =>
      s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Biga MYO//Ogrenci Takvimi//TR',
      'X-WR-TIMEZONE:Europe/Istanbul',
    ];
    exams.forEach((ex, idx) => {
      const [y, m, d] = ex.exam_date.split('-').map(Number);
      const [hh, mm] = ex.start_time.split(':').map(Number);
      const startDt = new Date(Date.UTC(y, m - 1, d, hh, mm));
      const endDt = new Date(startDt.getTime() + ex.duration_min * 60_000);
      const fmtDt = (dt: Date) =>
        `${dt.getUTCFullYear()}${pad(dt.getUTCMonth() + 1)}${pad(dt.getUTCDate())}T${pad(dt.getUTCHours())}${pad(dt.getUTCMinutes())}00`;
      lines.push(
        'BEGIN:VEVENT',
        `UID:bmyo-pub-${ex.id}-${idx}@biga-sinav.duckdns.org`,
        `DTSTART;TZID=Europe/Istanbul:${fmtDt(startDt)}`,
        `DTEND;TZID=Europe/Istanbul:${fmtDt(endDt)}`,
        `SUMMARY:${esc(`${ex.course_code} ${ex.course_name}`)}`,
        `LOCATION:${esc(ex.rooms.map((r) => `${r.code} (${r.building})`).join(', ') || 'Biga MYO')}`,
        'END:VEVENT'
      );
    });
    lines.push('END:VCALENDAR');
    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `biga-myo-sinav-programi.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (error) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] flex items-center justify-center p-6">
        <div className="surface-card p-6 max-w-md text-center space-y-2">
          <BrandLogo variant="auto" size={56} className="mx-auto" />
          <div className="font-bold text-[16px]">Program Bulunamadı</div>
          <p className="text-[13px] text-[var(--text-secondary)]">{error}</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] flex items-center justify-center text-[13px] text-[var(--text-secondary)]">
        Sınav programı yükleniyor...
      </div>
    );
  }

  const filtered = data.exams.filter((ex) => {
    if (programId && ex.program_id !== Number(programId)) return false;
    if (search.trim()) {
      const q = search.toLocaleLowerCase('tr-TR');
      return (
        ex.course_code.toLocaleLowerCase('tr-TR').includes(q) ||
        ex.course_name.toLocaleLowerCase('tr-TR').includes(q) ||
        ex.program_name.toLocaleLowerCase('tr-TR').includes(q)
      );
    }
    return true;
  });

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] pb-12">
      {/* High-Contrast Mobile-First Header */}
      <header className="bg-[#070708] text-white px-4 py-5 border-b border-[#26262B]">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo variant="dark" size={44} />
            <div className="min-w-0">
              <div className="text-[11px] text-[#9A9AA3] truncate">{data.institution.university_name}</div>
              <div className="text-[16px] font-bold truncate">{data.institution.institution_name}</div>
              <div className="text-[12px] text-[#CCFF00] font-semibold">
                {data.term.academic_year} {data.term.semester} — {data.term.exam_kind} Sınav Programı
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => downloadIcs(filtered)}
            className="btn-lime h-9 px-3 text-[12px] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <CalendarPlus className="w-4 h-4 text-black" />
            <span className="hidden sm:inline">Takvime Ekle (.ics)</span>
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 pt-5 space-y-4">
        {/* Search & Program Filter */}
        <div className="surface-card p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Ders kodu veya adı ara..."
              className="input-field w-full h-10 pl-9 pr-3 text-[13px]"
            />
          </div>
          <select
            value={programId}
            onChange={(e) => setProgramId(e.target.value)}
            className="input-field w-full h-10 px-3 text-[13px]"
          >
            <option value="">Tüm Programlar ({data.programs.length})</option>
            {data.programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>
        </div>

        {/* Exam Cards */}
        <div className="space-y-2.5">
          {filtered.map((ex) => (
            <div
              key={ex.id}
              className="surface-card p-4 space-y-2"
              style={ex.is_modified ? { borderLeft: '4px solid #D97706' } : undefined}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-[13px] px-2 py-0.5 rounded bg-[var(--bg-subtle)]">
                    {ex.course_code}
                  </span>
                  <span className="font-bold text-[15px]">{ex.course_name}</span>
                </div>
                {ex.is_modified && (
                  <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)]">
                    GÜNCELLENDİ
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] tabular-nums">
                <span className="font-semibold">
                  {formatTrDate(ex.exam_date)} • {ex.start_time}
                </span>
                <span className="text-[var(--text-secondary)]">
                  {ex.duration_min} dk • {EXAM_TYPE_LABELS[ex.exam_type]}
                </span>
                <span className="text-[var(--text-secondary)]">{ex.program_name}</span>
              </div>

              {ex.is_modified && ex.previous_date && (
                <div className="text-[11px] text-[var(--semantic-warning)] tabular-nums">
                  Önceki saat: {formatTrDate(ex.previous_date)} {ex.previous_time}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1 text-[12px]">
                <MapPin className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                {ex.rooms.length === 0 ? (
                  <span className="text-[var(--text-secondary)]">Salon ilan edilecek</span>
                ) : (
                  ex.rooms.map((rm, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] font-medium"
                    >
                      {rm.code} — {rm.name} ({rm.building})
                    </span>
                  ))
                )}
              </div>
            </div>
          ))}

          {filtered.length === 0 && (
            <div className="surface-card p-8 text-center text-[13px] text-[var(--text-secondary)]">
              Aramanıza uygun sınav bulunamadı.
            </div>
          )}
        </div>

        {data.institution.default_rules_text && (
          <div className="surface-card p-4 space-y-1.5 text-[12px] text-[var(--text-secondary)] whitespace-pre-line">
            <div className="font-bold text-[12.5px] text-[var(--text-primary)]">Sınav Kuralları ve Hatırlatmalar</div>
            {data.institution.default_rules_text}
          </div>
        )}
      </main>
    </div>
  );
}
