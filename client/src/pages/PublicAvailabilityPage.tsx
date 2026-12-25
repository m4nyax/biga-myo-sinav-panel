import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, Lock, Save } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';

const WEEKDAYS = [
  { num: 1, label: 'Pazartesi' },
  { num: 2, label: 'Salı' },
  { num: 3, label: 'Çarşamba' },
  { num: 4, label: 'Perşembe' },
  { num: 5, label: 'Cuma' },
];
const DEFAULT_SESSIONS = ['09:00', '10:30', '13:30', '15:00'];

export function PublicAvailabilityPage() {
  const { token } = useParams<{ token: string }>();
  const [instructor, setInstructor] = useState<{
    title: string;
    full_name: string;
    availability_locked: boolean;
  } | null>(null);
  const [sessions, setSessions] = useState<string[]>(DEFAULT_SESSIONS);
  const [unavailKeys, setUnavailKeys] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    fetch(`/api/public/availability/${encodeURIComponent(token)}`)
      .then(async (res) => {
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error || 'Bağlantı geçersiz.');
        }
        return res.json();
      })
      .then((data) => {
        setInstructor(data.instructor);
        if (Array.isArray(data.session_times) && data.session_times.length > 0) {
          setSessions(data.session_times);
        }
        const set = new Set<string>();
        for (const s of data.slots || []) {
          if (s.day_of_week) set.add(`${s.day_of_week}|${s.session_label}`);
        }
        setUnavailKeys(set);
      })
      .catch((err) => setError(err.message));
  }, [token]);

  const toggle = (day: number, session: string) => {
    if (instructor?.availability_locked) return;
    setSaved(false);
    const key = `${day}|${session}`;
    setUnavailKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSave = async () => {
    if (!token || instructor?.availability_locked) return;
    setSaving(true);
    setError(null);
    try {
      const slots = Array.from(unavailKeys).map((k) => {
        const [d, s] = k.split('|');
        return { day_of_week: Number(d), session_label: s, reason: 'Müsait değil' };
      });
      const res = await fetch(`/api/public/availability/${encodeURIComponent(token)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ term_id: null, slots }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || 'Kaydedilemedi.');
      }
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hata oluştu.');
    } finally {
      setSaving(false);
    }
  };

  if (error && !instructor) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] flex items-center justify-center p-6">
        <div className="surface-card p-6 max-w-md text-center space-y-2">
          <BrandLogo variant="auto" size={56} className="mx-auto" />
          <div className="font-bold text-[16px]">Bağlantı Geçersiz</div>
          <p className="text-[13px] text-[var(--text-secondary)]">{error}</p>
        </div>
      </div>
    );
  }

  if (!instructor) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] flex items-center justify-center text-[13px] text-[var(--text-secondary)]">
        Yükleniyor...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] p-4 sm:p-8">
      <div className="max-w-2xl mx-auto surface-card p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-3.5 pb-4 border-b border-[var(--border-hairline)]">
          <BrandLogo variant="auto" size={48} />
          <div>
            <div className="text-[11px] text-[var(--text-secondary)]">Biga Meslek Yüksekokulu • Sınav Müsaitlik Formu</div>
            <h1 className="text-[18px] font-bold">
              Sayın {instructor.title} {instructor.full_name}
            </h1>
          </div>
        </div>

        {instructor.availability_locked && (
          <div className="p-3 rounded-lg bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)] text-[13px] flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0" />
            Müsaitlik girişi yönetici tarafından kilitlenmiştir. Değişiklik için sınav koordinatörüne ulaşın.
          </div>
        )}

        {saved && (
          <div className="p-3 rounded-lg bg-[var(--semantic-success-bg)] text-[var(--semantic-success)] text-[13px] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            Müsaitlik tercihleriniz başarıyla kaydedildi.
          </div>
        )}

        {error && (
          <div className="p-3 rounded-lg bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)] text-[13px]">
            {error}
          </div>
        )}

        <p className="text-[13px] text-[var(--text-secondary)]">
          Sınav görevine <strong>uygun olmadığınız</strong> saat dilimlerine dokunarak kırmızıya çevirin,
          ardından <strong>Kaydet</strong> düğmesine basın.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr>
                <th className="p-2 text-left text-[var(--text-secondary)]">Seans</th>
                {WEEKDAYS.map((d) => (
                  <th key={d.num} className="p-2 text-center font-semibold">
                    {d.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sessions.map((session) => (
                <tr key={session}>
                  <td className="p-2 font-mono font-bold tabular-nums text-[var(--text-secondary)]">{session}</td>
                  {WEEKDAYS.map((day) => {
                    const isUnavail = unavailKeys.has(`${day.num}|${session}`);
                    return (
                      <td key={day.num} className="p-1">
                        <button
                          type="button"
                          disabled={instructor.availability_locked}
                          onClick={() => toggle(day.num, session)}
                          className={`w-full h-11 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                            isUnavail
                              ? 'bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)] border-[var(--semantic-danger)]/40'
                              : 'bg-[var(--semantic-success-bg)] text-[var(--semantic-success)] border-[var(--semantic-success)]/30'
                          }`}
                        >
                          {isUnavail ? 'Uygun Değil' : 'Müsait'}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {!instructor.availability_locked && (
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="btn-lime w-full h-10 inline-flex items-center justify-center gap-2 text-[14px] cursor-pointer"
          >
            <Save className="w-4 h-4 text-black" />
            {saving ? 'Kaydediliyor...' : 'Müsaitlik Tercihlerimi Kaydet'}
          </button>
        )}
      </div>
    </div>
  );
}
