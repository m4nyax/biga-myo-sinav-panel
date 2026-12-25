import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  FileSpreadsheet,
  Lock,
  Plus,
  RefreshCw,
  ShieldOff,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import type {
  DepartmentDTO,
  InstructorDTO,
  InstructorUnavailabilityDTO,
} from '@sinav-panel/shared';
import { apiFetch } from '../lib/api';
import { ExcelImportModal } from '../components/ExcelImportModal';
import { useAuthStore } from '../store/authStore';
import { useSettingsStore } from '../store/settingsStore';
import { confirmDialog, toast } from '../store/uiStore';

const WEEKDAYS = [
  { num: 1, label: 'Pazartesi' },
  { num: 2, label: 'Salı' },
  { num: 3, label: 'Çarşamba' },
  { num: 4, label: 'Perşembe' },
  { num: 5, label: 'Cuma' },
];
const DEFAULT_SESSIONS = ['09:00', '10:30', '13:30', '15:00'];

export function InstructorsPage() {
  const user = useAuthStore((s) => s.user);
  const canEdit = user?.role === 'admin' || user?.role === 'department_head';
  const terms = useSettingsStore((s) => s.terms);
  const activeTermId = useSettingsStore((s) => s.activeTermId);
  const activeTerm = terms.find((t) => t.id === activeTermId) || terms[0] || null;
  const sessions = activeTerm?.session_times?.length ? activeTerm.session_times : DEFAULT_SESSIONS;

  const [instructors, setInstructors] = useState<InstructorDTO[]>([]);
  const [departments, setDepartments] = useState<DepartmentDTO[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [unavailKeys, setUnavailKeys] = useState<Set<string>>(new Set());
  const [savingGrid, setSavingGrid] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const [modal, setModal] = useState<Partial<InstructorDTO> | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const [iRes, dRes] = await Promise.all([
      apiFetch<{ instructors: InstructorDTO[] }>('/api/academic/instructors'),
      apiFetch<{ departments: DepartmentDTO[] }>('/api/academic/departments'),
    ]);
    setInstructors(iRes.instructors);
    setDepartments(dRes.departments);
    setSelectedId((prev) =>
      prev && iRes.instructors.some((i) => i.id === prev) ? prev : iRes.instructors[0]?.id ?? null
    );
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const loadUnavailability = useCallback(async (instId: number) => {
    const res = await apiFetch<{ slots: InstructorUnavailabilityDTO[] }>(
      `/api/academic/instructors/${instId}/unavailability`
    );
    const set = new Set<string>();
    for (const s of res.slots) {
      if (s.day_of_week) {
        set.add(`${s.day_of_week}|${s.session_label}`);
      }
    }
    setUnavailKeys(set);
  }, []);

  useEffect(() => {
    if (selectedId) loadUnavailability(selectedId);
  }, [selectedId, loadUnavailability]);

  const selectedInstructor = instructors.find((i) => i.id === selectedId) || null;
  const deptName = (id: number | null) => departments.find((d) => d.id === id)?.name || 'Bölüm atanmadı';

  const toggleSlot = async (day: number, session: string) => {
    if (!selectedId) return;
    const key = `${day}|${session}`;
    const next = new Set(unavailKeys);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setUnavailKeys(next);

    setSavingGrid(true);
    try {
      const slots = Array.from(next).map((k) => {
        const [d, s] = k.split('|');
        return { day_of_week: Number(d), session_label: s, reason: 'Müsait değil' };
      });
      await apiFetch(`/api/academic/instructors/${selectedId}/unavailability`, {
        method: 'PUT',
        body: JSON.stringify({ term_id: null, slots }),
      });
    } finally {
      setSavingGrid(false);
    }
  };

  const copyAvailabilityLink = async (inst: InstructorDTO) => {
    try {
      const url = `${window.location.origin}/musaitlik/${inst.availability_token}`;
      await navigator.clipboard.writeText(url);
      setCopiedId(inst.id);
      toast.success('Müsaitlik linki panoya kopyalandı.');
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      toast.error('Panoya kopyalama izni reddedildi.');
    }
  };

  const regenerateToken = async (inst: InstructorDTO) => {
    const ok = await confirmDialog({
      title: 'Müsaitlik Linkini Yenile',
      message: 'Kişisel müsaitlik linki yenilensin mi? Eski link geçersiz olacaktır.',
      confirmLabel: 'Yenile',
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/academic/instructors/${inst.id}/token/regenerate`, { method: 'POST' });
      toast.success('Müsaitlik linki yenilendi.');
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Link yenilenemedi.');
    }
  };

  const toggleLock = async (inst: InstructorDTO) => {
    try {
      await apiFetch(`/api/academic/instructors/${inst.id}/lock`, {
        method: 'PATCH',
        body: JSON.stringify({ locked: !inst.availability_locked }),
      });
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Kilit durumu güncellenemedi.');
    }
  };

  const saveInstructor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal) return;
    setError(null);
    try {
      const payload = {
        title: modal.title || 'Öğr. Gör.',
        full_name: modal.full_name || '',
        department_id: modal.department_id ? Number(modal.department_id) : null,
        email: modal.email || null,
        phone: modal.phone || null,
        can_invigilate: modal.can_invigilate ?? true,
        exempt_reason: modal.can_invigilate === false ? modal.exempt_reason || null : null,
        max_daily_tasks:
          modal.max_daily_tasks != null && Number.isFinite(Number(modal.max_daily_tasks))
            ? Number(modal.max_daily_tasks)
            : 2,
        notes: modal.notes || null,
      };
      if (modal.id) {
        await apiFetch(`/api/academic/instructors/${modal.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        const res = await apiFetch<{ instructor: InstructorDTO }>('/api/academic/instructors', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setSelectedId(res.instructor.id);
      }
      setModal(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kayıt başarısız.');
    }
  };

  const deleteInstructor = async (inst: InstructorDTO) => {
    const ok = await confirmDialog({
      title: 'Öğretim Elemanını Sil',
      message: `"${inst.title} ${inst.full_name}" çöp kutusuna taşınsın mı?`,
      confirmLabel: 'Çöp Kutusuna Taşı',
      danger: true,
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/academic/instructors/${inst.id}`, { method: 'DELETE' });
      if (selectedId === inst.id) setSelectedId(null);
      toast.success('Öğretim elemanı çöp kutusuna taşındı.');
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Silme işlemi başarısız.');
    }
  };

  const filtered = instructors.filter((i) =>
    `${i.title} ${i.full_name} ${i.email || ''}`.toLocaleLowerCase('tr-TR').includes(search.toLocaleLowerCase('tr-TR'))
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight">Öğretim Elemanları</h1>
          <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
            Akademik kadro, gözetmenlik muafiyeti, günlük görev sınırı ve tıklamalı müsaitlik ızgarası.
          </p>
        </div>
        {canEdit && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="h-9 px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[12px] font-medium inline-flex items-center gap-1.5 hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Excel'den Aktar
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setModal({ title: 'Öğr. Gör.', full_name: '', can_invigilate: true, max_daily_tasks: 2 });
              }}
              className="btn-lime h-9 px-3.5 inline-flex items-center gap-1.5 text-[13px] cursor-pointer"
            >
              <Plus className="w-4 h-4 text-black" />
              Yeni Öğretim Elemanı
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left List */}
        <div className="lg:col-span-5 surface-card overflow-hidden flex flex-col">
          <div className="p-3 border-b border-[var(--border-hairline)]">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="İsim veya e-posta ile ara..."
              className="input-field w-full h-9 px-3 text-[13px]"
            />
          </div>
          <div className="divide-y divide-[var(--border-hairline)] max-h-[560px] overflow-y-auto">
            {filtered.map((inst) => (
              <div
                key={inst.id}
                onClick={() => setSelectedId(inst.id)}
                className={`p-3.5 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  selectedId === inst.id ? 'bg-[var(--bg-subtle)]' : 'hover:bg-[var(--bg-subtle)]/50'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[13px] truncate">
                      {inst.title} {inst.full_name}
                    </span>
                    {!inst.can_invigilate && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)]">
                        <ShieldOff className="w-2.5 h-2.5" />
                        Muaf
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                    {deptName(inst.department_id)} • Max {inst.max_daily_tasks} görev/gün
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setModal(inst);
                    }}
                    className="p-1.5 rounded hover:bg-[var(--bg-surface)] text-[var(--text-secondary)] cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteInstructor(inst)}
                    className="p-1.5 rounded hover:bg-[var(--semantic-danger-bg)] hover:text-[var(--semantic-danger)] text-[var(--text-secondary)] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
            {filtered.length === 0 && (
              <div className="p-8 text-center text-[12px] text-[var(--text-secondary)]">Kayıt bulunamadı.</div>
            )}
          </div>
        </div>

        {/* Right Detail & Clickable Availability Grid */}
        <div className="lg:col-span-7 surface-card p-5 space-y-5">
          {!selectedInstructor ? (
            <div className="py-16 text-center text-[13px] text-[var(--text-secondary)]">
              Müsaitlik ızgarasını düzenlemek için soldan bir öğretim elemanı seçin.
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
                <div>
                  <h2 className="text-[17px] font-bold">
                    {selectedInstructor.title} {selectedInstructor.full_name}
                  </h2>
                  <div className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                    {deptName(selectedInstructor.department_id)}
                    {selectedInstructor.email ? ` • ${selectedInstructor.email}` : ''}
                    {selectedInstructor.phone ? ` • ${selectedInstructor.phone}` : ''}
                  </div>
                  {!selectedInstructor.can_invigilate && selectedInstructor.exempt_reason && (
                    <div className="mt-1.5 text-[12px] text-[var(--semantic-warning)] font-medium">
                      Gözetmenlik Muafiyeti: {selectedInstructor.exempt_reason}
                    </div>
                  )}
                </div>

                {/* Personal Availability Link Controls */}
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => copyAvailabilityLink(selectedInstructor)}
                    className="h-8 px-2.5 rounded-lg border border-[var(--border-hairline)] text-[11px] font-medium inline-flex items-center gap-1.5 hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    {copiedId === selectedInstructor.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[var(--semantic-success)]" />
                        Kopyalandı
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Müsaitlik Linki
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const link = `${window.location.origin}/musaitlik/${selectedInstructor.availability_token}`;
                      const msg = `Sayın ${selectedInstructor.title} ${selectedInstructor.full_name},\nBiga MYO sınav müsaitlik tercihlerinizi aşağıdaki bağlantıdan şifresiz olarak işaretleyebilirsiniz:\n${link}`;
                      await navigator.clipboard.writeText(msg);
                      setCopiedId(selectedInstructor.id);
                      setTimeout(() => setCopiedId(null), 2000);
                    }}
                    className="h-8 px-2.5 rounded-lg border border-[var(--border-hairline)] text-[11px] font-medium hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    WhatsApp Metni
                  </button>
                  <a
                    href={`/api/academic/instructors/${selectedInstructor.id}/ics`}
                    className="h-8 px-2.5 rounded-lg border border-[var(--border-hairline)] text-[11px] font-medium inline-flex items-center hover:bg-[var(--bg-subtle)]"
                  >
                    .ics İndir
                  </a>
                  <button
                    type="button"
                    onClick={() => toggleLock(selectedInstructor)}
                    title={selectedInstructor.availability_locked ? 'Link Kilidini Aç' : 'Linki Kilitle'}
                    className="h-8 px-2.5 rounded-lg border border-[var(--border-hairline)] text-[11px] font-medium inline-flex items-center gap-1 hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    {selectedInstructor.availability_locked ? (
                      <>
                        <Lock className="w-3.5 h-3.5 text-[var(--semantic-warning)]" />
                        Kilitli
                      </>
                    ) : (
                      <>
                        <Unlock className="w-3.5 h-3.5" />
                        Açık
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => regenerateToken(selectedInstructor)}
                    title="Token Yenile"
                    className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Interactive Green / Red Availability Grid */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-[14px] font-bold">Haftalık Müsaitlik Izgarası</h3>
                    <p className="text-[12px] text-[var(--text-secondary)]">
                      Hücrelere tıklayarak uygun (Yeşil) / uygun değil (Kırmızı) durumunu anında değiştirin.
                    </p>
                  </div>
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    {savingGrid ? 'Kaydediliyor...' : 'Otomatik kaydedilir'}
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[12px]">
                    <thead>
                      <tr>
                        <th className="p-2 text-left text-[var(--text-secondary)] font-medium">Seans</th>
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
                          <td className="p-2 font-mono font-semibold tabular-nums text-[var(--text-secondary)]">
                            {session}
                          </td>
                          {WEEKDAYS.map((day) => {
                            const isUnavailable = unavailKeys.has(`${day.num}|${session}`);
                            return (
                              <td key={day.num} className="p-1">
                                <button
                                  type="button"
                                  onClick={() => toggleSlot(day.num, session)}
                                  className={`w-full h-10 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                                    isUnavailable
                                      ? 'bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)] border-[var(--semantic-danger)]/40'
                                      : 'bg-[var(--semantic-success-bg)] text-[var(--semantic-success)] border-[var(--semantic-success)]/30'
                                  }`}
                                >
                                  {isUnavailable ? 'Uygun Değil' : 'Müsait'}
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
            </>
          )}
        </div>
      </div>

      {/* Create/Edit Modal */}
      {modal && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" onClick={() => setModal(null)}>
          <form
            onSubmit={saveInstructor}
            onClick={(e) => e.stopPropagation()}
            className="surface-card w-full max-w-lg p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-bold">
                {modal.id ? 'Öğretim Elemanını Düzenle' : 'Yeni Öğretim Elemanı'}
              </h2>
              <button type="button" onClick={() => setModal(null)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {error && <div className="p-2.5 rounded-lg text-[12px] bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]">{error}</div>}
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Unvan *</label>
                <input
                  required
                  value={modal.title || ''}
                  onChange={(e) => setModal({ ...modal, title: e.target.value })}
                  className="input-field w-full h-9 px-3 text-[13px]"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Ad Soyad *</label>
                <input
                  required
                  value={modal.full_name || ''}
                  onChange={(e) => setModal({ ...modal, full_name: e.target.value })}
                  className="input-field w-full h-9 px-3 text-[13px]"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Bölüm</label>
                <select
                  value={modal.department_id ?? ''}
                  onChange={(e) => setModal({ ...modal, department_id: e.target.value ? Number(e.target.value) : null })}
                  className="input-field w-full h-9 px-3 text-[13px]"
                >
                  <option value="">Seçiniz...</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Günlük Max Görev</label>
                <input
                  type="number"
                  min={0}
                  max={8}
                  value={modal.max_daily_tasks ?? 2}
                  onChange={(e) => setModal({ ...modal, max_daily_tasks: Number(e.target.value) })}
                  className="input-field w-full h-9 px-3 text-[13px] tabular-nums"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">E-posta</label>
                <input
                  type="email"
                  value={modal.email || ''}
                  onChange={(e) => setModal({ ...modal, email: e.target.value })}
                  className="input-field w-full h-9 px-3 text-[13px]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Telefon</label>
                <input
                  value={modal.phone || ''}
                  onChange={(e) => setModal({ ...modal, phone: e.target.value })}
                  className="input-field w-full h-9 px-3 text-[13px]"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-[13px] cursor-pointer">
              <input
                type="checkbox"
                checked={modal.can_invigilate ?? true}
                onChange={(e) => setModal({ ...modal, can_invigilate: e.target.checked })}
              />
              Gözetmenlik görevine atanabilir
            </label>
            {modal.can_invigilate === false && (
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Muafiyet Nedeni</label>
                <input
                  value={modal.exempt_reason || ''}
                  onChange={(e) => setModal({ ...modal, exempt_reason: e.target.value })}
                  placeholder="İdari görev, sağlık raporu vb."
                  className="input-field w-full h-9 px-3 text-[13px]"
                />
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

      {importOpen && (
        <ExcelImportModal
          entity="instructors"
          onClose={() => setImportOpen(false)}
          onImported={loadData}
        />
      )}
    </div>
  );
}
