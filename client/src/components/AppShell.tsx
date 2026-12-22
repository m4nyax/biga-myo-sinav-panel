import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  Building2,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Printer,
  Search,
  Settings,
  Sun,
  Users,
  UserCheck,
} from 'lucide-react';
import { ROLE_LABELS } from '@sinav-panel/shared';
import { BrandLogo } from './BrandLogo';
import { QuickSearchModal } from './QuickSearchModal';
import { useAuthStore } from '../store/authStore';
import { useThemeStore } from '../store/themeStore';
import { useSettingsStore } from '../store/settingsStore';

interface NavGroup {
  label: string;
  items: Array<{
    to: string;
    label: string;
    icon: typeof LayoutDashboard;
    end?: boolean;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Çalışma Alanı',
    items: [{ to: '/', label: 'Genel Bakış', icon: LayoutDashboard, end: true }],
  },
  {
    label: 'Temel Tanımlar',
    items: [
      { to: '/bolumler', label: 'Bölümler', icon: Building2 },
      { to: '/hocalar', label: 'Öğretim Elemanları', icon: Users },
      { to: '/dersler', label: 'Dersler', icon: BookOpen },
      { to: '/derslikler', label: 'Derslikler', icon: LayoutGrid },
    ],
  },
  {
    label: 'Planlama',
    items: [
      { to: '/takvim', label: 'Takvim', icon: Calendar },
      { to: '/studyo', label: 'Sınav Stüdyosu', icon: CalendarClock },
      { to: '/gozetmenler', label: 'Gözetmen', icon: UserCheck },
      { to: '/ders-programi', label: 'Haftalık Program', icon: FileSpreadsheet },
    ],
  },
  {
    label: 'Çıktı & Evrak',
    items: [
      { to: '/baski', label: 'Baskı Stüdyosu', icon: Printer },
      { to: '/evraklar', label: 'Sınav Evrakları', icon: FileText },
      { to: '/takip', label: 'Evrak & Not Takibi', icon: ClipboardCheck },
    ],
  },
  {
    label: 'Arşiv & Sistem',
    items: [{ to: '/ayarlar', label: 'Ayarlar', icon: Settings }],
  },
];

