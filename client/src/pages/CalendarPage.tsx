import { useCallback, useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Copy, Edit3, Plus, Trash2, X } from 'lucide-react';
import { formatTrDate, type ExamKind, type ExamTermDTO, type SemesterName } from '@sinav-panel/shared';
import { apiFetch } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { useSettingsStore } from '../store/settingsStore';
import { confirmDialog, toast } from '../store/uiStore';

function getDatesInRange(start: string, end: string): string[] {
  if (!start || !end || end < start) return [];
  const list: string[] = [];
  const cur = new Date(`${start}T12:00:00Z`);
  const last = new Date(`${end}T12:00:00Z`);
  let guard = 0;
  while (cur <= last && guard < 120) {
    list.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
    guard++;
  }
  return list;
}

export function CalendarPage() {
  const user = useAuthStore((s) => s.user);
  const canEdit = user?.role === 'admin' || user?.role === 'department_head';
  const [terms, setTerms] = useState<ExamTermDTO[]>([]);
  const [modal, setModal] = useState<Partial<ExamTermDTO> | null>(null);
  const [cloneSource, setCloneSource] = useState<ExamTermDTO | null>(null);
  const [cloneForm, setCloneForm] = useState({
    academic_year: '2025-2026',
    semester: 'Güz' as SemesterName,
    exam_kind: 'Final' as ExamKind,
    start_date: '2026-01-05',
    end_date: '2026-01-16',
    copy_schedule: true,
  });
  const [newSession, setNewSession] = useState('16:30');
  const [error, setError] = useState<string | null>(null);

  const fetchGlobalTerms = useSettingsStore((s) => s.fetchTerms);

  const loadData = useCallback(async () => {
    const res = await apiFetch<{ terms: ExamTermDTO[] }>('/api/terms');
    setTerms(res.terms);
    await fetchGlobalTerms();
  }, [fetchGlobalTerms]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const saveTerm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal) return;
    setError(null);
    try {
      const payload = {
        academic_year: modal.academic_year || '2025-2026',
        semester: (modal.semester || 'Güz') as SemesterName,
        exam_kind: (modal.exam_kind || 'Vize') as ExamKind,
        start_date: modal.start_date || '',
        end_date: modal.end_date || '',
        excluded_dates: modal.excluded_dates || [],
        session_times: modal.session_times || ['09:00', '10:30', '13:30', '15:00'],
        break_minutes:
          modal.break_minutes != null && Number.isFinite(Number(modal.break_minutes))
            ? Number(modal.break_minutes)
            : 15,
        is_active: Boolean(modal.is_active),
      };
      if (modal.id) {
        await apiFetch(`/api/terms/${modal.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      } else {
        await apiFetch('/api/terms', { method: 'POST', body: JSON.stringify(payload) });
      }
      setModal(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dönem kaydedilemedi.');
    }
  };

  const activateTerm = async (id: number) => {
    try {
      await apiFetch(`/api/terms/${id}/activate`, { method: 'POST' });
      toast.success('Aktif dönem güncellendi.');
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Aktif dönem değiştirilemedi.');
    }
  };

  const deleteTerm = async (t: ExamTermDTO) => {
    const ok = await confirmDialog({
      title: 'Sınav Dönemini Sil',
      message: `"${t.academic_year} ${t.semester} ${t.exam_kind}" dönemi çöp kutusuna taşınsın mı?`,
      confirmLabel: 'Çöp Kutusuna Taşı',
      danger: true,
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/terms/${t.id}`, { method: 'DELETE' });
      toast.success('Dönem çöp kutusuna taşındı.');
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Dönem silinemedi.');
    }
  };

  const handleClone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cloneSource) return;
    setError(null);
    if (cloneForm.end_date < cloneForm.start_date) {
      setError('Bitiş tarihi başlangıç tarihinden önce olamaz.');
      return;
    }
    try {
      await apiFetch(`/api/terms/${cloneSource.id}/clone`, {
        method: 'POST',
        body: JSON.stringify(cloneForm),
      });
      setCloneSource(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dönem kopyalanamadı.');
    }
  };

  const toggleExcludedDate = (iso: string) => {
    if (!modal) return;
    const list = modal.excluded_dates || [];
    const next = list.includes(iso) ? list.filter((d) => d !== iso) : [...list, iso];
    setModal({ ...modal, excluded_dates: next });
  };

  const addSessionTime = () => {
    if (!modal || !/^\d{2}:\d{2}$/.test(newSession)) return;
    const list = modal.session_times || [];
    if (!list.includes(newSession)) {
      setModal({ ...modal, session_times: [...list, newSession].sort() });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight">Akademik Takvim & Sınav Dönemleri</h1>
          <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
            Tarih aralığı, tatil günleri, günlük seans saatleri, mola süresi ve Vize → Final/Bütünleme klonlama.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => {
              setError(null);
              setModal({
                academic_year: '2025-2026',
                semester: 'Güz',
                exam_kind: 'Vize',
                start_date: '2025-11-10',
                end_date: '2025-11-14',
                excluded_dates: [],
                session_times: ['09:00', '10:30', '13:30', '15:00'],
                break_minutes: 15,
                is_active: terms.length === 0,
              });
            }}
            className="btn-lime h-9 px-3.5 inline-flex items-center gap-1.5 text-[13px] cursor-pointer"
          >
            <Plus className="w-4 h-4 text-black" />
            Yeni Sınav Dönemi
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {terms.map((t) => (
          <div
            key={t.id}
            className="surface-card p-5 space-y-3"
            style={t.is_active ? { borderLeft: '3px solid #CCFF00' } : undefined}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[var(--text-secondary)]" />
                  <span className="font-bold text-[15px]">
                    {t.academic_year} {t.semester} — {t.exam_kind}
                  </span>
                  {t.is_active && (
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[var(--semantic-success-bg)] text-[var(--semantic-success)]">
                      Aktif
                    </span>
                  )}
                </div>
                <div className="text-[12px] text-[var(--text-secondary)] tabular-nums mt-1">
                  {formatTrDate(t.start_date)} – {formatTrDate(t.end_date)} • Mola: {t.break_minutes} dk
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setCloneSource(t);
                    setCloneForm({
                      academic_year: t.academic_year,
                      semester: t.semester,
                      exam_kind: t.exam_kind === 'Vize' ? 'Final' : 'Bütünleme',
                      start_date: t.start_date,
                      end_date: t.end_date,
                      copy_schedule: true,
                    });
                  }}
                  title="Dönemi Kopyala (Final/Bütünleme/Mazeret)"
                  className="p-1.5 rounded hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setModal(t);
                  }}
                  className="p-1.5 rounded hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteTerm(t)}
                  className="p-1.5 rounded hover:bg-[var(--semantic-danger-bg)] hover:text-[var(--semantic-danger)] text-[var(--text-secondary)] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {t.session_times.map((st) => (
                <span
                  key={st}
                  className="px-2 py-0.5 rounded text-[11px] font-mono tabular-nums bg-[var(--bg-subtle)] border border-[var(--border-hairline)]"
                >
                  {st}
                </span>
              ))}
            </div>

            {t.excluded_dates.length > 0 && (
              <div className="text-[11px] text-[var(--text-secondary)]">
                Kapalı günler: {t.excluded_dates.map(formatTrDate).join(', ')}
              </div>
            )}

            {!t.is_active && (
              <button
                type="button"
                onClick={() => activateTerm(t.id)}
                className="h-8 px-3 rounded-lg border border-[var(--border-hairline)] text-[12px] font-medium inline-flex items-center gap-1.5 hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Aktif Dönem Yap
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Create/Edit Term Modal */}
      {modal && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" onClick={() => setModal(null)}>
          <form
            onSubmit={saveTerm}
            onClick={(e) => e.stopPropagation()}
            className="surface-card w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-bold">{modal.id ? 'Dönemi Düzenle' : 'Yeni Sınav Dönemi'}</h2>
              <button type="button" onClick={() => setModal(null)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {error && <div className="p-2.5 rounded-lg text-[12px] bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]">{error}</div>}
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Akademik Yıl</label>
                <input
                  required
                  value={modal.academic_year || ''}
                  onChange={(e) => setModal({ ...modal, academic_year: e.target.value })}
                  placeholder="2025-2026"
                  className="input-field w-full h-9 px-3 text-[13px] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Yarıyıl</label>
                <select
                  value={modal.semester ?? 'Güz'}
                  onChange={(e) => setModal({ ...modal, semester: e.target.value as SemesterName })}
                  className="input-field w-full h-9 px-3 text-[13px]"
                >
                  <option value="Güz">Güz</option>
                  <option value="Bahar">Bahar</option>
                  <option value="Yaz">Yaz</option>
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Sınav Türü</label>
                <select
                  value={modal.exam_kind ?? 'Vize'}
                  onChange={(e) => setModal({ ...modal, exam_kind: e.target.value as ExamKind })}
                  className="input-field w-full h-9 px-3 text-[13px]"
                >
                  <option value="Vize">Vize</option>
                  <option value="Final">Final</option>
                  <option value="Bütünleme">Bütünleme</option>
                  <option value="Mazeret">Mazeret</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Başlangıç</label>
                <input
                  type="date"
                  required
                  value={modal.start_date || ''}
                  onChange={(e) => setModal({ ...modal, start_date: e.target.value })}
                  className="input-field w-full h-9 px-2.5 text-[12px] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Bitiş</label>
                <input
                  type="date"
                  required
                  value={modal.end_date || ''}
                  onChange={(e) => setModal({ ...modal, end_date: e.target.value })}
                  className="input-field w-full h-9 px-2.5 text-[12px] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Mola (dk)</label>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={modal.break_minutes ?? 15}
                  onChange={(e) => setModal({ ...modal, break_minutes: Number(e.target.value) })}
                  className="input-field w-full h-9 px-2.5 text-[13px] tabular-nums"
                />
              </div>
            </div>

            {/* Session Times */}
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Günlük Seans Saatleri</label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {(modal.session_times || []).map((st) => (
                  <span
                    key={st}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--bg-subtle)] text-[12px] font-mono tabular-nums"
                  >
                    {st}
                    <button
                      type="button"
                      onClick={() =>
                        setModal({ ...modal, session_times: (modal.session_times || []).filter((x) => x !== st) })
                      }
                      className="text-[var(--text-secondary)] hover:text-[var(--semantic-danger)] cursor-pointer"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="time"
                  value={newSession}
                  onChange={(e) => setNewSession(e.target.value)}
                  className="input-field h-8 px-2 text-[12px] font-mono"
                />
                <button
                  type="button"
                  onClick={addSessionTime}
                  className="h-8 px-3 rounded-lg border border-[var(--border-hairline)] text-[12px] font-medium hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  Seans Ekle
                </button>
              </div>
            </div>

            {/* Holiday / Weekend Exclusion Toggles */}
            {modal.start_date && modal.end_date && modal.end_date >= modal.start_date && (
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                  Tatil / Kapalı Günler (kapatmak için güne tıklayın)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {getDatesInRange(modal.start_date, modal.end_date).map((iso) => {
                    const excluded = (modal.excluded_dates || []).includes(iso);
                    return (
                      <button
                        key={iso}
                        type="button"
                        onClick={() => toggleExcludedDate(iso)}
                        className={`px-2 py-1 rounded text-[11px] font-mono tabular-nums border cursor-pointer ${
                          excluded
                            ? 'bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)] border-[var(--semantic-danger)]/40 line-through'
                            : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)]'
                        }`}
                      >
                        {formatTrDate(iso)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <label className="flex items-center gap-2 text-[13px] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(modal.is_active)}
                onChange={(e) => setModal({ ...modal, is_active: e.target.checked })}
              />
              Aktif dönem olarak ayarla
            </label>

            <label className="flex items-center gap-2 text-[12px] cursor-pointer">
              <input
                type="checkbox"
                checked={cloneForm.copy_schedule}
                onChange={(e) => setCloneForm({ ...cloneForm, copy_schedule: e.target.checked })}
              />
              Mevcut sınav yerleşimlerini yeni tarihlere kaydırarak kopyala
            </label>
            {error && (
              <div className="p-2.5 rounded-lg text-[12px] bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]">
                {error}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModal(null)} className="h-9 px-4 rounded-lg border border-[var(--border-hairline)] text-[13px] cursor-pointer">
                İptal
              </button>
              <button type="submit" className="btn-lime h-9 px-4 text-[13px] cursor-pointer">
                Kaydet
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Clone Term Modal */}
      {cloneSource && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" onClick={() => setCloneSource(null)}>
          <form
            onSubmit={handleClone}
            onClick={(e) => e.stopPropagation()}
            className="surface-card w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-bold">Dönem Kopyala</h2>
              <button type="button" onClick={() => setCloneSource(null)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[12px] text-[var(--text-secondary)]">
              Kaynak: <strong>{cloneSource.academic_year} {cloneSource.semester} {cloneSource.exam_kind}</strong> (seans saatleri ve mola süresi kopyalanır).
            </p>
            <div className="grid grid-cols-3 gap-2.5">
              <input
                required
                value={cloneForm.academic_year}
                onChange={(e) => setCloneForm({ ...cloneForm, academic_year: e.target.value })}
                className="input-field h-9 px-2.5 text-[12px]"
              />
              <select
                value={cloneForm.semester}
                onChange={(e) => setCloneForm({ ...cloneForm, semester: e.target.value as SemesterName })}
                className="input-field h-9 px-2 text-[12px]"
              >
                <option value="Güz">Güz</option>
                <option value="Bahar">Bahar</option>
                <option value="Yaz">Yaz</option>
              </select>
              <select
                value={cloneForm.exam_kind}
                onChange={(e) => setCloneForm({ ...cloneForm, exam_kind: e.target.value as ExamKind })}
                className="input-field h-9 px-2 text-[12px]"
              >
                <option value="Vize">Vize</option>
                <option value="Final">Final</option>
                <option value="Bütünleme">Bütünleme</option>
                <option value="Mazeret">Mazeret</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Yeni Başlangıç</label>
                <input
                  type="date"
                  required
                  value={cloneForm.start_date}
                  onChange={(e) => setCloneForm({ ...cloneForm, start_date: e.target.value })}
                  className="input-field w-full h-9 px-2.5 text-[12px]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Yeni Bitiş</label>
                <input
                  type="date"
                  required
                  value={cloneForm.end_date}
                  onChange={(e) => setCloneForm({ ...cloneForm, end_date: e.target.value })}
                  className="input-field w-full h-9 px-2.5 text-[12px]"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-[12px] cursor-pointer">
              <input
                type="checkbox"
                checked={cloneForm.copy_schedule}
                onChange={(e) => setCloneForm({ ...cloneForm, copy_schedule: e.target.checked })}
              />
              Mevcut sınav yerleşimlerini yeni tarihlere kaydırarak kopyala
            </label>
            {error && (
              <div className="p-2.5 rounded-lg text-[12px] bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]">
                {error}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCloneSource(null)} className="h-9 px-4 rounded-lg border border-[var(--border-hairline)] text-[13px] cursor-pointer">
                İptal
              </button>
              <button type="submit" className="btn-lime h-9 px-4 text-[13px] cursor-pointer">
                Kopyala
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
