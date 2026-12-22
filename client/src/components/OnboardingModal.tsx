import { useState } from 'react';
import { Database, Sparkles, ArrowRight } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { apiFetch } from '../lib/api';

interface OnboardingModalProps {
  onSeeded: () => void;
  onStartEmpty: () => void;
}

export function OnboardingModal({ onSeeded, onStartEmpty }: OnboardingModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLoadDemo = async () => {
    setLoading(true);
    setError(null);
    try {
      await apiFetch('/api/system/demo-seed', { method: 'POST' });
      onSeeded();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo verisi yüklenemedi.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div className="surface-card w-full max-w-xl p-6 space-y-5">
        <div className="flex items-center gap-3.5">
          <BrandLogo variant="auto" size={48} />
          <div>
            <h2 className="text-[18px] font-bold">Hoş Geldiniz — Kurulum Seçimi</h2>
            <p className="text-[13px] text-[var(--text-secondary)]">
              Çalışma alanınız şu an boş. Nasıl başlamak istersiniz?
            </p>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg text-[13px] bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <button
            type="button"
            disabled={loading}
            onClick={handleLoadDemo}
            className="text-left p-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--text-primary)] transition-colors flex flex-col justify-between gap-3 cursor-pointer"
          >
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-semibold bg-[#CCFF00] text-black">
                <Sparkles className="w-3 h-3 text-black" />
                Önerilen
              </span>
              <div className="font-bold text-[15px]">Örnek Biga MYO Verisiyle Keşfet</div>
              <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
                Öğr. Gör. Emrah Oğuz, Yenilenebilir Enerji, Elektrik, Mekatronik, Makine ve
                Bilgisayar programları, 6 derslik ve örnek Vize taslağıyla anında başlayın.
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 text-[12px] font-semibold">
              {loading ? 'Yükleniyor...' : 'Demo Verisini Yükle'}
              <ArrowRight className="w-3.5 h-3.5" />
            </div>
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={onStartEmpty}
            className="text-left p-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--text-primary)] transition-colors flex flex-col justify-between gap-3 cursor-pointer"
          >
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium border border-[var(--border-hairline)] text-[var(--text-secondary)]">
                <Database className="w-3 h-3" />
                Temiz Kurulum
              </span>
              <div className="font-bold text-[15px]">Sıfırdan Başla</div>
              <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
                Boş veritabanı ile başlayarak kendi bölümlerinizi, öğretim elemanlarınızı ve
                derslerinizi elle veya Excel'den aktarın.
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text-secondary)]">
              Boş Paneli Aç
              <ArrowRight className="w-3.5 h-3.5" />
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}
