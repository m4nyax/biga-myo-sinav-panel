import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Check,
  Database,
  Download,
  Eye,
  EyeOff,
  History,
  KeyRound,
  Plus,
  RotateCcw,
  Shield,
  Trash2,
  Upload,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import {
  DOC_THEME_LABELS,
  ROLE_LABELS,
  type DocTheme,
  type LogoMode,
  type Signatory,
  type TrashItemDTO,
  type UserDTO,
} from '@sinav-panel/shared';
import { BrandLogo } from '../components/BrandLogo';
import { LiquidGlassThemeToggle } from '../components/LiquidGlassThemeToggle';
import { useAuthStore } from '../store/authStore';
import { useSettingsStore } from '../store/settingsStore';
import { apiFetch } from '../lib/api';
import { confirmDialog } from '../store/uiStore';

type SettingsTab = 'profile' | 'institution' | 'users' | 'system';

interface SystemUserRow {
  id: number;
  full_name: string;
  title: string | null;
  email_or_username: string;
  role: UserDTO['role'];
  created_at: string;
}

interface AuditLogRow {
  id: number;
  user_name: string;
  action: string;
  entity_type: string;
  summary: string;
  created_at: string;
}

export function SettingsPage() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const settings = useSettingsStore((s) => s.settings);
  const fetchSettings = useSettingsStore((s) => s.fetchSettings);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const uploadCustomLogo = useSettingsStore((s) => s.uploadCustomLogo);

  const isAdmin = user?.role === 'admin';
  const canEditInstitution = user?.role === 'admin' || user?.role === 'department_head';

  const [tab, setTab] = useState<SettingsTab>('profile');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Tab 1: Profile & Password
  const [profileTitle, setProfileTitle] = useState(user?.title || '');
  const [profileName, setProfileName] = useState(user?.full_name || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [savingPass, setSavingPass] = useState(false);

  // Tab 2: Institution & Print Defaults
  const [institutionName, setInstitutionName] = useState('');
  const [universityName, setUniversityName] = useState('');
  const [logoMode, setLogoMode] = useState<LogoMode>('redesigned');
  const [defaultDocTheme, setDefaultDocTheme] = useState<DocTheme>('corporate');
  const [showStudioCredit, setShowStudioCredit] = useState(false);
  const [defaultRulesText, setDefaultRulesText] = useState('');
  const [maxExamsPerDay, setMaxExamsPerDay] = useState(2);
  const [minRestMinutes, setMinRestMinutes] = useState(15);
  const [signatories, setSignatories] = useState<Signatory[]>([]);
  const [savingInst, setSavingInst] = useState(false);

  // Tab 3: Users & Roles (Admin)
  const [users, setUsers] = useState<SystemUserRow[]>([]);
  const [resetTarget, setResetTarget] = useState<SystemUserRow | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');
  const [resettingPass, setResettingPass] = useState(false);

  // Tab 4: Trash, Backups & Audit Logs
  const [trashItems, setTrashItems] = useState<TrashItemDTO[]>([]);
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [backups, setBackups] = useState<Array<{ filename: string; sizeBytes: number; createdAt: string }>>([]);
  const [logSearch, setLogSearch] = useState('');
  const [backingUp, setBackingUp] = useState(false);
  const [restoringJson, setRestoringJson] = useState(false);

  const notify = (msg: string) => {
    setErrorMsg(null);
    setSavedMsg(msg);
    setTimeout(() => setSavedMsg(null), 4000);
  };

  const fail = (err: unknown, fallback: string) => {
    setSavedMsg(null);
    setErrorMsg(err instanceof Error ? err.message : fallback);
  };

  const loadAdminData = useCallback(async () => {
    if (canEditInstitution) {
      apiFetch<{ items: TrashItemDTO[] }>('/api/system/trash')
        .then((r) => setTrashItems(r.items))
        .catch(() => {});
      apiFetch<{ logs: AuditLogRow[] }>('/api/system/audit-logs')
        .then((r) => setLogs(r.logs))
        .catch(() => {});
    }
    if (isAdmin) {
      apiFetch<{ users: SystemUserRow[] }>('/api/system/users')
        .then((r) => setUsers(r.users))
        .catch(() => {});
      apiFetch<{ backups: Array<{ filename: string; sizeBytes: number; createdAt: string }> }>('/api/system/backups')
        .then((r) => setBackups(r.backups))
        .catch(() => {});
    }
  }, [canEditInstitution, isAdmin]);

  useEffect(() => {
    fetchSettings();
    loadAdminData();
  }, [fetchSettings, loadAdminData]);

  useEffect(() => {
    if (user) {
      setProfileTitle(user.title || '');
      setProfileName(user.full_name || '');
    }
  }, [user]);

  useEffect(() => {
    if (settings) {
      setInstitutionName(settings.institution_name);
      setUniversityName(settings.university_name);
      setLogoMode(settings.logo_mode);
      setDefaultDocTheme(settings.default_doc_theme);
      setShowStudioCredit(settings.show_studio_credit_in_docs);
      setDefaultRulesText(settings.default_rules_text || '');
      setMaxExamsPerDay(settings.max_exams_per_day_soft ?? 2);
      setMinRestMinutes(settings.min_rest_minutes ?? 15);
      setSignatories(settings.signatories || []);
    }
  }, [settings]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await apiFetch<{ user: UserDTO }>('/api/auth/me/preferences', {
        method: 'PATCH',
        body: JSON.stringify({
          full_name: profileName.trim(),
          title: profileTitle.trim() || null,
        }),
      });
      setUser(res.user);
      notify('Profil bilgileriniz güncellendi.');
    } catch (err) {
      fail(err, 'Profil güncellenemedi.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      setErrorMsg('Yeni şifre en az 6 karakter olmalıdır.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Yeni şifre ve tekrar alanı eşleşmiyor.');
      return;
    }
    setSavingPass(true);
    try {
      const res = await apiFetch<{ message?: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      notify(res.message || 'Şifreniz başarıyla güncellendi.');
    } catch (err) {
      fail(err, 'Şifre değiştirilemedi.');
    } finally {
      setSavingPass(false);
    }
  };

  const handleSaveInstitution = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingInst(true);
    try {
      await updateSettings({
        institution_name: institutionName,
        university_name: universityName,
        logo_mode: logoMode,
        default_doc_theme: defaultDocTheme,
        show_studio_credit_in_docs: showStudioCredit,
        default_rules_text: defaultRulesText,
        max_exams_per_day_soft: maxExamsPerDay,
        min_rest_minutes: minRestMinutes,
        signatories: signatories.filter((s) => s.role.trim() && s.name.trim()),
      });
      notify('Kurum ve belge ayarları kaydedildi.');
    } catch (err) {
      fail(err, 'Kurum ayarları kaydedilemedi.');
    } finally {
      setSavingInst(false);
    }
  };

  const handleLogoUpload = (slot: 'light' | 'dark' | 'print', file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        try {
          await uploadCustomLogo(slot, reader.result);
          notify(`Özel ${slot} logosu güncellendi.`);
        } catch (err) {
          fail(err, 'Logo yüklenemedi.');
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleChangeRole = async (userId: number, role: string) => {
    try {
      await apiFetch(`/api/system/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      notify('Kullanıcı rolü güncellendi.');
      await loadAdminData();
    } catch (err) {
      fail(err, 'Rol güncellenemedi.');
    }
  };

  const handleAdminResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || resetPasswordVal.length < 6) {
      setErrorMsg('Yeni şifre en az 6 karakter olmalıdır.');
      return;
    }
    setResettingPass(true);
    try {
      await apiFetch(`/api/system/users/${resetTarget.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ new_password: resetPasswordVal }),
      });
      notify(`${resetTarget.full_name} kullanıcısının şifresi sıfırlandı.`);
      setResetTarget(null);
      setResetPasswordVal('');
      await loadAdminData();
    } catch (err) {
      fail(err, 'Şifre sıfırlanamadı.');
    } finally {
      setResettingPass(false);
    }
  };

  const handleRestoreTrash = async (item: TrashItemDTO) => {
    try {
      await apiFetch('/api/system/trash/restore', {
        method: 'POST',
        body: JSON.stringify({ entity_type: item.entity_type, id: item.id }),
      });
      notify(`"${item.title}" geri yüklendi.`);
      await loadAdminData();
    } catch (err) {
      fail(err, 'Kayıt geri yüklenemedi.');
    }
  };

  const handleSqliteBackup = async () => {
    setBackingUp(true);
    try {
      const res = await apiFetch<{ filename: string; sizeBytes: number }>('/api/system/backup/sqlite', {
        method: 'POST',
      });
      notify(`SQLite yedeği alındı: ${res.filename} (${Math.round(res.sizeBytes / 1024)} KB)`);
      await loadAdminData();
    } catch (err) {
      fail(err, 'Yedek alınamadı.');
    } finally {
      setBackingUp(false);
    }
  };

  const handleJsonRestore = async (file: File | undefined) => {
    if (!file) return;
    const ok = await confirmDialog({
      title: 'JSON Yedeğinden Geri Yükle',
      message:
        'Bu işlem mevcut dönem, ders, salon, hoca ve sınav tablolarının üzerine seçilen JSON yedeğini yazacaktır. Devam edilsin mi?',
      confirmLabel: 'Geri Yükle',
      danger: true,
    });
    if (!ok) return;
    setRestoringJson(true);
    try {
      const parsed = JSON.parse(await file.text());
      const res = await apiFetch<{ restoredRows: number }>('/api/system/backup/json/restore', {
        method: 'POST',
        body: JSON.stringify(parsed),
      });
      notify(`JSON yedeği geri yüklendi (${res.restoredRows} satır).`);
      await Promise.all([fetchSettings(), loadAdminData()]);
    } catch (err) {
      fail(err, 'JSON yedeği geri yüklenemedi.');
    } finally {
      setRestoringJson(false);
    }
  };

  const filteredLogs = logSearch.trim()
    ? logs.filter((l) =>
        `${l.user_name} ${l.action} ${l.summary}`
          .toLocaleLowerCase('tr-TR')
          .includes(logSearch.toLocaleLowerCase('tr-TR'))
      )
    : logs;

  const tabs: Array<{ id: SettingsTab; label: string; icon: typeof UserIcon; visible: boolean }> = [
    { id: 'profile', label: 'Profil & Güvenlik', icon: UserIcon, visible: true },
    { id: 'institution', label: 'Kurum & Belge', icon: Building2, visible: canEditInstitution },
    { id: 'users', label: `Kullanıcılar (${users.length})`, icon: Users, visible: isAdmin },
    { id: 'system', label: 'Yedekleme & Kayıtlar', icon: Database, visible: canEditInstitution },
  ];

  return (
    <div className="space-y-5">
      {/* Page Header + Segmented Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight">Ayarlar</h1>
          <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
            Hesap güvenliği, kurum kimliği, belge varsayılanları, kullanıcı rolleri ve sistem yedekleri.
          </p>
        </div>

        <div className="inline-flex flex-wrap p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] gap-1">
          {tabs
            .filter((t) => t.visible)
            .map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id);
                    setErrorMsg(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    tab === t.id
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
        </div>
      </div>

      {savedMsg && (
        <div className="p-3 rounded-xl text-[13px] bg-[var(--semantic-success-bg)] text-[var(--semantic-success)] flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          {savedMsg}
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-xl text-[13px] bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]">
          {errorMsg}
        </div>
      )}

      {/* ==================== TAB 1: PROFILE & SECURITY ==================== */}
      {tab === 'profile' && user && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Profile Info */}
          <form onSubmit={handleSaveProfile} className="surface-card p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-hairline)]">
              <div className="flex items-center gap-2.5">
                <UserIcon className="w-4 h-4 text-[var(--text-secondary)]" />
                <h2 className="text-[15px] font-bold">Profil Bilgilerim</h2>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#CCFF00] text-black">
                {ROLE_LABELS[user.role]}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Unvan</label>
                <input
                  value={profileTitle}
                  onChange={(e) => setProfileTitle(e.target.value)}
                  placeholder="Öğr. Gör."
                  className="input-field w-full h-10 px-3 text-[13px]"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Ad Soyad *</label>
                <input
                  required
                  minLength={2}
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="input-field w-full h-10 px-3 text-[13px]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                Kullanıcı Adı / E-posta
              </label>
              <input
                disabled
                value={user.email_or_username}
                className="input-field w-full h-10 px-3 text-[13px] opacity-65 cursor-not-allowed"
              />
            </div>

            <div className="pt-2 border-t border-[var(--border-hairline)] flex items-center justify-between">
              <div>
                <div className="text-[13px] font-semibold">Tema Görünümü</div>
                <div className="text-[11px] text-[var(--text-secondary)]">Açık Mod veya OLED Koyu Mod</div>
              </div>
              <LiquidGlassThemeToggle size="md" syncToServer={true} />
            </div>

            <div className="pt-1">
              <button
                type="submit"
                disabled={savingProfile}
                className="btn-lime h-9 px-5 text-[13px] cursor-pointer"
              >
                {savingProfile ? 'Kaydediliyor...' : 'Profili Güncelle'}
              </button>
            </div>
          </form>

          {/* Inline Password Change */}
          <form onSubmit={handleChangePassword} className="surface-card p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-hairline)]">
              <div className="flex items-center gap-2.5">
                <KeyRound className="w-4 h-4 text-[var(--text-secondary)]" />
                <div>
                  <h2 className="text-[15px] font-bold">Şifre Değiştir</h2>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Şifrenizi güncellediğinizde diğer cihazlardaki oturumlar sonlandırılır.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="p-1.5 rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                title={showPass ? 'Şifreleri Gizle' : 'Şifreleri Göster'}
              >
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                Mevcut Şifre *
              </label>
              <input
                type={showPass ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="••••••••"
                className="input-field w-full h-10 px-3 text-[13px]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                  Yeni Şifre (en az 6 karakter) *
                </label>
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  className="input-field w-full h-10 px-3 text-[13px]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                  Yeni Şifre (Tekrar) *
                </label>
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="input-field w-full h-10 px-3 text-[13px]"
                />
              </div>
            </div>

            <div className="pt-1">
              <button
                type="submit"
                disabled={savingPass}
                className="btn-lime h-9 px-5 text-[13px] cursor-pointer"
              >
                {savingPass ? 'Güncelleniyor...' : 'Şifreyi Güncelle'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== TAB 2: INSTITUTION & DOCUMENT DEFAULTS ==================== */}
      {tab === 'institution' && canEditInstitution && (
        <form onSubmit={handleSaveInstitution} className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Institution Identity & Rules */}
            <div className="lg:col-span-7 surface-card p-5 space-y-4">
              <h2 className="text-[15px] font-bold pb-2 border-b border-[var(--border-hairline)]">
                Kurum Kimliği & Planlama Eşikleri
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                    Yüksekokul / Birim Adı
                  </label>
                  <input
                    value={institutionName}
                    onChange={(e) => setInstitutionName(e.target.value)}
                    className="input-field w-full h-9 px-3 text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                    Üniversite Adı
                  </label>
                  <input
                    value={universityName}
                    onChange={(e) => setUniversityName(e.target.value)}
                    className="input-field w-full h-9 px-3 text-[13px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                    Varsayılan Belge Teması
                  </label>
                  <select
                    value={defaultDocTheme}
                    onChange={(e) => setDefaultDocTheme(e.target.value as DocTheme)}
                    className="input-field w-full h-9 px-2.5 text-[12.5px]"
                  >
                    {(Object.keys(DOC_THEME_LABELS) as DocTheme[]).map((k) => (
                      <option key={k} value={k}>
                        {DOC_THEME_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                    Günlük Maks. Sınav (Uyarı)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={6}
                    value={maxExamsPerDay}
                    onChange={(e) => setMaxExamsPerDay(Number(e.target.value))}
                    className="input-field w-full h-9 px-3 text-[13px] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                    Min. Mola Süresi (dk)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={minRestMinutes}
                    onChange={(e) => setMinRestMinutes(Number(e.target.value))}
                    className="input-field w-full h-9 px-3 text-[13px] tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                  Varsayılan Sınav Kuralları (PDF & QR Portalı)
                </label>
                <textarea
                  rows={4}
                  value={defaultRulesText}
                  onChange={(e) => setDefaultRulesText(e.target.value)}
                  className="input-field w-full p-3 text-[12.5px]"
                />
              </div>

              <label className="flex items-center gap-2 text-[12.5px] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showStudioCredit}
                  onChange={(e) => setShowStudioCredit(e.target.checked)}
                />
                <span>PDF çıktılarında alt köşede Sayın Studio imzasını göster</span>
              </label>
            </div>

            {/* Compact Logo & Branding Control */}
            <div className="lg:col-span-5 surface-card p-5 space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-[var(--border-hairline)]">
                <h2 className="text-[15px] font-bold">Kurum Logosu</h2>
                <BrandLogo variant="auto" size={38} overrideLogoMode={logoMode} />
              </div>

              <div className="grid grid-cols-2 p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
                <button
                  type="button"
                  onClick={() => setLogoMode('redesigned')}
                  className={`py-1.5 rounded-md text-[12px] font-semibold cursor-pointer ${
                    logoMode === 'redesigned'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Modern Logo
                </button>
                <button
                  type="button"
                  onClick={() => setLogoMode('original')}
                  className={`py-1.5 rounded-md text-[12px] font-semibold cursor-pointer ${
                    logoMode === 'original'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Orijinal Arma
                </button>
              </div>

              {isAdmin && (
                <div className="space-y-2 pt-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Özel Logo Yükle (PNG / JPG / WebP)
                  </div>
                  {(['light', 'dark', 'print'] as const).map((slot) => {
                    const labels = {
                      light: 'Açık Mod Logosu',
                      dark: 'Koyu Mod Logosu',
                      print: 'Baskı / PDF Logosu',
                    };
                    const hasCustom =
                      slot === 'light'
                        ? Boolean(settings?.custom_logo_light)
                        : slot === 'dark'
                          ? Boolean(settings?.custom_logo_dark)
                          : Boolean(settings?.custom_logo_print);

                    return (
                      <div
                        key={slot}
                        className="px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/50 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-[12px] font-semibold">{labels[slot]}</div>
                          <div className="text-[10.5px] text-[var(--text-secondary)]">
                            {hasCustom ? 'Özel görsel aktif' : 'Varsayılan'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <label className="px-2.5 py-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer hover:bg-[var(--bg-subtle)]">
                            <Upload className="w-3 h-3" />
                            Seç
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              className="hidden"
                              onChange={(e) => handleLogoUpload(slot, e.target.files?.[0])}
                            />
                          </label>
                          {hasCustom && (
                            <button
                              type="button"
                              onClick={() => uploadCustomLogo(slot, null)}
                              title="Varsayılana Sıfırla"
                              className="p-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--semantic-danger)] cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Signatories Editor */}
          <div className="surface-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-[15px] font-bold">Resmi Belge İmza Bloğu</h2>
                <p className="text-[12px] text-[var(--text-secondary)]">
                  Baskı Stüdyosu ve görevlendirme yazılarının altında yer alan imza sütunları.
                </p>
              </div>
              {signatories.length < 6 && (
                <button
                  type="button"
                  onClick={() => setSignatories((s) => [...s, { role: 'Onay', title: 'Unvan', name: 'Ad Soyad' }])}
                  className="h-8 px-3 rounded-lg border border-[var(--border-hairline)] text-[12px] font-medium inline-flex items-center gap-1 hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  İmzacı Ekle
                </button>
              )}
            </div>

            <div className="space-y-2">
              {signatories.map((sig, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-10 gap-2 items-center">
                  <input
                    value={sig.role}
                    onChange={(e) =>
                      setSignatories((s) => s.map((item, i) => (i === idx ? { ...item, role: e.target.value } : item)))
                    }
                    placeholder="Görev (Hazırlayan)"
                    className="input-field sm:col-span-3 h-9 px-2.5 text-[12px]"
                  />
                  <input
                    value={sig.title}
                    onChange={(e) =>
                      setSignatories((s) => s.map((item, i) => (i === idx ? { ...item, title: e.target.value } : item)))
                    }
                    placeholder="Unvan (Öğr. Gör.)"
                    className="input-field sm:col-span-3 h-9 px-2.5 text-[12px]"
                  />
                  <input
                    value={sig.name}
                    onChange={(e) =>
                      setSignatories((s) => s.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item)))
                    }
                    placeholder="Ad Soyad"
                    className="input-field sm:col-span-3 h-9 px-2.5 text-[12px]"
                  />
                  <button
                    type="button"
                    onClick={() => setSignatories((s) => s.filter((_, i) => i !== idx))}
                    className="h-9 px-2 rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--semantic-danger)] inline-flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="pt-2">
              <button type="submit" disabled={savingInst} className="btn-lime h-10 px-5 text-[13px] cursor-pointer">
                {savingInst ? 'Kaydediliyor...' : 'Kurum Ayarlarını Kaydet'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* ==================== TAB 3: USERS & ROLES (ADMIN) ==================== */}
      {tab === 'users' && isAdmin && (
        <div className="surface-card overflow-x-auto">
          <div className="p-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[var(--text-secondary)]" />
              <h2 className="text-[15px] font-bold">Kullanıcılar ve Yetki Rolleri ({users.length})</h2>
            </div>
          </div>
          <table className="w-full text-left border-collapse text-[13px]">
            <thead className="bg-[var(--bg-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
              <tr>
                <th className="px-4 py-2.5 border-b border-[var(--border-hairline)]">Kullanıcı</th>
                <th className="px-4 py-2.5 border-b border-[var(--border-hairline)]">E-posta / Kullanıcı Adı</th>
                <th className="px-4 py-2.5 border-b border-[var(--border-hairline)]">Rol</th>
                <th className="px-4 py-2.5 border-b border-[var(--border-hairline)] text-right">Güvenlik</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-[var(--bg-subtle)]/40">
                  <td className="px-4 py-3 font-semibold">
                    {u.title ? `${u.title} ` : ''}
                    {u.full_name}
                    {u.id === user?.id && (
                      <span className="ml-2 px-1.5 py-0.5 rounded text-[10px] bg-[#CCFF00] text-black font-bold">
                        Siz
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[12px] text-[var(--text-secondary)] font-mono">
                    {u.email_or_username}
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={u.role}
                      onChange={(e) => handleChangeRole(u.id, e.target.value)}
                      className="input-field h-8 px-2.5 text-[12px]"
                    >
                      <option value="admin">Yönetici</option>
                      <option value="department_head">Bölüm Başkanı</option>
                      <option value="instructor">Öğretim Elemanı</option>
                      <option value="viewer">İzleyici</option>
                    </select>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setResetTarget(u);
                        setResetPasswordVal('');
                      }}
                      className="h-8 px-3 rounded-lg border border-[var(--border-hairline)] text-[12px] font-medium inline-flex items-center gap-1.5 hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      Şifre Sıfırla
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ==================== TAB 4: BACKUP, TRASH & AUDIT LOGS ==================== */}
      {tab === 'system' && canEditInstitution && (
        <div className="space-y-5">
          {isAdmin && (
            <div className="surface-card p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center justify-center shrink-0">
                    <Database className="w-5 h-5 text-[var(--text-secondary)]" />
                  </span>
                  <div>
                    <h2 className="text-[15px] font-bold">Veritabanı Yedekleme & Geri Yükleme</h2>
                    <p className="text-[12px] text-[var(--text-secondary)]">
                      JSON indirip geri yükleyin veya sunucudaki çevrimiçi SQLite (.db) yedeklerini yönetin.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <a
                    href="/api/system/backup/json"
                    className="h-9 px-3 rounded-lg border border-[var(--border-hairline)] text-[12px] font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--bg-subtle)]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    JSON İndir
                  </a>
                  <label className="h-9 px-3 rounded-lg border border-[var(--border-hairline)] text-[12px] font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--bg-subtle)] cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {restoringJson ? 'Yükleniyor...' : 'JSON Geri Yükle'}
                    <input
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={(e) => {
                        handleJsonRestore(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={backingUp}
                    onClick={handleSqliteBackup}
                    className="btn-lime h-9 px-3.5 text-[12px] cursor-pointer"
                  >
                    {backingUp ? 'Yedekleniyor...' : 'Anlık SQLite Yedek Al'}
                  </button>
                </div>
              </div>

              {backups.length > 0 && (
                <div className="border-t border-[var(--border-hairline)] pt-3 space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Sunucudaki SQLite Yedekleri ({backups.length})
                  </div>
                  <div className="divide-y divide-[var(--border-hairline)] max-h-44 overflow-y-auto text-[12px]">
                    {backups.map((b) => (
                      <div key={b.filename} className="py-1.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-mono font-medium truncate block">{b.filename}</span>
                          <span className="text-[10.5px] text-[var(--text-secondary)] tabular-nums">
                            {Math.max(1, Math.round(b.sizeBytes / 1024))} KB • {b.createdAt.slice(0, 19).replace('T', ' ')}
                          </span>
                        </div>
                        <a
                          href={`/api/system/backups/${encodeURIComponent(b.filename)}/download`}
                          className="h-7 px-2.5 rounded-lg border border-[var(--border-hairline)] text-[11px] inline-flex items-center gap-1 hover:bg-[var(--bg-subtle)] shrink-0"
                        >
                          <Download className="w-3 h-3" />
                          İndir
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Trash Recovery */}
            <div className="surface-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Trash2 className="w-4 h-4 text-[var(--text-secondary)]" />
                  <h2 className="text-[15px] font-bold">Çöp Kutusu</h2>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums bg-[var(--bg-subtle)]">
                  {trashItems.length} öğe
                </span>
              </div>

              {trashItems.length === 0 ? (
                <div className="py-8 text-center text-[12px] text-[var(--text-secondary)] border-t border-[var(--border-hairline)]">
                  Silinen kayıt bulunmuyor.
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)] max-h-80 overflow-y-auto">
                  {trashItems.map((item) => (
                    <div
                      key={`${item.entity_type}-${item.id}`}
                      className="py-2.5 flex items-center justify-between gap-2 text-[12.5px]"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                            {item.entity_label}
                          </span>
                          <span className="font-medium truncate">{item.title}</span>
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 tabular-nums">
                          Silinme: {item.deleted_at}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRestoreTrash(item)}
                        className="h-7 px-2.5 rounded-lg border border-[var(--border-hairline)] text-[11px] font-medium inline-flex items-center gap-1 hover:bg-[var(--bg-subtle)] shrink-0 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Geri Yükle
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Searchable Audit Logs */}
            <div className="surface-card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-[var(--text-secondary)]" />
                  <h2 className="text-[15px] font-bold">Denetim Kayıtları ({filteredLogs.length})</h2>
                </div>
                <input
                  type="text"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="İşlem veya kişi ara..."
                  className="input-field h-8 px-2.5 text-[11.5px] w-44"
                />
              </div>

              <div className="divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)] max-h-80 overflow-y-auto text-[12px]">
                {filteredLogs.length === 0 ? (
                  <div className="py-8 text-center text-[var(--text-secondary)]">Kayıt bulunamadı.</div>
                ) : (
                  filteredLogs.map((l) => (
                    <div key={l.id} className="py-2 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] font-semibold">
                          {l.action}
                        </span>
                        <span className="text-[10.5px] text-[var(--text-secondary)] tabular-nums">
                          {l.user_name} • {l.created_at}
                        </span>
                      </div>
                      <div className="text-[12px] text-[var(--text-primary)]">{l.summary}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Admin Password Reset Modal (replaces browser prompt) */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setResetTarget(null)}
        >
          <form
            onSubmit={handleAdminResetPassword}
            onClick={(e) => e.stopPropagation()}
            className="surface-card w-full max-w-sm p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-bold">Şifre Sıfırla</h3>
              <button type="button" onClick={() => setResetTarget(null)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[12px] text-[var(--text-secondary)]">
              <strong>{resetTarget.full_name}</strong> ({resetTarget.email_or_username}) için yeni şifre belirleyin.
            </p>
            <input
              type="password"
              required
              minLength={6}
              value={resetPasswordVal}
              onChange={(e) => setResetPasswordVal(e.target.value)}
              placeholder="Yeni şifre (en az 6 karakter)"
              className="input-field w-full h-10 px-3 text-[13px]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="h-9 px-3.5 rounded-lg border border-[var(--border-hairline)] text-[12.5px] cursor-pointer"
              >
                İptal
              </button>
              <button type="submit" disabled={resettingPass} className="btn-lime h-9 px-4 text-[12.5px] cursor-pointer">
                {resettingPass ? 'Sıfırlanıyor...' : 'Şifreyi Sıfırla'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
