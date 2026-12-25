import { useCallback, useEffect, useState } from 'react';
import { Check, KeyRound, Plus, RotateCcw, Trash2, Upload } from 'lucide-react';
import {
  DOC_THEME_LABELS,
  type DocTheme,
  type LogoMode,
  type Signatory,
  type TrashItemDTO,
} from '@sinav-panel/shared';
import { BrandLogo, type BrandLogoVariant } from '../components/BrandLogo';
import { ChangePasswordModal } from '../components/ChangePasswordModal';
import { useSettingsStore } from '../store/settingsStore';
import { apiFetch } from '../lib/api';

const LOGO_GALLERY: Array<{
  variant: BrandLogoVariant;
  file: string;
  label: string;
  darkPreview?: boolean;
}> = [
  { variant: 'light', file: 'biga-myo-light.png', label: 'Açık Mod & Odak PDF' },
  { variant: 'dark', file: 'biga-myo-dark.png', label: 'OLED Koyu & Giriş', darkPreview: true },
  { variant: 'print-official', file: 'biga-myo-print-official.png', label: 'Resmi Kurumsal PDF' },
  { variant: 'print-mono', file: 'biga-myo-print-mono.png', label: 'Ekonomik Siyah-Beyaz' },
  { variant: 'mark', file: 'favicon.png', label: 'Favicon & Dar Menü', darkPreview: true },
  { variant: 'original', file: 'biga-myo-original.jpg', label: 'Orijinal Kurum Arması' },
];