export function AppShell() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const theme = useThemeStore((s) => s.theme);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);

  const settings = useSettingsStore((s) => s.settings);
  const terms = useSettingsStore((s) => s.terms);
  const activeTermId = useSettingsStore((s) => s.activeTermId);
  const setActiveTermId = useSettingsStore((s) => s.setActiveTermId);
  const sidebarCollapsed = useSettingsStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useSettingsStore((s) => s.toggleSidebar);
  const fetchSettings = useSettingsStore((s) => s.fetchSettings);
  const fetchTerms = useSettingsStore((s) => s.fetchTerms);

  const [quickSearchOpen, setQuickSearchOpen] = useState(false);

  useEffect(() => {
    fetchSettings();
    fetchTerms();
  }, [fetchSettings, fetchTerms]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setQuickSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate('/giris', { replace: true });
  };

  return (
    <div className="min-h-screen flex bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Collapsible Left Sidebar */}
      <aside
        className={`no-print shrink-0 flex flex-col border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[68px]' : 'w-[252px]'
        }`}
      >
        {/* Brand Header */}
        <div
          className={`h-16 flex items-center border-b border-[var(--border-hairline)] ${
            sidebarCollapsed ? 'justify-center px-2' : 'gap-3 px-4'
          }`}
        >
          {sidebarCollapsed ? (
            <button
              type="button"
              onClick={() => navigate('/')}
              title="Biga Meslek Yüksekokulu"
              className="cursor-pointer"
            >
              <BrandLogo variant="mark" size={36} />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/')}
              className="flex items-center gap-3 text-left min-w-0 cursor-pointer"
            >
              <BrandLogo variant="auto" size={38} />
              <div className="min-w-0">
                <div className="text-[13px] font-bold leading-tight truncate text-[var(--text-primary)]">
                  {settings?.institution_name || 'Biga Meslek Yüksekokulu'}
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                  Sınav Planlama Paneli
                </div>
              </div>
            </button>
          )}
        </div>

        {/* 5-Group Navigation */}
        <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              {!sidebarCollapsed && (
                <div className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  {group.label}
                </div>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      title={sidebarCollapsed ? item.label : undefined}
                      className={({ isActive }) =>
                        `relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors ${
                          sidebarCollapsed ? 'justify-center' : ''
                        } ${
                          isActive
                            ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)] font-semibold'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          {isActive && (
                            <span
                              className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[#CCFF00]"
                              aria-hidden="true"
                            />
                          )}
                          <Icon className="w-4 h-4 shrink-0" />
                          {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                        </>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* User + Collapse + Sayın Studio Footer */}
        <div className="border-t border-[var(--border-hairline)] p-2.5 space-y-2">
          {!sidebarCollapsed && user && (
            <div className="px-2 py-1.5 rounded-lg bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[12px] font-semibold truncate">
                  {user.title ? `${user.title} ${user.full_name}` : user.full_name}
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] truncate">
                  {ROLE_LABELS[user.role]}
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Çıkış Yap"
                className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--semantic-danger)] hover:bg-[var(--bg-surface)] transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="flex items-center justify-between px-1.5">
            {!sidebarCollapsed && (
              <span className="text-[10px] tracking-wide text-[var(--text-secondary)] opacity-70 select-none">
                Sayın Studio
              </span>
            )}
            <button
              type="button"
              onClick={toggleSidebar}
              title={sidebarCollapsed ? 'Menüyü Genişlet' : 'Menüyü Daralt'}
              className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer ml-auto"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="no-print h-16 shrink-0 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {/* Active Term Selector */}
            <select
              aria-label="Aktif Sınav Dönemi"
              value={activeTermId ?? ''}
              onChange={(e) => setActiveTermId(e.target.value ? Number(e.target.value) : null)}
              className="input-field h-9 px-3 text-[13px] font-medium max-w-[240px] cursor-pointer"
            >
              {terms.length === 0 ? (
                <option value="">Dönem Tanımlanmadı</option>
              ) : (
                terms.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.academic_year} {t.semester} — {t.exam_kind}
                  </option>
                ))
              )}
            </select>

            {/* Ctrl+K Quick Search Trigger */}
            <button
              type="button"
              onClick={() => setQuickSearchOpen(true)}
              className="hidden sm:flex items-center gap-2 h-9 px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Hızlı Arama...</span>
              <kbd className="ml-2 px-1.5 py-0.5 text-[10px] font-mono rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                Ctrl+K
              </kbd>
            </button>
          </div>

          {/* Right Status + Controls */}
          <div className="flex items-center gap-2.5">
            {/* Saved Badge */}
            <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[12px] font-medium bg-[var(--semantic-success-bg)] text-[var(--semantic-success)]">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Kayıtlı
            </span>

            {/* Conflict Counter */}
            <button
              type="button"
              onClick={() => navigate('/studyo')}
              title="Çakışma Sayacı"
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[12px] font-medium border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] tabular-nums cursor-pointer"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>0 Çakışma</span>
            </button>

            {/* Light / OLED Dark Toggle */}
            <button
              type="button"
              onClick={() => toggleTheme(true)}
              title={theme === 'light' ? 'OLED Koyu Moda Geç' : 'Açık Moda Geç'}
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            {/* Electric Lime Print / PDF CTA */}
            <button
              type="button"
              onClick={() => navigate('/baski')}
              className="btn-lime h-9 px-3.5 inline-flex items-center gap-2 text-[13px] cursor-pointer"
            >
              <Printer className="w-4 h-4 text-black" />
              <span className="hidden sm:inline">Baskı / PDF</span>
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {quickSearchOpen && <QuickSearchModal onClose={() => setQuickSearchOpen(false)} />}
    </div>
  );
}
