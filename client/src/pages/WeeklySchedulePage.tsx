import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { CourseDTO, InstructorDTO, ProgramDTO, RoomDTO } from '@sinav-panel/shared';
import { apiFetch } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { useSettingsStore } from '../store/settingsStore';
import { toast } from '../store/uiStore';

interface WeeklyItem {
  id: number;
  term_id: number;
  program_id: number;
  course_id: number;
  instructor_id: number | null;
  room_id: number | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
}

const ALL_DAYS = [
  { num: 1, label: 'Pazartesi' },
  { num: 2, label: 'Salı' },
  { num: 3, label: 'Çarşamba' },
  { num: 4, label: 'Perşembe' },
  { num: 5, label: 'Cuma' },
  { num: 6, label: 'Cumartesi' },
  { num: 7, label: 'Pazar' },
];

export function WeeklySchedulePage() {
  const user = useAuthStore((s) => s.user);
  const canEdit = user?.role === 'admin' || user?.role === 'department_head';
  const activeTermId = useSettingsStore((s) => s.activeTermId);
  const termsLoaded = useSettingsStore((s) => s.termsLoaded);
  const [items, setItems] = useState<WeeklyItem[]>([]);
  const [programs, setPrograms] = useState<ProgramDTO[]>([]);
  const [courses, setCourses] = useState<CourseDTO[]>([]);
  const [instructors, setInstructors] = useState<InstructorDTO[]>([]);
  const [rooms, setRooms] = useState<RoomDTO[]>([]);
  const [filterProgramId, setFilterProgramId] = useState('');
  const [showWeekend, setShowWeekend] = useState(false);

  const [form, setForm] = useState({
    program_id: '',
    course_id: '',
    instructor_id: '',
    room_id: '',
    day_of_week: 1,
    start_time: '09:00',
    end_time: '10:50',
  });

  const loadData = useCallback(async () => {
    try {
      const q = activeTermId ? `?termId=${activeTermId}` : '';
      const [wRes, pRes, cRes, iRes, rRes] = await Promise.all([
        apiFetch<{ items: WeeklyItem[] }>(`/api/weekly${q}`),
        apiFetch<{ programs: ProgramDTO[] }>('/api/academic/programs'),
        apiFetch<{ courses: CourseDTO[] }>('/api/academic/courses'),
        apiFetch<{ instructors: InstructorDTO[] }>('/api/academic/instructors'),
        apiFetch<{ rooms: RoomDTO[] }>('/api/academic/rooms'),
      ]);
      setItems(wRes.items);
      setPrograms(pRes.programs);
      setCourses(cRes.courses);
      setInstructors(iRes.instructors);
      setRooms(rRes.rooms);
      if (wRes.items.some((x) => x.day_of_week >= 6)) {
        setShowWeekend(true);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Haftalık program yüklenemedi.');
    }
  }, [activeTermId]);

  useEffect(() => {
    if (!termsLoaded) return;
    loadData();
  }, [loadData, termsLoaded]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !activeTermId || !form.program_id || !form.course_id) return;
    try {
      await apiFetch('/api/weekly', {
        method: 'POST',
        body: JSON.stringify({
          term_id: activeTermId,
          program_id: Number(form.program_id),
          course_id: Number(form.course_id),
          instructor_id: form.instructor_id ? Number(form.instructor_id) : null,
          room_id: form.room_id ? Number(form.room_id) : null,
          day_of_week: form.day_of_week,
          start_time: form.start_time,
          end_time: form.end_time,
        }),
      });
      await loadData();
      toast.success('Ders haftalık programa eklendi.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Ders eklenemedi.');
    }
  };

  const handleDelete = async (id: number) => {
    if (!canEdit) return;
    try {
      await apiFetch(`/api/weekly/${id}`, { method: 'DELETE' });
      await loadData();
      toast.success('Ders programdan kaldırıldı.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Ders silinemedi.');
    }
  };

  const visible = items.filter((it) => (!filterProgramId ? true : it.program_id === Number(filterProgramId)));
  const visibleDays = showWeekend ? ALL_DAYS : ALL_DAYS.slice(0, 5);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight">Haftalık Ders Programı</h1>
          <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
            Dönemlik haftalık ders saatleri, salon ve öğretim elemanı yerleşimi.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] px-2.5 h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showWeekend}
              onChange={(e) => setShowWeekend(e.target.checked)}
              className="accent-[#CCFF00]"
            />
            Hafta Sonu (Cmt/Paz)
          </label>
          <select
            value={filterProgramId}
            onChange={(e) => setFilterProgramId(e.target.value)}
            className="input-field h-9 px-3 text-[13px]"
          >
            <option value="">Tüm Programlar</option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Add Form */}
      {canEdit && (
      <form onSubmit={handleAdd} className="surface-card p-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 items-end">
        <div>
          <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Program *</label>
          <select
            required
            value={form.program_id}
            onChange={(e) => setForm({ ...form, program_id: e.target.value })}
            className="input-field w-full h-9 px-2 text-[12px]"
          >
            <option value="">Seçiniz...</option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Ders *</label>
          <select
            required
            value={form.course_id}
            onChange={(e) => setForm({ ...form, course_id: e.target.value })}
            className="input-field w-full h-9 px-2 text-[12px]"
          >
            <option value="">Seçiniz...</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Hoca</label>
          <select
            value={form.instructor_id}
            onChange={(e) => setForm({ ...form, instructor_id: e.target.value })}
            className="input-field w-full h-9 px-2 text-[12px]"
          >
            <option value="">—</option>
            {instructors.map((i) => (
              <option key={i.id} value={i.id}>
                {i.full_name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Salon</label>
          <select
            value={form.room_id}
            onChange={(e) => setForm({ ...form, room_id: e.target.value })}
            className="input-field w-full h-9 px-2 text-[12px]"
          >
            <option value="">—</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.code}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Gün</label>
          <select
            value={form.day_of_week}
            onChange={(e) => setForm({ ...form, day_of_week: Number(e.target.value) })}
            className="input-field w-full h-9 px-2 text-[12px]"
          >
            {ALL_DAYS.map((d) => (
              <option key={d.num} value={d.num}>
                {d.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-1">
          <input
            type="time"
            value={form.start_time}
            onChange={(e) => setForm({ ...form, start_time: e.target.value })}
            className="input-field w-1/2 h-9 px-1.5 text-[11px] font-mono"
          />
          <input
            type="time"
            value={form.end_time}
            onChange={(e) => setForm({ ...form, end_time: e.target.value })}
            className="input-field w-1/2 h-9 px-1.5 text-[11px] font-mono"
          />
        </div>
        <button type="submit" className="btn-lime h-9 px-3 inline-flex items-center justify-center gap-1 text-[12px] cursor-pointer">
          <Plus className="w-3.5 h-3.5 text-black" />
          Ekle
        </button>
      </form>
      )}

      {/* Days Grid */}
      <div className={`grid grid-cols-1 ${showWeekend ? 'md:grid-cols-7' : 'md:grid-cols-5'} gap-3`}>
        {visibleDays.map((day) => {
          const dayItems = visible.filter((it) => it.day_of_week === day.num);
          return (
            <div key={day.num} className="surface-card p-3 space-y-2">
              <div className="font-bold text-[13px] pb-2 border-b border-[var(--border-hairline)]">
                {day.label}
              </div>
              {dayItems.length === 0 ? (
                <div className="text-[11px] text-[var(--text-secondary)] py-4 text-center">Ders yok</div>
              ) : (
                dayItems.map((it) => {
                  const c = courses.find((x) => x.id === it.course_id);
                  const r = rooms.find((x) => x.id === it.room_id);
                  const i = instructors.find((x) => x.id === it.instructor_id);
                  return (
                    <div
                      key={it.id}
                      className="p-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[11px] space-y-0.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold tabular-nums">
                          {it.start_time}–{it.end_time}
                        </span>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => handleDelete(it.id)}
                            className="text-[var(--text-secondary)] hover:text-[var(--semantic-danger)] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      <div className="font-semibold text-[12px]">{c ? `${c.code} ${c.name}` : '—'}</div>
                      <div className="text-[var(--text-secondary)]">
                        {r?.code || 'Salon yok'} {i ? `• ${i.full_name}` : ''}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
