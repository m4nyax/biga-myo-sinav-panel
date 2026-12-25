import { useCallback, useEffect, useState } from 'react';
import { Edit3, FileSpreadsheet, Link2, Plus, Trash2, X } from 'lucide-react';
import {
  EXAM_TYPE_LABELS,
  type CommonCourseGroupDTO,
  type CourseDTO,
  type ExamType,
  type InstructorDTO,
  type ProgramDTO,
} from '@sinav-panel/shared';
import { apiFetch } from '../lib/api';
import { ExcelImportModal } from '../components/ExcelImportModal';
import { useAuthStore } from '../store/authStore';
import { confirmDialog, toast } from '../store/uiStore';

const ROOM_TAGS = ['Bilgisayar', 'Çizim Masası', 'Atölye', 'Projeksiyon'];
const RULE_TAGS = ['Hesap Makinesi Serbest', 'Açık Kaynak', 'Çizim Takımı Gerekli'];
const DURATIONS = [45, 60, 90, 120];

export function CoursesPage() {
  const user = useAuthStore((s) => s.user);
  const canEdit = user?.role === 'admin' || user?.role === 'department_head';
  const [courses, setCourses] = useState<CourseDTO[]>([]);
  const [programs, setPrograms] = useState<ProgramDTO[]>([]);
  const [instructors, setInstructors] = useState<InstructorDTO[]>([]);
  const [commonGroups, setCommonGroups] = useState<CommonCourseGroupDTO[]>([]);
  const [search, setSearch] = useState('');
  const [filterProgramId, setFilterProgramId] = useState<string>('');
  const [modal, setModal] = useState<Partial<CourseDTO> | null>(null);
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [newGroup, setNewGroup] = useState({ name: '', code: '' });
  const [importOpen, setImportOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const [cRes, pRes, iRes, gRes] = await Promise.all([
      apiFetch<{ courses: CourseDTO[] }>('/api/academic/courses'),
      apiFetch<{ programs: ProgramDTO[] }>('/api/academic/programs'),
      apiFetch<{ instructors: InstructorDTO[] }>('/api/academic/instructors'),
      apiFetch<{ groups: CommonCourseGroupDTO[] }>('/api/academic/common-groups'),
    ]);
    setCourses(cRes.courses);
    setPrograms(pRes.programs);
    setInstructors(iRes.instructors);
    setCommonGroups(gRes.groups);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const progLabel = (id: number) => {
    const p = programs.find((x) => x.id === id);
    return p ? `${p.code} — ${p.name}` : '—';
  };

  const instNames = (ids: number[]) =>
    ids
      .map((id) => {
        const i = instructors.find((x) => x.id === id);
        return i ? `${i.title} ${i.full_name}` : '';
      })
      .filter(Boolean)
      .join(', ') || 'Atanmadı';

  const groupLabel = (id: number | null) => commonGroups.find((g) => g.id === id)?.code || null;

  const saveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal) return;
    setError(null);
    try {
      const payload = {
        code: modal.code || '',
        name: modal.name || '',
        program_id: Number(modal.program_id),
        instructor_ids: modal.instructor_ids || [],
        student_count: Number(modal.student_count) || 30,
        exam_duration_min: Number(modal.exam_duration_min) || 60,
        exam_type: (modal.exam_type || 'written') as ExamType,
        common_group_id: modal.common_group_id ? Number(modal.common_group_id) : null,
        rule_tags: modal.rule_tags || [],
        required_room_tags: modal.required_room_tags || [],
        notes: modal.notes || null,
      };
      if (modal.id) {
        await apiFetch(`/api/academic/courses/${modal.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/academic/courses', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModal(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ders kaydedilemedi.');
    }
  };

  const deleteCourse = async (c: CourseDTO) => {
    const ok = await confirmDialog({
      title: 'Dersi Sil',
      message: `"${c.code} ${c.name}" dersi çöp kutusuna taşınsın mı?`,
      confirmLabel: 'Çöp Kutusuna Taşı',
      danger: true,
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/academic/courses/${c.id}`, { method: 'DELETE' });
      toast.success(`"${c.code}" çöp kutusuna taşındı.`);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Ders silinemedi.');
    }
  };

  const createGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/academic/common-groups', {
      method: 'POST',
      body: JSON.stringify({ name: newGroup.name, code: newGroup.code, color_hex: '#2563EB' }),
    });
    setNewGroup({ name: '', code: '' });
    setGroupModalOpen(false);
    await loadData();
  };

  const toggleTag = (field: 'rule_tags' | 'required_room_tags', tag: string) => {
    if (!modal) return;
    const list = modal[field] || [];
    const next = list.includes(tag) ? list.filter((x) => x !== tag) : [...list, tag];
    setModal({ ...modal, [field]: next });
  };

  const toggleInstructor = (id: number) => {
    if (!modal) return;
    const list = modal.instructor_ids || [];
    const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
    setModal({ ...modal, instructor_ids: next });
  };

  const filtered = courses.filter((c) => {
    if (filterProgramId && c.program_id !== Number(filterProgramId)) return false;
    if (search.trim()) {
      const q = search.toLocaleLowerCase('tr-TR');
      return c.code.toLocaleLowerCase('tr-TR').includes(q) || c.name.toLocaleLowerCase('tr-TR').includes(q);
    }
    return true;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight">Dersler & Ortak Ders Grupları</h1>
          <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
            Sınav süresi, türü, ortak ders bağlantıları ve salon donanım etiketleri.
          </p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setGroupModalOpen(true)}
              className="h-9 px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[12px] font-medium inline-flex items-center gap-1.5 hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5 text-[var(--semantic-info)]" />
              Ortak Grup ({commonGroups.length})
            </button>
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
                  code: '',
                  name: '',
                  program_id: programs[0]?.id,
                  instructor_ids: [],
                  student_count: 35,
                  exam_duration_min: 60,
                  exam_type: 'written',
                  rule_tags: [],
                  required_room_tags: [],
                });
              }}
              className="btn-lime h-9 px-3.5 inline-flex items-center gap-1.5 text-[13px] cursor-pointer"
            >
              <Plus className="w-4 h-4 text-black" />
              Yeni Ders
            </button>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Ders kodu veya adı ara..."
          className="input-field h-9 px-3 text-[13px] sm:w-72"
        />
        <select
          value={filterProgramId}
          onChange={(e) => setFilterProgramId(e.target.value)}
          className="input-field h-9 px-3 text-[13px] sm:w-72"
        >
          <option value="">Tüm Programlar</option>
          {programs.map((p) => (
            <option key={p.id} value={p.id}>
              {p.code} — {p.name}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="surface-card overflow-x-auto">
        <table className="w-full text-left border-collapse text-[13px]">
          <thead className="bg-[var(--bg-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
            <tr>
              <th className="px-4 py-2.5 border-b border-[var(--border-hairline)]">Ders</th>
              <th className="px-4 py-2.5 border-b border-[var(--border-hairline)]">Program</th>
              <th className="px-4 py-2.5 border-b border-[var(--border-hairline)]">Öğretim Elemanı</th>
              <th className="px-4 py-2.5 border-b border-[var(--border-hairline)]">Mevcut / Süre</th>
              <th className="px-4 py-2.5 border-b border-[var(--border-hairline)]">Etiketler</th>
              <th className="px-4 py-2.5 border-b border-[var(--border-hairline)] text-right">İşlem</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hairline)]">
            {filtered.map((c) => {
              const cg = groupLabel(c.common_group_id);
              return (
                <tr key={c.id} className="hover:bg-[var(--bg-subtle)]/40">
                  <td className="px-4 py-3">
                    <div className="font-semibold">
                      <span className="font-mono text-[12px] mr-1.5">{c.code}</span>
                      {c.name}
                    </div>
                    {cg && (
                      <span className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[var(--semantic-info-bg)] text-[var(--semantic-info)]">
                        <Link2 className="w-2.5 h-2.5" />
                        {cg}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[12px] text-[var(--text-secondary)]">{progLabel(c.program_id)}</td>
                  <td className="px-4 py-3 text-[12px]">{instNames(c.instructor_ids)}</td>
                  <td className="px-4 py-3 tabular-nums text-[12px]">
                    <div>{c.student_count} öğrenci</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {c.exam_duration_min} dk • {EXAM_TYPE_LABELS[c.exam_type]}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {c.required_room_tags.map((t) => (
                        <span key={t} className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)]">
                          {t}
                        </span>
                      ))}
                      {c.rule_tags.map((t) => (
                        <span key={t} className="px-1.5 py-0.5 rounded text-[10px] bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                          {t}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setModal(c);
                        }}
                        className="p-1.5 rounded hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteCourse(c)}
                        className="p-1.5 rounded hover:bg-[var(--semantic-danger-bg)] hover:text-[var(--semantic-danger)] text-[var(--text-secondary)] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-[12px] text-[var(--text-secondary)]">
                  Gösterilecek ders bulunamadı.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Course Create/Edit Modal */}
      {modal && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" onClick={() => setModal(null)}>
          <form
            onSubmit={saveCourse}
            onClick={(e) => e.stopPropagation()}
            className="surface-card w-full max-w-xl max-h-[90vh] overflow-y-auto p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-bold">{modal.id ? 'Dersi Düzenle' : 'Yeni Ders'}</h2>
              <button type="button" onClick={() => setModal(null)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {error && <div className="p-2.5 rounded-lg text-[12px] bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]">{error}</div>}
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Ders Kodu *</label>
                <input
                  required
                  value={modal.code || ''}
                  onChange={(e) => setModal({ ...modal, code: e.target.value })}
                  className="input-field w-full h-9 px-3 text-[13px] font-mono"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Ders Adı *</label>
                <input
                  required
                  value={modal.name || ''}
                  onChange={(e) => setModal({ ...modal, name: e.target.value })}
                  className="input-field w-full h-9 px-3 text-[13px]"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Program *</label>
                <select
                  required
                  value={modal.program_id ?? ''}
                  onChange={(e) => setModal({ ...modal, program_id: Number(e.target.value) })}
                  className="input-field w-full h-9 px-3 text-[13px]"
                >
                  <option value="">Seçiniz...</option>
                  {programs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Ortak Ders Grubu</label>
                <select
                  value={modal.common_group_id ?? ''}
                  onChange={(e) =>
                    setModal({ ...modal, common_group_id: e.target.value ? Number(e.target.value) : null })
                  }
                  className="input-field w-full h-9 px-3 text-[13px]"
                >
                  <option value="">Yok</option>
                  {commonGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.code} — {g.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Öğrenci Sayısı</label>
                <input
                  type="number"
                  min={1}
                  value={modal.student_count ?? 30}
                  onChange={(e) => setModal({ ...modal, student_count: Number(e.target.value) })}
                  className="input-field w-full h-9 px-3 text-[13px] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Sınav Süresi</label>
                <select
                  value={modal.exam_duration_min ?? 60}
                  onChange={(e) => setModal({ ...modal, exam_duration_min: Number(e.target.value) })}
                  className="input-field w-full h-9 px-3 text-[13px]"
                >
                  {DURATIONS.map((d) => (
                    <option key={d} value={d}>
                      {d} dakika
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Sınav Türü</label>
                <select
                  value={modal.exam_type ?? 'written'}
                  onChange={(e) => setModal({ ...modal, exam_type: e.target.value as ExamType })}
                  className="input-field w-full h-9 px-3 text-[13px]"
                >
                  {(Object.keys(EXAM_TYPE_LABELS) as ExamType[]).map((k) => (
                    <option key={k} value={k}>
                      {EXAM_TYPE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Sorumlu Öğretim Elemanları</label>
              <div className="flex flex-wrap gap-1.5 p-2 rounded-lg border border-[var(--border-hairline)] max-h-28 overflow-y-auto">
                {instructors.map((i) => {
                  const active = (modal.instructor_ids || []).includes(i.id);
                  return (
                    <button
                      key={i.id}
                      type="button"
                      onClick={() => toggleInstructor(i.id)}
                      className={`px-2 py-1 rounded text-[11px] font-medium border cursor-pointer ${
                        active
                          ? 'bg-[#CCFF00] text-black border-black/20'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-hairline)]'
                      }`}
                    >
                      {i.title} {i.full_name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Gerekli Salon Donanımı</label>
                <div className="flex flex-wrap gap-1.5">
                  {ROOM_TAGS.map((t) => {
                    const active = (modal.required_room_tags || []).includes(t);
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => toggleTag('required_room_tags', t)}
                        className={`px-2 py-1 rounded text-[11px] border cursor-pointer ${
                          active
                            ? 'bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)] border-[var(--semantic-warning)]/40 font-semibold'
                            : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {t}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Sınav Kural Etiketleri</label>
                <div className="flex flex-wrap gap-1.5">
                  {RULE_TAGS.map((t) => {
                    const active = (modal.rule_tags || []).includes(t);
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => toggleTag('rule_tags', t)}
                        className={`px-2 py-1 rounded text-[11px] border cursor-pointer ${
                          active
                            ? 'bg-[var(--semantic-info-bg)] text-[var(--semantic-info)] border-[var(--semantic-info)]/40 font-semibold'
                            : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {t}
                      </button>
                    );
                  })}
                </div>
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

      {/* Common Group Modal */}
      {groupModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" onClick={() => setGroupModalOpen(false)}>
          <div
            onClick={(e) => e.stopPropagation()}
            className="surface-card w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-bold">Ortak Ders Grupları</h2>
              <button type="button" onClick={() => setGroupModalOpen(false)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {commonGroups.map((g) => (
                <div key={g.id} className="flex items-center justify-between px-3 py-2 rounded-lg bg-[var(--bg-subtle)] text-[12px]">
                  <div>
                    <span className="font-mono font-bold mr-2">{g.code}</span>
                    <span>{g.name}</span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/academic/common-groups/${g.id}`, { method: 'DELETE' });
                      await loadData();
                    }}
                    className="text-[var(--text-secondary)] hover:text-[var(--semantic-danger)] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <form onSubmit={createGroup} className="space-y-2.5 pt-2 border-t border-[var(--border-hairline)]">
              <div className="grid grid-cols-3 gap-2">
                <input
                  required
                  placeholder="ORTAK-TD"
                  value={newGroup.code}
                  onChange={(e) => setNewGroup({ ...newGroup, code: e.target.value })}
                  className="input-field h-9 px-2.5 text-[12px] font-mono"
                />
                <input
                  required
                  placeholder="Türk Dili I (Ortak)"
                  value={newGroup.name}
                  onChange={(e) => setNewGroup({ ...newGroup, name: e.target.value })}
                  className="input-field col-span-2 h-9 px-2.5 text-[12px]"
                />
              </div>
              <button type="submit" className="btn-lime w-full h-9 text-[12px] cursor-pointer">
                Yeni Ortak Grup Ekle
              </button>
            </form>
          </div>
        </div>
      )}

      {importOpen && (
        <ExcelImportModal entity="courses" onClose={() => setImportOpen(false)} onImported={loadData} />
      )}
    </div>
  );
}
