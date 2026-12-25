import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Building2,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Menu,
  Moon,
  Printer,
  Search,
  Settings,
  Sparkles,
  Sun,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { ROLE_LABELS } from '@sinav-panel/shared';
import { BrandLogo } from './BrandLogo';
import { QuickSearchModal } from './QuickSearchModal';
import { LiquidGlassThemeToggle } from './LiquidGlassThemeToggle';
import { ChangePasswordModal } from './ChangePasswordModal';
import { useAuthStore } from '../store/authStore';
import { useThemeStore } from '../store/themeStore';
import { useSettingsStore } from '../store/settingsStore';

interface SubItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
}

const CORE_DEFINITIONS_ITEMS: SubItem[] = [
  { to: '/bolumler', label: 'Bölümler & Programlar', icon: Building2 },
  { to: '/hocalar', label: 'Öğretim Elemanları', icon: Users },
  { to: '/dersler', label: 'Dersler', icon: BookOpen },
  { to: '/derslikler', label: 'Derslikler', icon: LayoutGrid },
];

const OUTPUT_DOCS_ITEMS: SubItem[] = [
  { to: '/baski', label: 'Baskı Stüdyosu', icon: Printer },
  { to: '/evraklar', label: 'Sınav Evrakları', icon: FileText },
  { to: '/takip', label: 'Evrak & Not Takibi', icon: ClipboardCheck },
  { to: '/ders-programi', label: 'Haftalık Program', icon: FileSpreadsheet },
];

const AVATAR_PALETTE = ['#CCFF00', '#F59E0B', '#6366F1', '#38BDF8', '#10B981', '#EC4899'];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatShortTime(ts: string): string {
  if (!ts) return '';
  const m = ts.match(/\d{2}:\d{2}/);
  return m ? m[0] : ts.slice(0, 10);
}

/** Floating right-side pill tooltip for collapsed icon rail (matches Video 1) */
function RailTooltip({
  label,
  badge,
  children,
}: {
  label: string;
  badge?: string | number;
  children: React.ReactNode;
}) {
  return (
    <div className="relative group/tip flex items-center justify-center">
      {children}
      <div
        role="tooltip"
        className="glass-tooltip pointer-events-none absolute left-[calc(100%+14px)] top-1/2 -translate-y-1/2 z-50 whitespace-nowrap rounded-xl px-3 py-1.5 text-[12px] font-semibold opacity-0 -translate-x-1.5 transition-all duration-200 group-hover/tip:opacity-100 group-hover/tip:translate-x-0 flex items-center gap-1.5"
      >
        <span>{label}</span>
        {badge !== undefined && badge !== '' && (
          <span className="text-[11px] font-bold opacity-60 tabular-nums">{badge}</span>
        )}
      </div>
    </div>
  );
}

