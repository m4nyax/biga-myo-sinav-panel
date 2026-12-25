import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeftRight, ShieldOff, Sparkles } from 'lucide-react';
import {
  intervalsOverlap,
  isInstructorUnavailableAt,
  timeToMinutes,
  type CourseDTO,
  type InstructorDTO,
  type InstructorLoadSummary,
  type InstructorUnavailabilityDTO,
  type RoomDTO,
  type ScheduledExamInput,
} from '@sinav-panel/shared';
import { apiFetch } from '../lib/api';
import { useSettingsStore } from '../store/settingsStore';

interface LoadPayload {
  draft: { id: number; name: string; version_label: string };
  instructors: InstructorDTO[];
  courses: CourseDTO[];
  rooms: RoomDTO[];
  unavailability: InstructorUnavailabilityDTO[];
  exams: ScheduledExamInput[];
  loads: InstructorLoadSummary[];
}

export function InvigilatorsPage() {
  const activeTermId = useSettingsStore((s) => s.activeTermId);
  const fetchLiveStatus = useSettingsStore((s) => s.fetchLiveStatus);
  const [data, setData] = useState<LoadPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [swapSlot, setSwapSlot] = useState<{
    exam: ScheduledExamInput;
    roomId: number | null;
    oldInstructorId: number;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const q = activeTermId ? `?termId=${activeTermId}` : '';
      const res = await apiFetch<LoadPayload>(`/api/scheduler/invigilators/load${q}`);
      setData(res);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [activeTermId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAutoAssign = async () => {
    if (!data) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ assignedCount: number; unfilledSlots: unknown[] }>(
        `/api/scheduler/drafts/${data.draft.id}/auto-invigilators`,
        { method: 'POST' }
      );
      await loadData();
      fetchLiveStatus();
      setToast(`Adil gözetmen dağıtımı tamamlandı: ${res.assignedCount} görev atandı.`);
      setTimeout(() => setToast(null), 3500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gözetmen dağıtımı başarısız oldu.');
    } finally {
      setBusy(false);
    }
  };

  const handleReplace = async (newInstructorId: number) => {
    if (!swapSlot) return;
    setError(null);
    try {
      await apiFetch('/api/scheduler/invigilators/swap', {
        method: 'POST',
        body: JSON.stringify({
          exam_id: swapSlot.exam.id,
          room_id: swapSlot.roomId,
          old_instructor_id: swapSlot.oldInstructorId,
          new_instructor_id: newInstructorId,
        }),
      });
      setSwapSlot(null);
      await loadData();
      fetchLiveStatus();
      setToast('Gözetmen başarıyla değiştirildi.');
      setTimeout(() => setToast(null), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gözetmen değiştirilemedi.');
    }
  };

  if (loading) {
    return <div className="surface-card p-10 text-center text-[13px] text-[var(--text-secondary)]">Gözetmen yükleri hesaplanıyor...</div>;
  }

  if (!data) {
    return (
      <div className="surface-card p-10 text-center text-[13px] text-[var(--text-secondary)]">
        Henüz aktif bir sınav taslağı bulunamadı.
      </div>
    );
  }

  const courseMap = new Map(data.courses.map((c) => [c.id, c]));
  const roomMap = new Map(data.rooms.map((r) => [r.id, r]));
  const loadMap = new Map(data.loads.map((l) => [l.instructor_id, l]));
  const maxLoad = Math.max(1, ...data.loads.map((l) => l.total));

  // Find eligible free backup instructors for selected swapSlot (checks invigilations, owned courses, unavailability, daily limit)
  const backupCandidates = swapSlot
    ? data.instructors
        .filter((inst) => {
          if (!inst.can_invigilate || inst.id === swapSlot.oldInstructorId) return false;
          if (
            isInstructorUnavailableAt(
              inst.id,
              swapSlot.exam.exam_date,
              swapSlot.exam.start_time,
              data.unavailability,
              swapSlot.exam.duration_min
            )
          ) {
            return false;
          }
          const dailyCount = loadMap.get(inst.id)?.dailyCounts[swapSlot.exam.exam_date] ?? 0;
          if (dailyCount >= inst.max_daily_tasks) return false;

          const startA = timeToMinutes(swapSlot.exam.start_time);
          const busyAtTime = data.exams.some((ex) => {
            if (ex.exam_date !== swapSlot.exam.exam_date) return false;
            if (!intervalsOverlap(startA, swapSlot.exam.duration_min, timeToMinutes(ex.start_time), ex.duration_min)) {
              return false;
            }
            const isInvig = ex.invigilators.some((iv) => iv.instructor_id === inst.id);
            const c = courseMap.get(ex.course_id);
            const isOwner = ex.id !== swapSlot.exam.id && Boolean(c && c.instructor_ids.includes(inst.id));
            return isInvig || isOwner;
          });
          return !busyAtTime;
        })
        .sort((a, b) => (loadMap.get(a.id)?.total ?? 0) - (loadMap.get(b.id)?.total ?? 0))
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight">Gözetmen & Yük Dağılımı</h1>
          <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
            Taslak: <strong>{data.draft.name}</strong> ({data.draft.version_label}) — Sabah/öğleden sonra, hafta başı/sonu yük dengesi ve hızlı yedek bulucu.
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={handleAutoAssign}
          className="btn-lime h-9 px-4 inline-flex items-center gap-1.5 text-[13px] cursor-pointer"
        >
          <Sparkles className="w-4 h-4 text-black" />
          {busy ? 'Dağıtılıyor...' : 'Otomatik Gözetmen Dağıt'}
        </button>
      </div>

      {toast && (
        <div className="p-3 rounded-lg text-[13px] bg-[var(--semantic-success-bg)] text-[var(--semantic-success)]">
          {toast}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg text-[13px] bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]">
          {error}
        </div>
      )}

      {/* Horizontal Load Bars */}
      <div className="surface-card p-5 space-y-4">
        <h2 className="text-[15px] font-bold">Öğretim Elemanı Görev Yükü</h2>
        <div className="space-y-3">
          {data.instructors.map((inst) => {
            const load = loadMap.get(inst.id);
            const total = load?.total ?? 0;
            const pct = Math.round((total / maxLoad) * 100);

            return (
              <div key={inst.id} className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">
                      {inst.title} {inst.full_name}
                    </span>
                    {!inst.can_invigilate && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)]">
                        <ShieldOff className="w-3 h-3" />
                        Muaf{inst.exempt_reason ? `: ${inst.exempt_reason}` : ''}
                      </span>
                    )}
                    {load?.exceededDailyLimit && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]">
                        <AlertTriangle className="w-3 h-3" />
                        Günlük Sınır Aşıldı (Max {inst.max_daily_tasks})
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] tabular-nums flex items-center gap-3">
                    <span>Sabah: {load?.morning ?? 0}</span>
                    <span>Öğleden Sonra: {load?.afternoon ?? 0}</span>
                    <span>Hafta Başı: {load?.weekStart ?? 0}</span>
                    <span>Hafta Sonu: {load?.weekEnd ?? 0}</span>
                    <strong className="text-[var(--text-primary)] text-[13px]">{total} görev</strong>
                  </div>
                </div>
                <div className="h-2.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: load?.exceededDailyLimit ? 'var(--semantic-danger)' : '#CCFF00',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Quick Swap & Backup Finder */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 surface-card p-5 space-y-3">
          <h2 className="text-[15px] font-bold">Görev Listesi (Takas / Yedek Seç)</h2>
          <div className="divide-y divide-[var(--border-hairline)] max-h-96 overflow-y-auto text-[12px]">
            {data.exams.flatMap((ex) =>
              ex.invigilators.map((inv, idx) => {
                const c = courseMap.get(ex.course_id);
                const rm = inv.room_id ? roomMap.get(inv.room_id) : null;
                const inst = data.instructors.find((i) => i.id === inv.instructor_id);
                const isSelected =
                  swapSlot?.exam.id === ex.id &&
                  swapSlot?.roomId === inv.room_id &&
                  swapSlot?.oldInstructorId === inv.instructor_id;

                return (
                  <div
                    key={`${ex.id}-${idx}`}
                    className={`py-2.5 flex items-center justify-between gap-2 ${
                      isSelected ? 'bg-[var(--bg-subtle)] px-2 -mx-2 rounded-lg' : ''
                    }`}
                  >
                    <div>
                      <div className="font-semibold">
                        {c?.code} {c?.name} {rm ? `• ${rm.code}` : ''}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                        {ex.exam_date} {ex.start_time} • Gözetmen: <strong>{inst ? `${inst.title} ${inst.full_name}` : '—'}</strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSwapSlot({ exam: ex, roomId: inv.room_id, oldInstructorId: inv.instructor_id })
                      }
                      className="h-7 px-2.5 rounded-md border border-[var(--border-hairline)] text-[11px] font-medium inline-flex items-center gap-1 hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
                    >
                      <ArrowLeftRight className="w-3 h-3" />
                      Yedek Bul
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="lg:col-span-5 surface-card p-5 space-y-3">
          <h2 className="text-[15px] font-bold">Uygun Yedek Gözetmenler</h2>
          {!swapSlot ? (
            <p className="text-[12px] text-[var(--text-secondary)]">
              Soldaki listeden bir görev için "Yedek Bul" seçeneğine tıklayın; o saatte çakışması ve
              uygunsuzluğu olmayan en az yüklü hocalar otomatik listelenir.
            </p>
          ) : backupCandidates.length === 0 ? (
            <p className="text-[12px] text-[var(--semantic-danger)]">
              Bu saat dilimi için uygun boş gözetmen bulunamadı.
            </p>
          ) : (
            <div className="space-y-2">
              {backupCandidates.map((cand) => (
                <div
                  key={cand.id}
                  className="p-3 rounded-lg border border-[var(--border-hairline)] flex items-center justify-between gap-2 text-[12px]"
                >
                  <div>
                    <div className="font-semibold">
                      {cand.title} {cand.full_name}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                      Mevcut yük: {loadMap.get(cand.id)?.total ?? 0} görev
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleReplace(cand.id)}
                    className="btn-lime h-7 px-3 text-[11px] cursor-pointer"
                  >
                    Ata
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
