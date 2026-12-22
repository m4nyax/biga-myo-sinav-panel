import { QRCodeSVG } from 'qrcode.react';
import type { DocTheme, Signatory } from '@sinav-panel/shared';
import { BrandLogo, type BrandLogoVariant } from './BrandLogo';

export interface DocThemePalette {
  topStripe: string;
  headerBg: string;
  headerText: string;
  accentText: string;
  borderColor: string;
  subtleBg: string;
  logoVariant: BrandLogoVariant;
}

export const DOC_THEME_PALETTES: Record<DocTheme, DocThemePalette> = {
  corporate: {
    topStripe: '#0F2744',
    headerBg: '#0F2744',
    headerText: '#FFFFFF',
    accentText: '#0F2744',
    borderColor: '#CBD5E1',
    subtleBg: '#F8FAFC',
    logoVariant: 'print-official',
  },
  odak: {
    topStripe: '#CCFF00',
    headerBg: '#0D0D0F',
    headerText: '#FFFFFF',
    accentText: '#0D0D0F',
    borderColor: '#D4D4D8',
    subtleBg: '#F4F4F5',
    logoVariant: 'print-odak',
  },
  mono: {
    topStripe: '#000000',
    headerBg: '#000000',
    headerText: '#FFFFFF',
    accentText: '#000000',
    borderColor: '#000000',
    subtleBg: '#FFFFFF',
    logoVariant: 'print-mono',
  },
};

export function DocumentHeader({
  theme,
  universityName,
  institutionName,
  documentTitle,
  subtitle,
  termLabel,
  versionLabel,
  publicCode,
  showLogo = true,
  showQr = true,
}: {
  theme: DocTheme;
  universityName: string;
  institutionName: string;
  documentTitle: string;
  subtitle?: string;
  termLabel: string;
  versionLabel?: string;
  publicCode?: string;
  showLogo?: boolean;
  showQr?: boolean;
}) {
  const pal = DOC_THEME_PALETTES[theme];
  const todayTr = new Date().toLocaleDateString('tr-TR');
  const qrUrl = publicCode ? `${window.location.origin}/p/${publicCode}` : '';

  return (
    <div className="mb-4">
      {/* Top Accent Bar */}
      <div style={{ height: 4, backgroundColor: pal.topStripe }} className="w-full mb-3" />

      <div className="flex items-start justify-between gap-4 pb-3 border-b" style={{ borderColor: pal.borderColor }}>
        {/* Left: Institutional Logo + Title */}
        <div className="flex items-center gap-3.5 min-w-0">
          {showLogo && <BrandLogo variant={pal.logoVariant} size={58} />}
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
              {universityName}
            </div>
            <div className="text-[16px] font-bold leading-tight" style={{ color: pal.accentText }}>
              {institutionName}
            </div>
            <div className="text-[13px] font-semibold text-[#111113] mt-0.5">{documentTitle}</div>
            {subtitle && <div className="text-[11px] text-[#575761]">{subtitle}</div>}
          </div>
        </div>

        {/* Right: Document Identity Box + Optional QR */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div
            className="px-3 py-2 rounded border text-right text-[10px] leading-relaxed tabular-nums"
            style={{ borderColor: pal.borderColor, backgroundColor: pal.subtleBg }}
          >
            <div className="font-bold text-[#0D0D0F]">{termLabel}</div>
            {versionLabel && <div className="text-[#575761]">Sürüm: {versionLabel}</div>}
            <div className="text-[#575761]">Tarih: {todayTr}</div>
          </div>

          {showQr && qrUrl && (
            <div
              className="p-1.5 rounded border bg-white flex flex-col items-center"
              style={{ borderColor: pal.borderColor }}
            >
              <QRCodeSVG value={qrUrl} size={46} level="M" />
              <span className="text-[7px] font-mono text-[#575761] mt-0.5">Canlı Takvim</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function DocumentFooter({
  theme,
  rulesText,
  signatories,
  showRules = true,
  showSignatories = true,
  showStudioCredit = false,
  pageLabel = 'Sayfa 1 / 1',
}: {
  theme: DocTheme;
  rulesText?: string;
  signatories?: Signatory[];
  showRules?: boolean;
  showSignatories?: boolean;
  showStudioCredit?: boolean;
  pageLabel?: string;
}) {
  const pal = DOC_THEME_PALETTES[theme];

  return (
    <div className="mt-4 pt-3 border-t space-y-3 print-avoid-break" style={{ borderColor: pal.borderColor }}>
      {showRules && rulesText && (
        <div
          className="p-2.5 rounded border text-[9.5px] leading-relaxed text-[#334155] whitespace-pre-line"
          style={{ borderColor: pal.borderColor, backgroundColor: pal.subtleBg }}
        >
          <div className="font-bold text-[#0D0D0F] mb-1 uppercase tracking-wider text-[9px]">
            Sınav Kuralları ve Hatırlatmalar
          </div>
          {rulesText}
        </div>
      )}

      {showSignatories && signatories && signatories.length > 0 && (
        <div
          className="grid gap-4 pt-3 text-center"
          style={{ gridTemplateColumns: `repeat(${signatories.length}, minmax(0, 1fr))` }}
        >
          {signatories.map((sig, idx) => (
            <div key={idx} className="space-y-6">
              <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#575761]">
                {sig.role}
              </div>
              <div className="pt-2 border-t border-[#94A3B8] mx-4">
                <div className="text-[10.5px] font-bold text-[#0D0D0F]">{sig.name}</div>
                <div className="text-[9.5px] text-[#575761]">{sig.title}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between text-[9px] text-[#64748B] pt-1">
        <span>{showStudioCredit ? 'Sayın Studio • Biga MYO Sınav Planlama Paneli' : 'Biga Meslek Yüksekokulu Resmi Sınav Belgesi'}</span>
        <span className="tabular-nums font-medium">{pageLabel}</span>
      </div>
    </div>
  );
}