export function AppShell() {
  const navigate = useNavigate();
  const location = useLocation();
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
  const conflictsCount = useSettingsStore((s) => s.conflictsCount);
  const warningsCount = useSettingsStore((s) => s.warningsCount);
  const recentLogs = useSettingsStore((s) => s.recentLogs);
  const fetchSettings = useSettingsStore((s) => s.fetchSettings);
  const fetchTerms = useSettingsStore((s) => s.fetchTerms);
  const fetchLiveStatus = useSettingsStore((s) => s.fetchLiveStatus);

  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Video 1 interactions: drill-down activity panel + collapsible tree accordions + profile popover
  const [sidebarView, setSidebarView] = useState<'main' | 'activity'>('main');
  const [openDefs, setOpenDefs] = useState(true);
  const [openDocs, setOpenDocs] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchSettings();
    fetchTerms().then(() => fetchLiveStatus());
  }, [fetchSettings, fetchTerms, fetchLiveStatus]);

  // Refresh live conflict counter when navigating between pages
  useEffect(() => {
    fetchLiveStatus();
    setMobileOpen(false);
  }, [location.pathname, fetchLiveStatus]);

  // Auto-open matching accordion if current route is inside it
  useEffect(() => {
    if (CORE_DEFINITIONS_ITEMS.some((i) => location.pathname.startsWith(i.to))) {
      setOpenDefs(true);
    }
    if (OUTPUT_DOCS_ITEMS.some((i) => location.pathname.startsWith(i.to))) {
      setOpenDocs(true);
    }
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setQuickSearchOpen(false);
        setProfileMenuOpen(false);
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const handleLogout = async () => {
    setProfileMenuOpen(false);
    await logout();
    navigate('/giris', { replace: true });
  };

  const openActivityPanel = () => {
    if (sidebarCollapsed) {
      toggleSidebar();
    }
    setSidebarView('activity');
  };

  const isDefsActive = CORE_DEFINITIONS_ITEMS.some((i) => location.pathname.startsWith(i.to));
  const isDocsActive = OUTPUT_DOCS_ITEMS.some((i) => location.pathname.startsWith(i.to));
  const totalAlerts = conflictsCount + warningsCount;

  const renderSidebarInner = (collapsed: boolean) => (
    <div className="relative flex flex-col h-full select-none">
      {/* Circular Edge Collapse/Expand Chevron Button (Video 1: right edge, white circle + tooltip) */}
      <div className="hidden lg:block absolute -right-3 top-6 z-40 group/edge">
        <button
          type="button"
          onClick={() => {
            if (!collapsed) setSidebarView('main');
            toggleSidebar();
          }}
          aria-label={collapsed ? 'Menüyü Genişlet' : 'Menüyü Daralt'}
          className="w-6 h-6 rounded-full bg-white text-black shadow-[0_4px_14px_rgba(0,0,0,0.28)] border border-black/10 flex items-center justify-center hover:scale-110 active:scale-95 transition-transform cursor-pointer"
        >
          {collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
        </button>
        <div className="glass-tooltip pointer-events-none absolute left-[calc(100%+10px)] top-1/2 -translate-y-1/2 whitespace-nowrap rounded-xl px-2.5 py-1 text-[11px] font-semibold opacity-0 -translate-x-1 transition-all duration-200 group-hover/edge:opacity-100 group-hover/edge:translate-x-0">
          {collapsed ? 'Genişlet' : 'Daralt'}
        </div>
      </div>

      {/* ================= COLLAPSED ICON RAIL (Video 1: 00:00–00:02 & 00:12–00:13) ================= */}
      {collapsed ? (
        <div className="flex flex-col items-center h-full py-4 px-2 gap-2.5">
          {/* Top Brand Logo in Lime Glow Badge */}
          <RailTooltip label={settings?.institution_name || 'Biga MYO'}>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="w-10 h-10 rounded-full bg-[#CCFF00] p-1 flex items-center justify-center shadow-[0_0_20px_rgba(204,255,0,0.35)] hover:scale-105 transition-transform cursor-pointer"
            >
              <BrandLogo variant="mark" size={32} className="rounded-full" />
            </button>
          </RailTooltip>

          {/* Search Icon Circle */}
          <RailTooltip label="Hızlı Arama" badge="Ctrl+K">
            <button
              type="button"
              onClick={() => setQuickSearchOpen(true)}
              className="w-10 h-10 rounded-full glass-input-pill flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:scale-105 transition-all cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>
          </RailTooltip>

          <div className="w-6 h-px bg-[var(--border-hairline)] opacity-70 my-0.5" />

          {/* Main Rail Icons */}
          <div className="flex-1 flex flex-col items-center gap-1.5 overflow-y-auto glass-scrollbar py-0.5">
            {[
              { to: '/', label: 'Genel Bakış', icon: LayoutDashboard, end: true },
              {
                to: '/studyo',
                label: 'Sınav Stüdyosu',
                icon: CalendarClock,
                dot: conflictsCount > 0 || warningsCount > 0,
                badge: conflictsCount > 0 ? conflictsCount : undefined,
              },
              { to: '/gozetmenler', label: 'Gözetmen & Yük', icon: UserCheck },
              { to: '/takvim', label: 'Akademik Takvim', icon: Calendar, dot: terms.length > 0 },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <RailTooltip key={item.to} label={item.label} badge={item.badge}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `relative w-10 h-10 rounded-full flex items-center justify-center transition-all duration-200 ${
                        isActive
                          ? 'glass-pill-active text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10'
                      }`
                    }
                  >
                    <Icon className="w-[18px] h-[18px]" />
                    {item.dot && (
                      <span
                        className={`absolute top-2 right-2 w-2 h-2 rounded-full ring-2 ring-[var(--bg-surface)] ${
                          conflictsCount > 0 && item.to === '/studyo'
                            ? 'bg-[var(--semantic-danger)]'
                            : 'bg-[#CCFF00]'
                        }`}
                      />
                    )}
                  </NavLink>
                </RailTooltip>
              );
            })}

            <div className="w-6 h-px bg-[var(--border-hairline)] opacity-70 my-1" />

            {/* Activity / Alerts Drill-Down Trigger */}
            <RailTooltip
              label="Hareketler & Uyarılar"
              badge={totalAlerts > 0 ? totalAlerts : recentLogs.length}
            >
              <button
                type="button"
                onClick={openActivityPanel}
                className="relative w-10 h-10 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10 transition-all cursor-pointer"
              >
                <Activity className="w-[18px] h-[18px]" />
                {(totalAlerts > 0 || recentLogs.length > 0) && (
                  <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#CCFF00] ring-2 ring-[var(--bg-surface)]" />
                )}
              </button>
            </RailTooltip>

            {/* Definitions & Docs shortcuts */}
            {[
              { to: '/bolumler', label: 'Temel Tanımlar', icon: FolderKanban, active: isDefsActive },
              { to: '/baski', label: 'Baskı & Evrak', icon: Printer, active: isDocsActive },
              { to: '/ayarlar', label: 'Ayarlar', icon: Settings, active: location.pathname === '/ayarlar' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <RailTooltip key={item.to} label={item.label}>
                  <NavLink
                    to={item.to}
                    className={`w-10 h-10 rounded-full flex items-center justify-center transition-all duration-200 ${
                      item.active
                        ? 'glass-pill-active text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-[18px] h-[18px]" />
                  </NavLink>
                </RailTooltip>
              );
            })}
          </div>

          {/* Bottom Night Mode + Avatar */}
          <div className="flex flex-col items-center gap-2 pt-2 border-t border-[var(--border-hairline)]/60 w-full">
            <RailTooltip label={theme === 'dark' ? 'Açık Moda Geç' : 'Gece Modu'}>
              <button
                type="button"
                onClick={() => toggleTheme(true)}
                className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10 transition-all cursor-pointer"
              >
                {theme === 'dark' ? <Sun className="w-[18px] h-[18px] text-[#CCFF00]" /> : <Moon className="w-[18px] h-[18px]" />}
              </button>
            </RailTooltip>

            {user && (
              <RailTooltip label={`${user.full_name} (${ROLE_LABELS[user.role]})`}>
                <button
                  type="button"
                  onClick={() => {
                    toggleSidebar();
                    setProfileMenuOpen(true);
                  }}
                  className="relative w-10 h-10 rounded-full bg-[#111113] text-white border border-white/20 flex items-center justify-center text-[12px] font-bold hover:scale-105 transition-transform cursor-pointer"
                >
                  {getInitials(user.full_name)}
                  <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-[#10B981] ring-2 ring-[var(--bg-surface)]" />
                </button>
              </RailTooltip>
            )}
          </div>
        </div>
      ) : (
        /* ================= EXPANDED GLASS SIDEBAR (Video 1: 00:03–00:11) ================= */
        <div className="relative flex flex-col h-full overflow-hidden rounded-[28px]">
          {/* MAIN MENU VIEW */}
          <div
            className={`flex flex-col h-full p-4 transition-all duration-300 ease-out ${
              sidebarView === 'main'
                ? 'opacity-100 scale-100 blur-0 pointer-events-auto'
                : 'opacity-0 scale-95 blur-md pointer-events-none absolute inset-0'
            }`}
          >
            {/* Brand Header */}
            <div className="flex items-center justify-between gap-2 pb-3.5">
              <button
                type="button"
                onClick={() => navigate('/')}
                className="flex items-center gap-3 text-left min-w-0 cursor-pointer group"
              >
                <div className="w-10 h-10 rounded-2xl bg-[#CCFF00] p-1 flex items-center justify-center shadow-[0_0_18px_rgba(204,255,0,0.3)] shrink-0 group-hover:scale-105 transition-transform">
                  <BrandLogo variant="mark" size={32} className="rounded-xl" />
                </div>
                <div className="min-w-0">
                  <div className="text-[14px] font-bold leading-tight truncate text-[var(--text-primary)]">
                    {settings?.institution_name || 'Biga MYO'}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                    Sınav Planlama Paneli
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="lg:hidden p-1.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Inline Frosted Pill Search Bar */}
            <button
              type="button"
              onClick={() => setQuickSearchOpen(true)}
              className="glass-input-pill w-full h-10 rounded-full px-3.5 mb-4 flex items-center justify-between gap-2 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span>Ara...</span>
              </span>
              <kbd className="px-1.5 py-0.5 text-[10px] font-mono rounded-md bg-black/5 dark:bg-white/10 text-[var(--text-secondary)]">
                Ctrl+K
              </kbd>
            </button>

            {/* Scrollable Navigation Groups */}
            <nav className="flex-1 overflow-y-auto glass-scrollbar space-y-4 pr-0.5">
              {/* ANA MENÜ */}
              <div className="space-y-1">
                <div className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-[0.09em] text-[var(--text-secondary)] opacity-80">
                  ANA MENÜ
                </div>

                {[
                  { to: '/', label: 'Genel Bakış', icon: LayoutDashboard, end: true },
                  {
                    to: '/studyo',
                    label: 'Sınav Stüdyosu',
                    icon: CalendarClock,
                    badge: conflictsCount > 0 ? conflictsCount : undefined,
                    dangerBadge: conflictsCount > 0,
                  },
                  { to: '/gozetmenler', label: 'Gözetmen & Yük', icon: UserCheck },
                  { to: '/takvim', label: 'Akademik Takvim', icon: Calendar, limeDot: terms.length > 0 },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      className={({ isActive }) =>
                        `flex items-center justify-between gap-2.5 rounded-full px-3.5 py-2.5 text-[13px] font-medium transition-all duration-200 ${
                          isActive
                            ? 'glass-pill-active text-[var(--text-primary)] font-semibold'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/8'
                        }`
                      }
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.badge !== undefined && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                            item.dangerBadge
                              ? 'bg-[var(--semantic-danger)] text-white'
                              : 'bg-black/10 dark:bg-white/15 text-[var(--text-primary)]'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                      {item.limeDot && (
                        <span className="w-2 h-2 rounded-full bg-[#CCFF00] shadow-[0_0_8px_#CCFF00]" />
                      )}
                    </NavLink>
                  );
                })}
              </div>

              {/* ÇALIŞMA ALANI */}
              <div className="space-y-1">
                <div className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-[0.09em] text-[var(--text-secondary)] opacity-80">
                  ÇALIŞMA ALANI
                </div>

                {/* Drill-Down Activity & Alerts Item (Video 1: Messages -> Sub-Panel) */}
                <button
                  type="button"
                  onClick={() => setSidebarView('activity')}
                  className="w-full flex items-center justify-between gap-2.5 rounded-full px-3.5 py-2.5 text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/8 transition-all cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Activity className="w-4 h-4 shrink-0" />
                    <span className="truncate">Hareketler & Uyarı</span>
                  </span>
                  <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#CCFF00] text-black text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                    {totalAlerts > 0 ? totalAlerts : recentLogs.length}
                  </span>
                </button>

                {/* Collapsible Tree Accordion 1: Temel Tanımlar (Video 1: Projects tree!) */}
                <div>
                  <button
                    type="button"
                    onClick={() => setOpenDefs((v) => !v)}
                    className={`w-full flex items-center justify-between gap-2 rounded-full px-3.5 py-2.5 text-[13px] font-medium transition-all cursor-pointer ${
                      isDefsActive
                        ? 'text-[var(--text-primary)] font-semibold'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/8'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <FolderKanban className="w-4 h-4 shrink-0" />
                      <span className="truncate">Temel Tanımlar</span>
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-200 ${openDefs ? 'rotate-180' : ''}`}
                    />
                  </button>

                  {openDefs && (
                    <div className="ml-5 pl-3.5 mt-1 mb-1 border-l border-[var(--border-hairline)] space-y-0.5">
                      {CORE_DEFINITIONS_ITEMS.map((sub) => (
                        <NavLink
                          key={sub.to}
                          to={sub.to}
                          className={({ isActive }) =>
                            `flex items-center gap-2.5 rounded-full px-3 py-1.5 text-[12.5px] transition-all ${
                              isActive
                                ? 'glass-pill-active text-[var(--text-primary)] font-semibold'
                                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/6'
                            }`
                          }
                        >
                          {({ isActive }) => (
                            <>
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 transition-colors ${
                                  isActive ? 'bg-[#CCFF00] shadow-[0_0_6px_#CCFF00]' : 'bg-[var(--text-secondary)]/50'
                                }`}
                              />
                              <span className="truncate">{sub.label}</span>
                            </>
                          )}
                        </NavLink>
                      ))}
                    </div>
                  )}
                </div>

                {/* Collapsible Tree Accordion 2: Çıktı & Evrak */}
                <div>
                  <button
                    type="button"
                    onClick={() => setOpenDocs((v) => !v)}
                    className={`w-full flex items-center justify-between gap-2 rounded-full px-3.5 py-2.5 text-[13px] font-medium transition-all cursor-pointer ${
                      isDocsActive
                        ? 'text-[var(--text-primary)] font-semibold'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/8'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Printer className="w-4 h-4 shrink-0" />
                      <span className="truncate">Çıktı & Evrak</span>
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-200 ${openDocs ? 'rotate-180' : ''}`}
                    />
                  </button>

                  {openDocs && (
                    <div className="ml-5 pl-3.5 mt-1 mb-1 border-l border-[var(--border-hairline)] space-y-0.5">
                      {OUTPUT_DOCS_ITEMS.map((sub) => (
                        <NavLink
                          key={sub.to}
                          to={sub.to}
                          className={({ isActive }) =>
                            `flex items-center gap-2.5 rounded-full px-3 py-1.5 text-[12.5px] transition-all ${
                              isActive
                                ? 'glass-pill-active text-[var(--text-primary)] font-semibold'
                                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/6'
                            }`
                          }
                        >
                          {({ isActive }) => (
                            <>
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 transition-colors ${
                                  isActive ? 'bg-[#CCFF00] shadow-[0_0_6px_#CCFF00]' : 'bg-[var(--text-secondary)]/50'
                                }`}
                              />
                              <span className="truncate">{sub.label}</span>
                            </>
                          )}
                        </NavLink>
                      ))}
                    </div>
                  )}
                </div>

                {/* Ayarlar */}
                <NavLink
                  to="/ayarlar"
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 rounded-full px-3.5 py-2.5 text-[13px] font-medium transition-all ${
                      isActive
                        ? 'glass-pill-active text-[var(--text-primary)] font-semibold'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/8'
                    }`
                  }
                >
                  <Settings className="w-4 h-4 shrink-0" />
                  <span className="truncate">Ayarlar</span>
                </NavLink>
              </div>
            </nav>

            {/* Night Mode Row with Video 2 Liquid Glass Solar-Eclipse Toggle */}
            <div className="mt-3 pt-3 border-t border-[var(--border-hairline)]/60 flex items-center justify-between px-2 py-1.5">
              <span className="inline-flex items-center gap-2.5 text-[13px] font-medium text-[var(--text-primary)]">
                {theme === 'dark' ? (
                  <Moon className="w-4 h-4 text-[#CCFF00]" />
                ) : (
                  <Sun className="w-4 h-4 text-[var(--text-secondary)]" />
                )}
                <span>Gece Modu</span>
              </span>
              <LiquidGlassThemeToggle size="sm" syncToServer={true} />
            </div>

            {/* Bottom User Profile Row + Glass Popover (Password Change & Logout) */}
            {user && (
              <div ref={profileRef} className="relative mt-2 pt-2 border-t border-[var(--border-hairline)]/60">
                {profileMenuOpen && (
                  <div className="glass-sidebar absolute bottom-[calc(100%+8px)] left-0 right-0 rounded-2xl p-1.5 z-50 space-y-0.5 shadow-xl">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        setPasswordModalOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                      Şifre Değiştir
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        navigate('/ayarlar');
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <Settings className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                      Kurum Ayarları
                    </button>
                    <div className="h-px bg-[var(--border-hairline)] my-1" />
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[12.5px] font-medium text-[var(--semantic-danger)] hover:bg-[var(--semantic-danger-bg)] transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Çıkış Yap
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((v) => !v)}
                  className="w-full flex items-center justify-between gap-2.5 px-2 py-1.5 rounded-2xl hover:bg-black/5 dark:hover:bg-white/8 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="relative w-9 h-9 rounded-full bg-[#111113] text-white border border-white/15 flex items-center justify-center text-[12px] font-bold shrink-0">
                      {getInitials(user.full_name)}
                      <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-[#10B981] ring-2 ring-[var(--bg-surface)]" />
                    </div>
                    <div className="min-w-0 text-left">
                      <div className="text-[12.5px] font-semibold truncate text-[var(--text-primary)]">
                        {user.title ? `${user.title} ${user.full_name}` : user.full_name}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate">
                        {ROLE_LABELS[user.role]}
                      </div>
                    </div>
                  </div>
                  <ChevronsUpDown className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
                </button>
              </div>
            )}
          </div>

          {/* IN-SIDEBAR DRILL-DOWN ACTIVITY & ALERTS PANEL (Video 1: 00:05–00:07!) */}
          <div
            className={`flex flex-col h-full p-4 transition-all duration-300 ease-out ${
              sidebarView === 'activity'
                ? 'opacity-100 scale-100 blur-0 pointer-events-auto'
                : 'opacity-0 scale-105 blur-md pointer-events-none absolute inset-0'
            }`}
          >
            <div className="flex items-center gap-3 pb-4">
              <button
                type="button"
                onClick={() => setSidebarView('main')}
                aria-label="Ana Menüye Dön"
                className="w-8 h-8 rounded-full glass-input-pill flex items-center justify-center text-[var(--text-primary)] hover:scale-105 transition-transform cursor-pointer shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <div className="text-[15px] font-bold leading-tight truncate">Hareketler & Uyarılar</div>
                <div className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                  {conflictsCount} kritik • {warningsCount} uyarı
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto glass-scrollbar space-y-2 pr-0.5">
              {conflictsCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSidebarView('main');
                    navigate('/studyo');
                  }}
                  className="w-full p-2.5 rounded-2xl bg-[var(--semantic-danger-bg)] border border-[var(--semantic-danger)]/25 flex items-center gap-2.5 text-left hover:brightness-95 transition cursor-pointer"
                >
                  <span className="w-9 h-9 rounded-full bg-[var(--semantic-danger)] text-white flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-4 h-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-bold text-[var(--semantic-danger)]">
                      {conflictsCount} Kritik Çakışma
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] truncate">
                      Sınav Stüdyosu'nda inceleyin
                    </div>
                  </div>
                </button>
              )}

              {recentLogs.length === 0 ? (
                <div className="py-10 text-center text-[12px] text-[var(--text-secondary)]">
                  Henüz kayıtlı hareket yok.
                </div>
              ) : (
                recentLogs.map((log, idx) => {
                  const bg = AVATAR_PALETTE[idx % AVATAR_PALETTE.length];
                  const isLime = bg === '#CCFF00';
                  return (
                    <div
                      key={log.id}
                      className="p-2.5 rounded-2xl hover:bg-black/5 dark:hover:bg-white/8 transition-colors flex items-center gap-2.5"
                    >
                      <span
                        className="w-9 h-9 rounded-full flex items-center justify-center text-[12px] font-bold shrink-0"
                        style={{ backgroundColor: bg, color: isLime ? '#000000' : '#FFFFFF' }}
                      >
                        {getInitials(log.user_name)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[12.5px] font-semibold truncate">{log.user_name}</span>
                          <span className="text-[10px] text-[var(--text-secondary)] tabular-nums shrink-0">
                            {formatShortTime(log.created_at)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1.5 mt-0.5">
                          <span className="text-[11px] text-[var(--text-secondary)] truncate">{log.summary}</span>
                          {idx < 2 && (
                            <span className="w-1.5 h-1.5 rounded-full bg-[#CCFF00] shrink-0" />
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="pt-3 mt-2 border-t border-[var(--border-hairline)]/60 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setSidebarView('main');
                  navigate('/studyo');
                }}
                className="btn-lime w-full h-10 !rounded-full inline-flex items-center justify-center gap-2 text-[13px] shadow-[0_6px_20px_rgba(204,255,0,0.3)] cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-black" />
                Sınav Stüdyosunu Aç
              </button>
              <div className="text-center text-[10px] text-[var(--text-secondary)] opacity-75">
                Sayın Studio • Canlı Senkronizasyon
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="app-shell-root min-h-screen flex bg-[var(--bg-canvas)] text-[var(--text-primary)] relative">
      {/* Desktop Floating Glass Sidebar */}
      <aside
        className={`no-print hidden lg:block sticky top-3 h-[calc(100vh-24px)] m-3 mr-0 shrink-0 glass-sidebar transition-[width,border-radius] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] z-30 ${
          sidebarCollapsed ? 'w-[68px] rounded-[34px]' : 'w-[264px] rounded-[28px]'
        }`}
      >
        {renderSidebarInner(sidebarCollapsed)}
      </aside>

      {/* Mobile Glass Drawer */}
      {mobileOpen && (
        <div
          className="no-print lg:hidden fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex p-3"
          onClick={() => setMobileOpen(false)}
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="glass-sidebar w-[272px] max-w-[85vw] h-full rounded-[28px]"
          >
            {renderSidebarInner(false)}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="no-print h-16 shrink-0 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/80 backdrop-blur-md sticky top-0 z-20 px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Mobile Hamburger */}
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Menüyü Aç"
              className="lg:hidden h-9 w-9 inline-flex items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>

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
              className="hidden sm:flex items-center gap-2 h-9 px-3 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Hızlı Arama...</span>
              <kbd className="ml-2 px-1.5 py-0.5 text-[10px] font-mono rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                Ctrl+K
              </kbd>
            </button>
          </div>

          {/* Right Live Status + Liquid Glass Eclipse Toggle + Print CTA */}
          <div className="flex items-center gap-2.5">
            {/* Live Conflict / Health Counter */}
            <button
              type="button"
              onClick={() => navigate('/studyo')}
              title="Canlı Çakışma & Uyarı Durumu"
              className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-semibold tabular-nums cursor-pointer border transition-colors ${
                conflictsCount > 0
                  ? 'bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)] border-[var(--semantic-danger)]/30'
                  : warningsCount > 0
                    ? 'bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)] border-[var(--semantic-warning)]/30'
                    : 'bg-[var(--semantic-success-bg)] text-[var(--semantic-success)] border-[var(--semantic-success)]/30'
              }`}
            >
              {conflictsCount > 0 || warningsCount > 0 ? (
                <AlertTriangle className="w-3.5 h-3.5" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>
                {conflictsCount > 0
                  ? `${conflictsCount} Çakışma`
                  : warningsCount > 0
                    ? `0 Çakışma • ${warningsCount} Uyarı`
                    : '0 Çakışma'}
              </span>
            </button>

            {/* Video 2: Liquid Glass Solar-Eclipse Theme Toggle */}
            <LiquidGlassThemeToggle size="md" syncToServer={true} />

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
        <main className="app-main-print flex-1 p-5 sm:p-6 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {quickSearchOpen && <QuickSearchModal onClose={() => setQuickSearchOpen(false)} />}
      {passwordModalOpen && <ChangePasswordModal onClose={() => setPasswordModalOpen(false)} />}
    </div>
  );
}
