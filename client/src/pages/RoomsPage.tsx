import { useCallback, useEffect, useState } from 'react';
import { Edit3, FileSpreadsheet, Plus, Trash2, X } from 'lucide-react';
import {
  ROOM_TYPE_LABELS,
  type RoomDTO,
  type RoomStatus,
  type RoomType,
} from '@sinav-panel/shared';
import { apiFetch } from '../lib/api';
import { ExcelImportModal } from '../components/ExcelImportModal';
import { useAuthStore } from '../store/authStore';
import { confirmDialog, toast } from '../store/uiStore';

const FEATURE_OPTIONS = ['Projeksiyon', 'Klima', 'Bilgisayar', 'Çizim Masası', 'Atölye', 'Ses Sistemi', 'Güç Kaynağı'];
const STATUS_LABELS: Record<RoomStatus, { label: string; cls: string }> = {
  active: { label: 'Aktif', cls: 'bg-[var(--semantic-success-bg)] text-[var(--semantic-success)]' },
  maintenance: { label: 'Tadilat', cls: 'bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)]' },
  closed: { label: 'Kapalı', cls: 'bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]' },
};

export function RoomsPage() {
  const user = useAuthStore((s) => s.user);
  const canEdit = user?.role === 'admin' || user?.role === 'department_head';
  const [rooms, setRooms] = useState<RoomDTO[]>([]);
  const [modal, setModal] = useState<Partial<RoomDTO> | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [filterStatus, setFilterStatus] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const res = await apiFetch<{ rooms: RoomDTO[] }>('/api/academic/rooms');
    setRooms(res.rooms);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const saveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal) return;
    setError(null);
    try {
      const payload = {
        building: modal.building || 'Ana Bina',
        code: modal.code || '',
        name: modal.name || '',
        room_type: (modal.room_type || 'classroom') as RoomType,
        normal_capacity: Number(modal.normal_capacity) || 40,
        exam_capacity: Number(modal.exam_capacity) || 24,
        features: modal.features || [],
        status: (modal.status || 'active') as RoomStatus,
        rows_count: Number(modal.rows_count) || 6,
        cols_count: Number(modal.cols_count) || 4,
        notes: modal.notes || null,
      };
      if (modal.id) {
        await apiFetch(`/api/academic/rooms/${modal.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      } else {
        await apiFetch('/api/academic/rooms', { method: 'POST', body: JSON.stringify(payload) });
      }
      setModal(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Derslik kaydedilemedi.');
    }
  };

  const deleteRoom = async (r: RoomDTO) => {
    const ok = await confirmDialog({
      title: 'Dersliği Sil',
      message: `"${r.code} — ${r.name}" çöp kutusuna taşınsın mı?`,
      confirmLabel: 'Çöp Kutusuna Taşı',
      danger: true,
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/academic/rooms/${r.id}`, { method: 'DELETE' });
      toast.success(`"${r.code}" çöp kutusuna taşındı.`);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Derslik silinemedi.');
    }
  };

  const toggleFeature = (feat: string) => {
    if (!modal) return;
    const list = modal.features || [];
    const next = list.includes(feat) ? list.filter((x) => x !== feat) : [...list, feat];
    setModal({ ...modal, features: next });
  };

  const filtered = rooms.filter((r) => (!filterStatus ? true : r.status === filterStatus));
  const totalExamCap = rooms.filter((r) => r.status === 'active').reduce((acc, r) => acc + r.exam_capacity, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight">Derslikler & Sınav Salonları</h1>
          <p className="text-[13px] text-[var(--text-secondary)] mt-0.5 tabular-nums">
            Planlamada seyreltilmiş sınav kapasitesi esas alınır • Aktif toplam sınav kapasitesi:{' '}
            <strong className="text-[var(--text-primary)]">{totalExamCap}</strong>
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
                setModal({
                  building: 'Ana Bina',
                  code: '',
                  name: '',
                  room_type: 'classroom',
                  normal_capacity: 44,
                  exam_capacity: 24,
                  features: [],
                  status: 'active',
                  rows_count: 6,
                  cols_count: 4,
                });
              }}
              className="btn-lime h-9 px-3.5 inline-flex items-center gap-1.5 text-[13px] cursor-pointer"
            >
              <Plus className="w-4 h-4 text-black" />
              Yeni Derslik
            </button>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        {['', 'active', 'maintenance', 'closed'].map((st) => (
          <button
            key={st || 'all'}
            type="button"
            onClick={() => setFilterStatus(st)}
            className={`px-3 py-1.5 rounded-lg text-[12px] font-medium border cursor-pointer ${
              filterStatus === st
                ? 'bg-[var(--bg-subtle)] border-[var(--text-primary)] font-semibold'
                : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
            }`}
          >
            {st === '' ? `Tümü (${rooms.length})` : STATUS_LABELS[st as RoomStatus].label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((r) => (
          <div key={r.id} className="surface-card p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-[14px]">{r.code}</span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${STATUS_LABELS[r.status].cls}`}>
                      {STATUS_LABELS[r.status].label}
                    </span>
                  </div>
                  <div className="text-[13px] font-medium mt-0.5">{r.name}</div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {r.building} • {ROOM_TYPE_LABELS[r.room_type]}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setModal(r);
                    }}
                    className="p-1.5 rounded hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteRoom(r)}
                    className="p-1.5 rounded hover:bg-[var(--semantic-danger-bg)] hover:text-[var(--semantic-danger)] text-[var(--text-secondary)] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--border-hairline)] text-center tabular-nums">
                <div className="p-2 rounded-lg bg-[var(--bg-subtle)]">
                  <div className="text-[16px] font-bold">{r.exam_capacity}</div>
                  <div className="text-[10px] text-[var(--text-secondary)]">Sınav Kap.</div>
                </div>
                <div className="p-2 rounded-lg bg-[var(--bg-subtle)]/50">
                  <div className="text-[14px] font-semibold text-[var(--text-secondary)]">{r.normal_capacity}</div>
                  <div className="text-[10px] text-[var(--text-secondary)]">Normal</div>
                </div>
                <div className="p-2 rounded-lg bg-[var(--bg-subtle)]/50">
                  <div className="text-[14px] font-semibold text-[var(--text-secondary)]">
                    {r.rows_count}×{r.cols_count}
                  </div>
                  <div className="text-[10px] text-[var(--text-secondary)]">Kroki</div>
                </div>
              </div>

              {r.features.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {r.features.map((f) => (
                    <span
                      key={f}
                      className="px-2 py-0.5 rounded text-[10px] bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                    >
                      {f}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Room Modal */}
      {modal && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" onClick={() => setModal(null)}>
          <form
            onSubmit={saveRoom}
            onClick={(e) => e.stopPropagation()}
            className="surface-card w-full max-w-lg p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-bold">{modal.id ? 'Dersliği Düzenle' : 'Yeni Derslik'}</h2>
              <button type="button" onClick={() => setModal(null)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {error && <div className="p-2.5 rounded-lg text-[12px] bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]">{error}</div>}
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Kod *</label>
                <input
                  required
                  value={modal.code || ''}
                  onChange={(e) => setModal({ ...modal, code: e.target.value })}
                  placeholder="D-101"
                  className="input-field w-full h-9 px-3 text-[13px] font-mono"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Salon Adı *</label>
                <input
                  required
                  value={modal.name || ''}
                  onChange={(e) => setModal({ ...modal, name: e.target.value })}
                  placeholder="Derslik 101"
                  className="input-field w-full h-9 px-3 text-[13px]"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Bina</label>
                <input
                  value={modal.building || ''}
                  onChange={(e) => setModal({ ...modal, building: e.target.value })}
                  className="input-field w-full h-9 px-3 text-[13px]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Tip</label>
                <select
                  value={modal.room_type ?? 'classroom'}
                  onChange={(e) => setModal({ ...modal, room_type: e.target.value as RoomType })}
                  className="input-field w-full h-9 px-3 text-[13px]"
                >
                  {(Object.keys(ROOM_TYPE_LABELS) as RoomType[]).map((k) => (
                    <option key={k} value={k}>
                      {ROOM_TYPE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Durum</label>
                <select
                  value={modal.status ?? 'active'}
                  onChange={(e) => setModal({ ...modal, status: e.target.value as RoomStatus })}
                  className="input-field w-full h-9 px-3 text-[13px]"
                >
                  <option value="active">Aktif</option>
                  <option value="maintenance">Tadilat</option>
                  <option value="closed">Kapalı</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">Sınav Kap. *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={modal.exam_capacity ?? 24}
                  onChange={(e) => setModal({ ...modal, exam_capacity: Number(e.target.value) })}
                  className="input-field w-full h-9 px-2.5 text-[13px] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">Normal Kap.</label>
                <input
                  type="number"
                  min={1}
                  value={modal.normal_capacity ?? 40}
                  onChange={(e) => setModal({ ...modal, normal_capacity: Number(e.target.value) })}
                  className="input-field w-full h-9 px-2.5 text-[13px] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">Satır (Kroki)</label>
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={modal.rows_count ?? 6}
                  onChange={(e) => setModal({ ...modal, rows_count: Number(e.target.value) })}
                  className="input-field w-full h-9 px-2.5 text-[13px] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">Sütun (Kroki)</label>
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={modal.cols_count ?? 4}
                  onChange={(e) => setModal({ ...modal, cols_count: Number(e.target.value) })}
                  className="input-field w-full h-9 px-2.5 text-[13px] tabular-nums"
                />
              </div>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Donanım Özellikleri</label>
              <div className="flex flex-wrap gap-1.5">
                {FEATURE_OPTIONS.map((f) => {
                  const active = (modal.features || []).includes(f);
                  return (
                    <button
                      key={f}
                      type="button"
                      onClick={() => toggleFeature(f)}
                      className={`px-2.5 py-1 rounded text-[11px] border cursor-pointer ${
                        active
                          ? 'bg-[#CCFF00] text-black border-black/20 font-semibold'
                          : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {f}
                    </button>
                  );
                })}
              </div>
            </div>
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
        <ExcelImportModal entity="rooms" onClose={() => setImportOpen(false)} onImported={loadData} />
      )}
    </div>
  );
}
