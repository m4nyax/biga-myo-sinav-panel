import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, LogIn, UserPlus } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { useAuthStore } from '../store/authStore';
import { useSettingsStore } from '../store/settingsStore';
import { apiFetch } from '../lib/api';

interface DeptOption {
  id: number;
  name: string;
  code: string;
}

export function LoginPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const login = useAuthStore((s) => s.login);
  const register = useAuthStore((s) => s.register);
  const fetchPublicBranding = useSettingsStore((s) => s.fetchPublicBranding);

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [departments, setDepartments] = useState<DeptOption[]>([]);

  const [fullName, setFullName] = useState('');
  const [title, setTitle] = useState('Öğr. Gör.');
  const [departmentId, setDepartmentId] = useState<string>('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      navigate('/', { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    fetchPublicBranding();
    apiFetch<{ departments: DeptOption[] }>('/api/auth/departments')
      .then((res) => setDepartments(res.departments))
      .catch(() => {});
  }, [fetchPublicBranding]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(identifier, password);
      } else {
        await register({
          full_name: fullName,
          title: title.trim() || null,
          department_id: departmentId ? Number(departmentId) : null,
          email_or_username: identifier,
          password,
        });
      }
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'İşlem sırasında bir hata oluştu.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Left OLED Dark Brand Panel */}
      <div className="bg-[#070708] text-white p-8 lg:p-14 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-[#26262B]">
        <div className="flex items-center gap-3">
          <BrandLogo variant="mark" size={32} />
          <span className="text-[12px] font-medium text-[#9A9AA3] tracking-wide">
            Çanakkale Onsekiz Mart Üniversitesi
          </span>
        </div>

        <div className="my-10 lg:my-0 flex flex-col items-start space-y-6 max-w-md">
          <BrandLogo variant="dark" size={96} />
          <div className="space-y-2">
            <h1 className="text-[28px] lg:text-[32px] font-bold tracking-tight text-white leading-tight">
              Biga Meslek Yüksekokulu
            </h1>
            <p className="text-[15px] text-[#9A9AA3] font-medium">
              Sınav Planlama & Akademik Koordinasyon Paneli
            </p>
          </div>
          <div className="w-14 h-[3px] rounded-full bg-[#CCFF00]" />
          <p className="text-[13px] text-[#9A9AA3] leading-relaxed">
            Çakışmasız sınav takvimi, adil gözetmen dağılımı, resmi A4 vektörel çıktı stüdyosu ve
            öğrenci QR portalı tek merkezde.
          </p>
        </div>

        <div className="flex items-center justify-between text-[11px] text-[#9A9AA3]/70">
          <span>Biga MYO Akademik Koordinasyon</span>
          <span className="tracking-wide">Sayın Studio</span>
        </div>
      </div>

      {/* Right Auth Form Panel */}
      <div className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-[420px] space-y-6">
          {/* Tab Switcher */}
          <div className="grid grid-cols-2 p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`h-9 rounded-md text-[13px] font-semibold transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Giriş Yap
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`h-9 rounded-md text-[13px] font-semibold transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Hesap Oluştur
            </button>
          </div>

          <div>
            <h2 className="text-[20px] font-bold">
              {mode === 'login' ? 'Panele Giriş Yap' : 'Yeni Hesap Oluştur'}
            </h2>
            <p className="text-[13px] text-[var(--text-secondary)] mt-1">
              {mode === 'login'
                ? 'Kurumsal kullanıcı adınız veya e-posta adresinizle devam edin.'
                : 'E-posta doğrulaması gerekmez. İlk kayıt olan kullanıcı otomatik Yönetici olur.'}
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-lg text-[13px] bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)] border border-[var(--semantic-danger)]/20">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-1">
                    <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                      Unvan
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Öğr. Gör."
                      className="input-field w-full h-10 px-3 text-[13px]"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                      Ad Soyad *
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Emrah Oğuz"
                      className="input-field w-full h-10 px-3 text-[13px]"
                    />
                  </div>
                </div>

                {departments.length > 0 && (
                  <div>
                    <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                      Bölüm (İsteğe Bağlı)
                    </label>
                    <select
                      value={departmentId}
                      onChange={(e) => setDepartmentId(e.target.value)}
                      className="input-field w-full h-10 px-3 text-[13px]"
                    >
                      <option value="">Seçiniz...</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.code})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </>
            )}

            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                E-posta veya Kullanıcı Adı *
              </label>
              <input
                type="text"
                required
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="emrah.oguz@comu.edu.tr"
                className="input-field w-full h-10 px-3 text-[13px]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                Şifre *
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={mode === 'register' ? 6 : 1}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="input-field w-full h-10 pl-3 pr-10 text-[13px]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  aria-label={showPassword ? 'Şifreyi Gizle' : 'Şifreyi Göster'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="btn-lime w-full h-10 inline-flex items-center justify-center gap-2 text-[14px] cursor-pointer"
            >
              {mode === 'login' ? (
                <>
                  <LogIn className="w-4 h-4 text-black" />
                  <span>{submitting ? 'Giriş Yapılıyor...' : 'Giriş Yap'}</span>
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4 text-black" />
                  <span>{submitting ? 'Hesap Oluşturuluyor...' : 'Hesap Oluştur ve Giriş Yap'}</span>
                </>
              )}
            </button>
          </form>

          <div className="pt-4 border-t border-[var(--border-hairline)] text-center text-[11px] text-[var(--text-secondary)] opacity-75">
            Sayın Studio • Biga Meslek Yüksekokulu
          </div>
        </div>
      </div>
    </div>
  );
}
