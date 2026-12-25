import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  BookOpen,
  Building2,
  CalendarClock,
  CheckCircle2,
  Circle,
  Clock,
  LayoutGrid,
  Printer,
  Settings,
  Users,
} from 'lucide-react';
import type { ChecklistItemDTO, DashboardSummaryDTO } from '@sinav-panel/shared';
import { apiFetch } from '../lib/api';
import { OnboardingModal } from '../components/OnboardingModal';
import { useSettingsStore } from '../store/settingsStore';

export function DashboardPage() {
  const [summary, setSummary] = useState<DashboardSummaryDTO | null>(null);
  const [checklist, setChecklist] = useState<ChecklistItemDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [dismissedOnboarding, setDismissedOnboarding] = useState(false);

  const activeTermId = useSettingsStore((s) => s.activeTermId);
  const termsLoaded = useSettingsStore((s) => s.termsLoaded);
  const fetchTerms = useSettingsStore((s) => s.fetchTerms);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const q = activeTermId ? `?termId=${activeTermId}` : '';
      const [sumRes, checkRes] = await Promise.all([
        apiFetch<DashboardSummaryDTO>(`/api/dashboard/summary${q}`),
        apiFetch<{ items: ChecklistItemDTO[] }>('/api/dashboard/checklist'),
      ]);
      setSummary(sumRes);
      setChecklist(checkRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Özet veriler yüklenemedi.');
    } finally {
      setLoading(false);
    }
  }, [activeTermId]);

  useEffect(() => {
    if (!termsLoaded) return;
    loadData();
  }, [loadData, termsLoaded]);

  const handleDemoSeeded = async () => {
    setDismissedOnboarding(true);
    await Promise.all([loadData(), fetchTerms()]);
  };

  const completedSteps = checklist.filter((i) => i.completed).length;

  return (
    <div className="space-y-6">
      {summary?.isEmptyWorkspace && !dismissedOnboarding && (
        <OnboardingModal
          onSeeded={handleDemoSeeded}
          onStartEmpty={() => setDismissedOnboarding(true)}
        />
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight">Genel Bakış</h1>
          <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
            {summary?.activeTerm
              ? `Aktif Dönem: ${summary.activeTerm.academic_year} ${summary.activeTerm.semester} — ${summary.activeTerm.exam_kind}`
              : 'Henüz aktif sınav dönemi tanımlanmadı.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/studyo"
            className="btn-lime h-9 px-4 inline-flex items-center gap-2 text-[13px]"
          >
            <CalendarClock className="w-4 h-4 text-black" />
            Sınav Stüdyosunu Aç
          </Link>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg text-[13px] bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]">
          {error}
        </div>
      )}

      {/* 4 tabular-nums KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="surface-card p-4 space-y-2">
          <div className="flex items-center justify-between text-[var(--text-secondary)]">
            <span className="text-[12px] font-medium">Bölüm / Program</span>
            <Building2 className="w-4 h-4" />
          </div>
          <div className="text-[26px] font-bold tabular-nums leading-none">
            {loading ? '—' : `${summary?.departmentsCount ?? 0} / ${summary?.programsCount ?? 0}`}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">Aktif akademik yapı</div>
        </div>

        <div className="surface-card p-4 space-y-2">
          <div className="flex items-center justify-between text-[var(--text-secondary)]">
            <span className="text-[12px] font-medium">Öğretim Elemanı</span>
            <Users className="w-4 h-4" />
          </div>
          <div className="text-[26px] font-bold tabular-nums leading-none">
            {loading ? '—' : summary?.instructorsCount ?? 0}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">Gözetmen & ders sorumlusu</div>
        </div>

        <div className="surface-card p-4 space-y-2">
          <div className="flex items-center justify-between text-[var(--text-secondary)]">
            <span className="text-[12px] font-medium">Ders / Yerleşen Sınav</span>
            <BookOpen className="w-4 h-4" />
          </div>
          <div className="text-[26px] font-bold tabular-nums leading-none">
            {loading
              ? '—'
              : `${summary?.coursesCount ?? 0} / ${summary?.activeDraft?.scheduledExamsCount ?? 0}`}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            {summary?.activeDraft ? summary.activeDraft.version_label : 'Taslak bekleniyor'}
          </div>
        </div>

        <div className="surface-card p-4 space-y-2">
          <div className="flex items-center justify-between text-[var(--text-secondary)]">
            <span className="text-[12px] font-medium">Aktif Sınav Salonu</span>
            <LayoutGrid className="w-4 h-4" />
          </div>
          <div className="text-[26px] font-bold tabular-nums leading-none">
            {loading ? '—' : summary?.roomsCount ?? 0}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">Seyreltilmiş sınav kapasiteli</div>
        </div>
      </div>

      {/* Checklist + Quick Actions + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Readiness Checklist */}
        <div className="lg:col-span-2 surface-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-[15px] font-bold">Hazırlık Kontrol Listesi</h2>
              <p className="text-[12px] text-[var(--text-secondary)]">
                Sınav dönemini yayına hazırlamak için adımları tamamlayın.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-md text-[12px] font-semibold tabular-nums bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
              {completedSteps} / {checklist.length}
            </span>
          </div>

          <div className="divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)]">
            {checklist.map((item) => (
              <Link
                key={item.id}
                to={item.route}
                className="py-3 flex items-center justify-between gap-3 hover:bg-[var(--bg-subtle)]/60 px-2 -mx-2 rounded-lg transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {item.completed ? (
                    <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-[var(--semantic-success)]" />
                  ) : (
                    <Circle className="w-4 h-4 mt-0.5 shrink-0 text-[var(--text-secondary)]" />
                  )}
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold">{item.title}</div>
                    <div className="text-[12px] text-[var(--text-secondary)] truncate">
                      {item.description}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] font-medium tabular-nums px-2 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                    {item.countLabel}
                  </span>
                  <ArrowUpRight className="w-4 h-4 text-[var(--text-secondary)]" />
                </div>
              </Link>
            ))}
          </div>
        </div>

        {/* Right Column: Quick Actions + Recent Logs */}
        <div className="space-y-5">
          <div className="surface-card p-5 space-y-3">
            <h2 className="text-[15px] font-bold">Hızlı İşlemler</h2>
            <div className="grid grid-cols-1 gap-2">
              <Link
                to="/baski"
                className="flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)] text-[13px] font-medium transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  <Printer className="w-4 h-4 text-[var(--text-secondary)]" />
                  Baskı & PDF Stüdyosu
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
              </Link>
              <Link
                to="/ayarlar"
                className="flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)] text-[13px] font-medium transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  <Settings className="w-4 h-4 text-[var(--text-secondary)]" />
                  Kurum & Logo Ayarları
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
              </Link>
            </div>
          </div>

          <div className="surface-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-bold">Son Hareketler</h2>
              <Clock className="w-4 h-4 text-[var(--text-secondary)]" />
            </div>

            {!summary || summary.recentLogs.length === 0 ? (
              <p className="text-[12px] text-[var(--text-secondary)]">Henüz kayıtlı hareket yok.</p>
            ) : (
              <div className="space-y-2.5">
                {summary.recentLogs.map((log) => (
                  <div
                    key={log.id}
                    className="text-[12px] pb-2.5 border-b border-[var(--border-hairline)] last:border-b-0 last:pb-0"
                  >
                    <div className="font-medium text-[var(--text-primary)]">{log.summary}</div>
                    <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 tabular-nums">
                      {log.user_name} • {log.created_at}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
