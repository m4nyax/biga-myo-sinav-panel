import { Link } from 'react-router-dom';
import { ArrowLeft, Wrench } from 'lucide-react';

interface PlaceholderPageProps {
  title: string;
  phase: string;
  description: string;
}

export function PlaceholderPage({ title, phase, description }: PlaceholderPageProps) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight">{title}</h1>
          <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">{description}</p>
        </div>
        <span className="px-2.5 py-1 rounded-md text-[12px] font-semibold border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
          {phase}
        </span>
      </div>

      <div className="surface-card p-10 flex flex-col items-center justify-center text-center space-y-3">
        <div className="w-11 h-11 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center justify-center">
          <Wrench className="w-5 h-5 text-[var(--text-secondary)]" />
        </div>
        <div className="font-semibold text-[15px]">{title} modülü {phase} kapsamında geliştirilecektir.</div>
        <p className="text-[13px] text-[var(--text-secondary)] max-w-md">
          Faz 1 iskeleti, 20 tablolu SQLite veritabanı şeması ve kimlik doğrulama altyapısı hazır.
        </p>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium px-3.5 py-2 rounded-lg border border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Genel Bakışa Dön
        </Link>
      </div>
    </div>
  );
}
