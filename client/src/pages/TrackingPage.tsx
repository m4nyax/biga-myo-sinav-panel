import { useCallback, useEffect, useState } from 'react';
import { Download, FileText, Trash2, Upload } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { useSettingsStore } from '../store/settingsStore';
import { confirmDialog, toast } from '../store/uiStore';

interface TrackingItem {
  course_id: number;
  course_code: string;
  course_name: string;
  program_id: number;
  questions_ready: boolean;
  envelope_delivered: boolean;
  exam_held: boolean;
  graded: boolean;
  obs_entered: boolean;
  updated_at: string | null;
}

interface ArchivedFile {
  id: number;
  category: string;
  title: string;
  file_name: string;
  file_size: number;
  created_at: string;
}

const TRACK_COLS: Array<{ key: keyof Pick<TrackingItem, 'questions_ready' | 'envelope_delivered' | 'exam_held' | 'graded' | 'obs_entered'>; label: string }> = [
  { key: 'questions_ready', label: 'Soru Hazır' },
  { key: 'envelope_delivered', label: 'Zarf Teslim' },
  { key: 'exam_held', label: 'Sınav Yapıldı' },
  { key: 'graded', label: 'Okundu' },
  { key: 'obs_entered', label: 'OBS Girildi' },
];

export function TrackingPage() {
  const user = useAuthStore((s) => s.user);
  const canEdit = user?.role === 'admin' || user?.role === 'department_head';
  const activeTermId = useSettingsStore((s) => s.activeTermId);
  const termsLoaded = useSettingsStore((s) => s.termsLoaded);
  const [items, setItems] = useState<TrackingItem[]>([]);
  const [files, setFiles] = useState<ArchivedFile[]>([]);
  const [uploading, setUploading] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [aRes, tRes] = await Promise.all([
        apiFetch<{ files: ArchivedFile[] }>('/api/documents/archives'),
        activeTermId
          ? apiFetch<{ items: TrackingItem[] }>(`/api/documents/tracking/${activeTermId}`)
          : Promise.resolve({ items: [] }),
      ]);
      setFiles(aRes.files);
      setItems(tRes.items);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Takip verileri yüklenemedi.');
    }
  }, [activeTermId]);

  useEffect(() => {
    if (!termsLoaded) return;
    loadData();
  }, [loadData, termsLoaded]);

  const toggleFlag = async (
    item: TrackingItem,
    key: 'questions_ready' | 'envelope_delivered' | 'exam_held' | 'graded' | 'obs_entered'
  ) => {
    if (!activeTermId || !canEdit) return;
    const prev = item;
    const updated: TrackingItem = { ...item, [key]: !item[key] };
    setItems((list) => list.map((x) => (x.course_id === item.course_id ? updated : x)));
    try {
      await apiFetch(`/api/documents/tracking/${item.course_id}`, {
        method: 'PUT',
        body: JSON.stringify({
          term_id: activeTermId,
          questions_ready: updated.questions_ready,
          envelope_delivered: updated.envelope_delivered,
          exam_held: updated.exam_held,
          graded: updated.graded,
          obs_entered: updated.obs_entered,
        }),
      });
    } catch (err) {
      setItems((list) => list.map((x) => (x.course_id === item.course_id ? prev : x)));
      toast.error(err instanceof Error ? err.message : 'Durum güncellenemedi.');
    }
  };

  const handleUpload = async (file: File | undefined) => {
    if (!file || !canEdit) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('title', file.name);
      fd.append('category', 'sinav-evraki');
      if (activeTermId) fd.append('term_id', String(activeTermId));
      fd.append('file', file);
      await apiFetch('/api/documents/archives', { method: 'POST', body: fd });
      await loadData();
      toast.success('Belge arşive yüklendi.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Belge yüklenemedi.');
    } finally {
      setUploading(false);
    }
  };

  const deleteArchive = async (id: number) => {
    if (!canEdit) return;
    const ok = await confirmDialog({
      title: 'Arşiv belgesi silinsin mi?',
      message: 'Bu belge arşivden kalıcı olarak kaldırılacak.',
      confirmLabel: 'Evet, Sil',
      danger: true,
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/documents/archives/${id}`, { method: 'DELETE' });
      await loadData();
      toast.success('Arşiv belgesi silindi.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Belge silinemedi.');
    }
  };

  const totalChecks = items.length * TRACK_COLS.length;
  const doneChecks = items.reduce(
    (sum, it) => sum + TRACK_COLS.filter((c) => it[c.key]).length,
    0
  );
  const progressPct = totalChecks > 0 ? Math.round((doneChecks / totalChecks) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight">Evrak & Not Takibi + PDF Arşivi</h1>
          <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
            Sınav soru kağıdı, zarf teslimi, okuma ve OBS not girişi ilerleme takibi.
          </p>
        </div>
        <span className="px-3 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[13px] font-bold tabular-nums">
          Tamamlanma: %{progressPct} ({doneChecks}/{totalChecks})
        </span>
      </div>

      {/* Checklist Table */}
      <div className="surface-card overflow-x-auto">
        <table className="w-full text-left border-collapse text-[13px]">
          <thead className="bg-[var(--bg-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
            <tr>
              <th className="px-4 py-2.5 border-b border-[var(--border-hairline)]">Ders</th>
              {TRACK_COLS.map((c) => (
                <th key={c.key} className="px-3 py-2.5 border-b border-[var(--border-hairline)] text-center">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hairline)]">
            {items.map((item) => (
              <tr key={item.course_id} className="hover:bg-[var(--bg-subtle)]/40">
                <td className="px-4 py-2.5 font-medium">
                  <span className="font-mono font-bold mr-1.5 text-[12px]">{item.course_code}</span>
                  {item.course_name}
                </td>
                {TRACK_COLS.map((col) => (
                  <td key={col.key} className="px-3 py-2.5 text-center">
                    <input
                      type="checkbox"
                      checked={item[col.key]}
                      disabled={!canEdit}
                      onChange={() => toggleFlag(item, col.key)}
                      className={`w-4 h-4 accent-[#059669] ${canEdit ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'}`}
                    />
                  </td>
                ))}
              </tr>
            ))}
            {items.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-[12px] text-[var(--text-secondary)]">
                  Takip edilecek ders bulunamadı.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* PDF / Document Archive */}
      <div className="surface-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-bold">PDF & Evrak Arşivi</h2>
            <p className="text-[12px] text-[var(--text-secondary)]">
              İmzalı sınav programları, tutanaklar ve resmi yazıları dönem bazlı arşivleyin.
            </p>
          </div>
          {canEdit && (
            <label className="btn-lime h-9 px-4 inline-flex items-center gap-1.5 text-[13px] cursor-pointer">
              <Upload className="w-4 h-4 text-black" />
              {uploading ? 'Yükleniyor...' : 'PDF / Belge Yükle'}
              <input
                type="file"
                accept=".pdf,.xlsx,.docx,.png,.jpg"
                className="hidden"
                onChange={(e) => {
                  handleUpload(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
          )}
        </div>

        <div className="divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)]">
          {files.length === 0 ? (
            <div className="py-6 text-center text-[12px] text-[var(--text-secondary)]">
              Henüz arşivlenmiş belge yok.
            </div>
          ) : (
            files.map((f) => (
              <div key={f.id} className="py-2.5 flex items-center justify-between gap-3 text-[13px]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileText className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{f.title}</div>
                    <div className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                      {f.file_name} • {Math.max(1, Math.round(f.file_size / 1024))} KB • {f.created_at}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <a
                    href={`/api/documents/archives/${f.id}/download`}
                    className="h-8 px-2.5 rounded-lg border border-[var(--border-hairline)] text-[12px] inline-flex items-center gap-1 hover:bg-[var(--bg-subtle)]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    İndir
                  </a>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => deleteArchive(f.id)}
                      className="p-1.5 rounded hover:bg-[var(--semantic-danger-bg)] hover:text-[var(--semantic-danger)] text-[var(--text-secondary)] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