export function SettingsPage() {
  const settings = useSettingsStore((s) => s.settings);
  const fetchSettings = useSettingsStore((s) => s.fetchSettings);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const uploadCustomLogo = useSettingsStore((s) => s.uploadCustomLogo);

  const [institutionName, setInstitutionName] = useState('');
  const [universityName, setUniversityName] = useState('');
  const [logoMode, setLogoMode] = useState<LogoMode>('redesigned');
  const [defaultDocTheme, setDefaultDocTheme] = useState<DocTheme>('corporate');
  const [showStudioCredit, setShowStudioCredit] = useState(false);
  const [defaultRulesText, setDefaultRulesText] = useState('');
  const [maxExamsPerDay, setMaxExamsPerDay] = useState(2);
  const [minRestMinutes, setMinRestMinutes] = useState(15);
  const [signatories, setSignatories] = useState<Signatory[]>([]);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  const [trashItems, setTrashItems] = useState<TrashItemDTO[]>([]);

  const loadTrash = useCallback(async () => {
    try {
      const res = await apiFetch<{ items: TrashItemDTO[] }>('/api/system/trash');
      setTrashItems(res.items);
    } catch {
      // ignore if viewer/instructor
    }
  }, []);

  useEffect(() => {
    fetchSettings();
    loadTrash();
  }, [fetchSettings, loadTrash]);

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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setErrorMsg(null);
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
      setSavedMsg('Kurum ve marka ayarları kaydedildi.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ayarlar kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  };

  const handleFileUpload = (slot: 'light' | 'dark' | 'print', file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        try {
          await uploadCustomLogo(slot, reader.result);
          setSavedMsg(`Özel ${slot} logosu güncellendi.`);
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Logo yüklenemedi.');
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRestore = async (item: TrashItemDTO) => {
    setErrorMsg(null);
    try {
      await apiFetch('/api/system/trash/restore', {
        method: 'POST',
        body: JSON.stringify({ entity_type: item.entity_type, id: item.id }),
      });
      setSavedMsg(`"${item.title}" çöp kutusundan geri yüklendi.`);
      await loadTrash();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Kayıt geri yüklenemedi.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[22px] font-bold tracking-tight">Kurum, Marka & Sistem Ayarları</h1>
        <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
          6 logo varlığı, kurum kimliği, varsayılan belge teması ve çöp kutusu geri yükleme.
        </p>
      </div>

      {savedMsg && (
        <div className="p-3 rounded-lg text-[13px] bg-[var(--semantic-success-bg)] text-[var(--semantic-success)] flex items-center gap-2">
          <Check className="w-4 h-4" />
          {savedMsg}
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-lg text-[13px] bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]">
          {errorMsg}
        </div>
      )}

      {/* Account & Password Security Card (All authenticated users) */}
      <div className="surface-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-[#CCFF00] text-black flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5" />
          </span>
          <div>
            <h2 className="text-[15px] font-bold">Hesap & Şifre Güvenliği</h2>
            <p className="text-[12px] text-[var(--text-secondary)]">
              Hesap şifrenizi istediğiniz zaman güncelleyebilirsiniz; diğer cihazlardaki oturumlar otomatik kapatılır.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setPasswordModalOpen(true)}
          className="btn-lime h-9 px-4 text-[13px] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <KeyRound className="w-4 h-4 text-black" />
          Şifremi Değiştir
        </button>
      </div>

      {/* 6-Logo Preview Gallery */}
      <div className="surface-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-bold">Logo Varlık Galerisi (6/6)</h2>
            <p className="text-[12px] text-[var(--text-secondary)]">
              Arayüz ve baskı şablonlarında kullanılan tüm merkezi logo varyantları.
            </p>
          </div>

          <div className="inline-flex p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={() => setLogoMode('redesigned')}
              className={`px-3 py-1.5 rounded-md text-[12px] font-semibold cursor-pointer ${
                logoMode === 'redesigned'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Yeniden Tasarlanan
            </button>
            <button
              type="button"
              onClick={() => setLogoMode('original')}
              className={`px-3 py-1.5 rounded-md text-[12px] font-semibold cursor-pointer ${
                logoMode === 'original'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Orijinal Kurum Logosu
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {LOGO_GALLERY.map((item) => (
            <div
              key={item.file}
              className="rounded-lg border border-[var(--border-hairline)] overflow-hidden flex flex-col"
            >
              <div
                className={`h-28 flex items-center justify-center p-3 ${
                  item.darkPreview ? 'bg-[#070708]' : 'bg-white'
                }`}
              >
                <BrandLogo
                  variant={item.variant}
                  size={72}
                  overrideLogoMode={item.variant === 'original' ? 'original' : 'redesigned'}
                />
              </div>
              <div className="p-2.5 bg-[var(--bg-surface)] border-t border-[var(--border-hairline)]">
                <div className="text-[12px] font-semibold truncate">{item.label}</div>
                <div className="text-[10px] font-mono text-[var(--text-secondary)] truncate">
                  {item.file}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Custom Logo Upload Slots */}
        <div className="pt-3 border-t border-[var(--border-hairline)] grid grid-cols-1 md:grid-cols-3 gap-3">
          {(['light', 'dark', 'print'] as const).map((slot) => {
            const labels = {
              light: 'Özel Açık Mod Logosu',
              dark: 'Özel Koyu Mod Logosu',
              print: 'Özel Baskı / PDF Logosu',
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
                className="p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/50 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-[12px] font-semibold">{labels[slot]}</div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {hasCustom ? 'Özel görsel aktif' : 'Varsayılan kullanılıyor'}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <label className="px-2.5 py-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer hover:bg-[var(--bg-subtle)]">
                    <Upload className="w-3.5 h-3.5" />
                    Yükle
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => handleFileUpload(slot, e.target.files?.[0])}
                    />
                  </label>
                  {hasCustom && (
                    <button
                      type="button"
                      onClick={() => uploadCustomLogo(slot, null)}
                      title="Varsayılana Sıfırla"
                      className="p-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--semantic-danger)] cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* General Institution & Document Theme Form */}
      <form onSubmit={handleSave} className="surface-card p-5 space-y-4">
        <h2 className="text-[15px] font-bold">Kurum Bilgileri & Belge Varsayılanları</h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
              Kurum Başlığı
            </label>
            <input
              type="text"
              value={institutionName}
              onChange={(e) => setInstitutionName(e.target.value)}
              className="input-field w-full h-10 px-3 text-[13px]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
              Üniversite Adı
            </label>
            <input
              type="text"
              value={universityName}
              onChange={(e) => setUniversityName(e.target.value)}
              className="input-field w-full h-10 px-3 text-[13px]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
          <div>
            <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
              Varsayılan Belge / PDF Teması
            </label>
            <select
              value={defaultDocTheme}
              onChange={(e) => setDefaultDocTheme(e.target.value as DocTheme)}
              className="input-field w-full h-10 px-3 text-[13px]"
            >
              {(Object.keys(DOC_THEME_LABELS) as DocTheme[]).map((k) => (
                <option key={k} value={k}>
                  {DOC_THEME_LABELS[k]}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center gap-2.5 pt-5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showStudioCredit}
              onChange={(e) => setShowStudioCredit(e.target.checked)}
              className="w-4 h-4 rounded"
            />
            <span className="text-[13px]">
              Resmi PDF çıktılarında alt köşede <span className="font-medium">Sayın Studio</span> imzasını göster
            </span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
              Sınıf Başına Günlük Önerilen Maks. Sınav (Uyarı Eşiği)
            </label>
            <input
              type="number"
              min={1}
              max={6}
              value={maxExamsPerDay}
              onChange={(e) => setMaxExamsPerDay(Number(e.target.value))}
              className="input-field w-full h-10 px-3 text-[13px] tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
              Ardışık Sınavlar Arası Minimum Mola (dk)
            </label>
            <input
              type="number"
              min={0}
              max={120}
              value={minRestMinutes}
              onChange={(e) => setMinRestMinutes(Number(e.target.value))}
              className="input-field w-full h-10 px-3 text-[13px] tabular-nums"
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

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-[12px] font-medium text-[var(--text-secondary)]">
              Resmi Belge İmza Bloğu (En fazla 6 kişi)
            </label>
            {signatories.length < 6 && (
              <button
                type="button"
                onClick={() => setSignatories((s) => [...s, { role: 'Onay', title: 'Unvan', name: 'Ad Soyad' }])}
                className="h-7 px-2.5 rounded-lg border border-[var(--border-hairline)] text-[11px] font-medium inline-flex items-center gap-1 hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <Plus className="w-3 h-3" />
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
                  placeholder="Unvan"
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
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={saving}
            className="btn-lime h-10 px-5 text-[13px] cursor-pointer"
          >
            {saving ? 'Kaydediliyor...' : 'Ayarları Kaydet'}
          </button>
        </div>
      </form>

      {/* Trash / Soft-Delete Recovery */}
      <div className="surface-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trash2 className="w-4 h-4 text-[var(--text-secondary)]" />
            <div>
              <h2 className="text-[15px] font-bold">Çöp Kutusu (Geri Yükleme)</h2>
              <p className="text-[12px] text-[var(--text-secondary)]">
                Silinen bölüm, program, hoca, ders, salon ve dönem kayıtlarını tek tıkla geri yükleyin.
              </p>
            </div>
          </div>
          <span className="px-2.5 py-0.5 rounded text-[12px] font-semibold tabular-nums bg-[var(--bg-subtle)]">
            {trashItems.length} öğe
          </span>
        </div>

        {trashItems.length === 0 ? (
          <div className="py-6 text-center text-[12px] text-[var(--text-secondary)] border-t border-[var(--border-hairline)]">
            Çöp kutusu boş.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)]">
            {trashItems.map((item) => (
              <div
                key={`${item.entity_type}-${item.id}`}
                className="py-2.5 flex items-center justify-between gap-3 text-[13px]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                      {item.entity_label}
                    </span>
                    <span className="font-medium truncate">{item.title}</span>
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 tabular-nums">
                    {item.subtitle ? `${item.subtitle} • ` : ''}Silinme: {item.deleted_at}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRestore(item)}
                  className="h-8 px-3 rounded-lg border border-[var(--border-hairline)] text-[12px] font-medium inline-flex items-center gap-1.5 hover:bg-[var(--bg-subtle)] shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Geri Yükle
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Backup & System Tools */}
      <SystemAdminPanels onNotify={(msg) => setSavedMsg(msg)} onError={(msg) => setErrorMsg(msg)} />

      {passwordModalOpen && <ChangePasswordModal onClose={() => setPasswordModalOpen(false)} />}
    </div>
  );
}

function SystemAdminPanels({
  onNotify,
  onError,
}: {
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const [users, setUsers] = useState<
    Array<{ id: number; full_name: string; title: string | null; email_or_username: string; role: string }>
  >([]);
  const [logs, setLogs] = useState<
    Array<{ id: number; user_name: string; action: string; summary: string; created_at: string }>
  >([]);
  const [backingUp, setBackingUp] = useState(false);

  const loadAdmin = useCallback(async () => {
    try {
      const [uRes, lRes] = await Promise.all([
        apiFetch<{ users: typeof users }>('/api/system/users'),
        apiFetch<{ logs: typeof logs }>('/api/system/audit-logs'),
      ]);
      setUsers(uRes.users);
      setLogs(lRes.logs);
    } catch {
      // non-admin user
    }
  }, []);

  useEffect(() => {
    loadAdmin();
  }, [loadAdmin]);

  const changeRole = async (userId: number, role: string) => {
    try {
      await apiFetch(`/api/system/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      onNotify('Kullanıcı rolü güncellendi.');
      await loadAdmin();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Rol güncellenemedi.');
    }
  };

  const resetUserPassword = async (u: { id: number; full_name: string }) => {
    const newPassword = prompt(`"${u.full_name}" için yeni şifre giriniz (en az 6 karakter):`);
    if (!newPassword) return;
    if (newPassword.length < 6) {
      onError('Yeni şifre en az 6 karakter olmalıdır.');
      return;
    }
    try {
      await apiFetch(`/api/system/users/${u.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ new_password: newPassword }),
      });
      onNotify(`${u.full_name} kullanıcısının şifresi sıfırlandı.`);
      await loadAdmin();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Şifre sıfırlanamadı.');
    }
  };

  const triggerSqliteBackup = async () => {
    setBackingUp(true);
    try {
      const res = await apiFetch<{ filename: string; sizeBytes: number }>('/api/system/backup/sqlite', {
        method: 'POST',
      });
      onNotify(`SQLite yedeği oluşturuldu: ${res.filename} (${Math.round(res.sizeBytes / 1024)} KB)`);
      await loadAdmin();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Yedek alınamadı.');
    } finally {
      setBackingUp(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Backup */}
      <div className="surface-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-[15px] font-bold">Veritabanı Yedekleme</h2>
          <p className="text-[12px] text-[var(--text-secondary)]">
            Tüm verileri taşınabilir JSON olarak indirin veya sunucuda çevrimiçi SQLite (.db) yedeği alın.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href="/api/system/backup/json"
            className="h-9 px-3.5 rounded-lg border border-[var(--border-hairline)] text-[12px] font-semibold inline-flex items-center hover:bg-[var(--bg-subtle)]"
          >
            JSON Yedek İndir
          </a>
          <button
            type="button"
            disabled={backingUp}
            onClick={triggerSqliteBackup}
            className="btn-lime h-9 px-3.5 text-[12px] cursor-pointer"
          >
            {backingUp ? 'Yedekleniyor...' : 'Anlık SQLite Yedek Al'}
          </button>
        </div>
      </div>

      {/* Users & Roles */}
      {users.length > 0 && (
        <div className="surface-card p-5 space-y-3">
          <h2 className="text-[15px] font-bold">Kullanıcılar ve Roller ({users.length})</h2>
          <div className="divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)] text-[13px]">
            {users.map((u) => (
              <div key={u.id} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold">
                    {u.title ? `${u.title} ` : ''}
                    {u.full_name}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">{u.email_or_username}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => resetUserPassword(u)}
                    className="h-8 px-2.5 rounded-lg border border-[var(--border-hairline)] text-[11px] font-medium hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    Şifre Sıfırla
                  </button>
                  <select
                    value={u.role}
                    onChange={(e) => changeRole(u.id, e.target.value)}
                    className="input-field h-8 px-2 text-[12px]"
                  >
                    <option value="admin">Yönetici</option>
                    <option value="department_head">Bölüm Başkanı</option>
                    <option value="instructor">Öğretim Elemanı</option>
                    <option value="viewer">İzleyici</option>
                  </select>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Audit Log */}
      {logs.length > 0 && (
        <div className="surface-card p-5 space-y-3">
          <h2 className="text-[15px] font-bold">Denetim Kayıtları (Son {logs.length} İşlem)</h2>
          <div className="divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)] max-h-72 overflow-y-auto text-[12px]">
            {logs.map((l) => (
              <div key={l.id} className="py-2 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] mr-2">
                    {l.action}
                  </span>
                  <span>{l.summary}</span>
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] tabular-nums shrink-0">
                  {l.user_name} • {l.created_at}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
