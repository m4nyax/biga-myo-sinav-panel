import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronRight,
  Edit3,
  FileSpreadsheet,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { DepartmentDTO, EducationType, ProgramDTO } from '@sinav-panel/shared';
import { apiFetch } from '../lib/api';
import { ExcelImportModal, type ImportEntity } from '../components/ExcelImportModal';
import { useAuthStore } from '../store/authStore';
import { confirmDialog, toast } from '../store/uiStore';

const COLOR_SWATCHES = ['#2563EB', '#059669', '#D97706', '#7C3AED', '#DC2626', '#0891B2', '#4F46E5'];

export function DepartmentsPage() {
  const user = useAuthStore((s) => s.user);
  const canEdit = user?.role === 'admin' || user?.role === 'department_head';
  const isAdmin = user?.role === 'admin';
  const [departments, setDepartments] = useState<DepartmentDTO[]>([]);
  const [programs, setPrograms] = useState<ProgramDTO[]>([]);
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const [loading, setLoading] = useState(true);

  const [deptModal, setDeptModal] = useState<Partial<DepartmentDTO> | null>(null);
  const [progModal, setProgModal] = useState<Partial<ProgramDTO> | null>(null);
  const [importEntity, setImportEntity] = useState<ImportEntity | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [dRes, pRes] = await Promise.all([
        apiFetch<{ departments: DepartmentDTO[] }>('/api/academic/departments'),
        apiFetch<{ programs: ProgramDTO[] }>('/api/academic/programs'),
      ]);
      setDepartments(dRes.departments);
      setPrograms(pRes.programs);
      setExpanded((prev) => {
        const next = { ...prev };
        for (const d of dRes.departments) {
          if (next[d.id] === undefined) next[d.id] = true;
        }
        return next;
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const saveDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deptModal) return;
    setError(null);
    try {
      const payload = {
        name: deptModal.name || '',
        code: deptModal.code || '',
        color_hex: deptModal.color_hex || '#2563EB',
        sort_order: Number(deptModal.sort_order) || 0,
      };
      if (deptModal.id) {
        await apiFetch(`/api/academic/departments/${deptModal.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/academic/departments', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setDeptModal(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bölüm kaydedilemedi.');
    }
  };

  const deleteDepartment = async (d: DepartmentDTO) => {
    const ok = await confirmDialog({
      title: 'Bölümü Sil',
      message: `"${d.name}" bölümü çöp kutusuna taşınsın mı?`,
      confirmLabel: 'Çöp Kutusuna Taşı',
      danger: true,
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/academic/departments/${d.id}`, { method: 'DELETE' });
      toast.success(`"${d.name}" çöp kutusuna taşındı.`);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Bölüm silinemedi.');
    }
  };

  const saveProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!progModal) return;
    setError(null);
    try {
      const payload = {
        department_id: Number(progModal.department_id),
        name: progModal.name || '',
        code: progModal.code || '',
        grade_level: Number(progModal.grade_level) || 1,
        education_type: (progModal.education_type || 'NO') as EducationType,
        student_count: Number(progModal.student_count) || 30,
      };
      if (progModal.id) {
        await apiFetch(`/api/academic/programs/${progModal.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/academic/programs', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setProgModal(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Program kaydedilemedi.');
    }
  };

  const deleteProgram = async (p: ProgramDTO) => {
    const ok = await confirmDialog({
      title: 'Programı Sil',
      message: `"${p.name}" programı çöp kutusuna taşınsın mı?`,
      confirmLabel: 'Çöp Kutusuna Taşı',
      danger: true,
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/academic/programs/${p.id}`, { method: 'DELETE' });
      toast.success(`"${p.name}" çöp kutusuna taşındı.`);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Program silinemedi.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight">Bölümler & Programlar</h1>
          <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
            Bölüm → Program → Sınıf (1–4) → NÖ / İÖ akademik hiyerarşisi.
          </p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && (
              <button
                type="button"
                onClick={() => setImportEntity('departments')}
                className="h-9 px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[12px] font-medium inline-flex items-center gap-1.5 hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Bölüm Aktar
              </button>
            )}
            <button
              type="button"
              onClick={() => setImportEntity('programs')}
              className="h-9 px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[12px] font-medium inline-flex items-center gap-1.5 hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Program Aktar
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setDeptModal({ name: '', code: '', color_hex: '#2563EB', sort_order: departments.length + 1 });
                }}
                className="btn-lime h-9 px-3.5 inline-flex items-center gap-1.5 text-[13px] cursor-pointer"
              >
                <Plus className="w-4 h-4 text-black" />
                Yeni Bölüm
              </button>
            )}
          </div>
        )}
      </div>

      {loading ? (
        <div className="surface-card p-8 text-center text-[13px] text-[var(--text-secondary)]">Yükleniyor...</div>
      ) : departments.length === 0 ? (
        <div className="surface-card p-10 text-center space-y-2">
          <Building2 className="w-8 h-8 mx-auto text-[var(--text-secondary)]" />
          <div className="font-semibold text-[14px]">Henüz bölüm tanımlanmadı</div>
          <p className="text-[12px] text-[var(--text-secondary)]">
            "Yeni Bölüm" düğmesiyle veya Excel'den toplu aktarımla başlayabilirsiniz.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {departments.map((dept) => {
            const deptProgs = programs.filter((p) => p.department_id === dept.id);
            const isOpen = expanded[dept.id] ?? true;

            return (
              <div
                key={dept.id}
                className="surface-card overflow-hidden"
                style={{ borderLeft: `3px solid ${dept.color_hex}` }}
              >
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setExpanded((e) => ({ ...e, [dept.id]: !isOpen }))}
                    className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
                  >
                    {isOpen ? (
                      <ChevronDown className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                    )}
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: dept.color_hex }}
                    />
                    <span className="font-bold text-[14px] truncate">{dept.name}</span>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                      {dept.code}
                    </span>
                    <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                      ({deptProgs.length} program)
                    </span>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setProgModal({
                          department_id: dept.id,
                          name: '',
                          code: '',
                          grade_level: 1,
                          education_type: 'NO',
                          student_count: 35,
                        });
                      }}
                      className="h-7 px-2.5 rounded-md border border-[var(--border-hairline)] text-[11px] font-medium inline-flex items-center gap-1 hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      Program Ekle
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setDeptModal(dept);
                      }}
                      className="p-1.5 rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                      title="Bölümü Düzenle"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteDepartment(dept)}
                      className="p-1.5 rounded-md text-[var(--text-secondary)] hover:bg-[var(--semantic-danger-bg)] hover:text-[var(--semantic-danger)] cursor-pointer"
                      title="Çöp Kutusuna Taşı"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="border-t border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)]">
                    {deptProgs.length === 0 ? (
                      <div className="px-10 py-3 text-[12px] text-[var(--text-secondary)]">
                        Bu bölümde henüz program yok.
                      </div>
                    ) : (
                      deptProgs.map((p) => (
                        <div
                          key={p.id}
                          className="px-4 sm:px-10 py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--bg-subtle)]/40 text-[13px]"
                        >
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className="font-medium truncate">{p.name}</span>
                            <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                              {p.code}
                            </span>
                            <span className="text-[11px] px-1.5 py-0.5 rounded border border-[var(--border-hairline)] tabular-nums">
                              {p.grade_level}. Sınıf
                            </span>
                            <span className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--semantic-info-bg)] text-[var(--semantic-info)] font-medium">
                              {p.education_type === 'IO' ? 'İÖ' : 'NÖ'}
                            </span>
                            <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                              {p.student_count} öğrenci
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setError(null);
                                setProgModal(p);
                              }}
                              className="p-1.5 rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                              title="Programı Düzenle"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteProgram(p)}
                              className="p-1.5 rounded-md text-[var(--text-secondary)] hover:bg-[var(--semantic-danger-bg)] hover:text-[var(--semantic-danger)] cursor-pointer"
                              title="Çöp Kutusuna Taşı"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Department Modal */}
      {deptModal && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" onClick={() => setDeptModal(null)}>
          <form
            onSubmit={saveDepartment}
            onClick={(e) => e.stopPropagation()}
            className="surface-card w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-bold">{deptModal.id ? 'Bölümü Düzenle' : 'Yeni Bölüm'}</h2>
              <button type="button" onClick={() => setDeptModal(null)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {error && <div className="p-2.5 rounded-lg text-[12px] bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]">{error}</div>}
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Bölüm Adı *</label>
              <input
                required
                value={deptModal.name || ''}
                onChange={(e) => setDeptModal({ ...deptModal, name: e.target.value })}
                placeholder="Elektrik ve Enerji"
                className="input-field w-full h-9 px-3 text-[13px]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Bölüm Kodu *</label>
                <input
                  required
                  value={deptModal.code || ''}
                  onChange={(e) => setDeptModal({ ...deptModal, code: e.target.value })}
                  placeholder="ELK-ENR"
                  className="input-field w-full h-9 px-3 text-[13px] font-mono"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Sıra</label>
                <input
                  type="number"
                  min={0}
                  value={deptModal.sort_order ?? 0}
                  onChange={(e) => setDeptModal({ ...deptModal, sort_order: Number(e.target.value) })}
                  className="input-field w-full h-9 px-3 text-[13px] tabular-nums"
                />
              </div>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5">Bölüm Rengi (3px şerit)</label>
              <div className="flex items-center gap-2">
                {COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setDeptModal({ ...deptModal, color_hex: hex })}
                    className={`w-7 h-7 rounded-full cursor-pointer ${
                      deptModal.color_hex === hex ? 'ring-2 ring-offset-2 ring-[var(--text-primary)]' : ''
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setDeptModal(null)} className="h-9 px-4 rounded-lg border border-[var(--border-hairline)] text-[13px] cursor-pointer">
                İptal
              </button>
              <button type="submit" className="btn-lime h-9 px-4 text-[13px] cursor-pointer">
                Kaydet
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Program Modal */}
      {progModal && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" onClick={() => setProgModal(null)}>
          <form
            onSubmit={saveProgram}
            onClick={(e) => e.stopPropagation()}
            className="surface-card w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-bold">{progModal.id ? 'Programı Düzenle' : 'Yeni Program'}</h2>
              <button type="button" onClick={() => setProgModal(null)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {error && <div className="p-2.5 rounded-lg text-[12px] bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]">{error}</div>}
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Program Adı *</label>
              <input
                required
                value={progModal.name || ''}
                onChange={(e) => setProgModal({ ...progModal, name: e.target.value })}
                placeholder="Yenilenebilir Enerji Kaynakları 1. Sınıf"
                className="input-field w-full h-9 px-3 text-[13px]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Program Kodu *</label>
                <input
                  required
                  value={progModal.code || ''}
                  onChange={(e) => setProgModal({ ...progModal, code: e.target.value })}
                  placeholder="YEK-1"
                  className="input-field w-full h-9 px-3 text-[13px] font-mono"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Öğrenci Sayısı</label>
                <input
                  type="number"
                  min={0}
                  value={progModal.student_count ?? 30}
                  onChange={(e) => setProgModal({ ...progModal, student_count: Number(e.target.value) })}
                  className="input-field w-full h-9 px-3 text-[13px] tabular-nums"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Sınıf (1–4)</label>
                <select
                  value={progModal.grade_level ?? 1}
                  onChange={(e) => setProgModal({ ...progModal, grade_level: Number(e.target.value) })}
                  className="input-field w-full h-9 px-3 text-[13px]"
                >
                  {[1, 2, 3, 4].map((g) => (
                    <option key={g} value={g}>
                      {g}. Sınıf
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Öğretim Türü</label>
                <select
                  value={progModal.education_type ?? 'NO'}
                  onChange={(e) => setProgModal({ ...progModal, education_type: e.target.value as EducationType })}
                  className="input-field w-full h-9 px-3 text-[13px]"
                >
                  <option value="NO">Normal Öğretim (NÖ)</option>
                  <option value="IO">İkinci Öğretim (İÖ)</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setProgModal(null)} className="h-9 px-4 rounded-lg border border-[var(--border-hairline)] text-[13px] cursor-pointer">
                İptal
              </button>
              <button type="submit" className="btn-lime h-9 px-4 text-[13px] cursor-pointer">
                Kaydet
              </button>
            </div>
          </form>
        </div>
      )}

      {importEntity && (
        <ExcelImportModal
          entity={importEntity}
          onClose={() => setImportEntity(null)}
          onImported={loadData}
        />
      )}
    </div>
  );
}
