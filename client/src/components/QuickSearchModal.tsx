import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, Building2, LayoutGrid, Search, Users, ArrowRight } from 'lucide-react';
import type { GlobalSearchResultDTO } from '@sinav-panel/shared';
import { apiFetch } from '../lib/api';

const QUICK_PAGES = [
  { to: '/', label: 'Genel Bakış' },
  { to: '/gorevlerim', label: 'Benim Görevlerim' },
  { to: '/bolumler', label: 'Bölümler ve Programlar' },
  { to: '/hocalar', label: 'Öğretim Elemanları' },
  { to: '/dersler', label: 'Dersler ve Ortak Gruplar' },
  { to: '/derslikler', label: 'Derslikler' },
  { to: '/takvim', label: 'Akademik Takvim' },
  { to: '/studyo', label: 'Sınav Stüdyosu' },
  { to: '/gozetmenler', label: 'Gözetmen & Yük' },
  { to: '/ders-programi', label: 'Haftalık Ders Programı' },
  { to: '/baski', label: 'Baskı Stüdyosu' },
  { to: '/evraklar', label: 'Sınav Evrakları' },
  { to: '/takip', label: 'Evrak & Not Takibi' },
  { to: '/ayarlar', label: 'Ayarlar & Çöp Kutusu' },
];

export function QuickSearchModal({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GlobalSearchResultDTO[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await apiFetch<{ results: GlobalSearchResultDTO[] }>(
          `/api/system/search?q=${encodeURIComponent(trimmed)}`
        );
        if (!cancelled) setResults(res.results);
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const filteredPages = query.trim()
    ? QUICK_PAGES.filter((p) => p.label.toLocaleLowerCase('tr-TR').includes(query.toLocaleLowerCase('tr-TR')))
    : QUICK_PAGES;

  const iconForType = (type: GlobalSearchResultDTO['type']) => {
    if (type === 'department' || type === 'program') return Building2;
    if (type === 'instructor') return Users;
    if (type === 'course') return BookOpen;
    return LayoutGrid;
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-start justify-center pt-20 px-4"
      onClick={onClose}
    >
      <div
        className="surface-card w-full max-w-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--border-hairline)]">
          <Search className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ders, öğretim elemanı, salon, bölüm veya sayfa ara..."
            className="w-full bg-transparent text-[14px] text-[var(--text-primary)] focus:outline-none"
          />
          <kbd className="px-1.5 py-0.5 text-[10px] font-mono rounded border border-[var(--border-hairline)] text-[var(--text-secondary)]">
            ESC
          </kbd>
        </div>

        <div className="max-h-96 overflow-y-auto p-2 space-y-3">
          {query.trim() && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Kayıtlar {loading ? '(Aranıyor...)' : `(${results.length})`}
              </div>
              {results.length === 0 && !loading ? (
                <div className="px-3 py-2 text-[12px] text-[var(--text-secondary)]">Eşleşen kayıt bulunamadı.</div>
              ) : (
                <div className="space-y-0.5">
                  {results.map((r) => {
                    const Icon = iconForType(r.type);
                    return (
                      <button
                        key={`${r.type}-${r.id}`}
                        type="button"
                        onClick={() => {
                          onClose();
                          navigate(r.route);
                        }}
                        className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-left hover:bg-[var(--bg-subtle)] cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Icon className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                          <div className="min-w-0">
                            <div className="text-[13px] font-medium truncate">{r.title}</div>
                            <div className="text-[11px] text-[var(--text-secondary)] truncate">{r.subtitle}</div>
                          </div>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {filteredPages.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Sayfalar
              </div>
              <div className="grid grid-cols-2 gap-1">
                {filteredPages.map((p) => (
                  <button
                    key={p.to}
                    type="button"
                    onClick={() => {
                      onClose();
                      navigate(p.to);
                    }}
                    className="flex items-center justify-between px-3 py-2 rounded-lg text-[13px] text-left hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <span className="truncate">{p.label}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
