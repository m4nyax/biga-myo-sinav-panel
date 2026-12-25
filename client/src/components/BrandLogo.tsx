import { useEffect, useState } from 'react';
import { LOGO_ASSETS, type LogoMode } from '@sinav-panel/shared';
import { useThemeStore } from '../store/themeStore';
import { useSettingsStore } from '../store/settingsStore';

export type BrandLogoVariant =
  | 'auto'
  | 'light'
  | 'dark'
  | 'mark'
  | 'print-official'
  | 'print-odak'
  | 'print-mono'
  | 'original';

interface BrandLogoProps {
  variant?: BrandLogoVariant;
  size?: number;
  className?: string;
  overrideLogoMode?: LogoMode;
  alt?: string;
}

function BmyoFallbackSvg({ size, isDark }: { size: number; isDark: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="aspect-square shrink-0 rounded-full"
      aria-label="Biga Meslek Yüksekokulu"
    >
      <circle
        cx="32"
        cy="32"
        r="30"
        fill={isDark ? '#070708' : '#FFFFFF'}
        stroke={isDark ? '#CCFF00' : '#0D0D0F'}
        strokeWidth="3"
      />
      <circle cx="32" cy="32" r="24" stroke="#CCFF00" strokeWidth="1.5" />
      <text
        x="32"
        y="36"
        textAnchor="middle"
        fill={isDark ? '#FFFFFF' : '#0D0D0F'}
        fontSize="13"
        fontWeight="700"
        fontFamily="Plus Jakarta Sans, Inter, sans-serif"
      >
        BMYO
      </text>
    </svg>
  );
}

export function BrandLogo({
  variant = 'auto',
  size = 40,
  className = '',
  overrideLogoMode,
  alt = 'Biga Meslek Yüksekokulu Logosu',
}: BrandLogoProps) {
  const [imgError, setImgError] = useState(false);
  const theme = useThemeStore((s) => s.theme);
  const settings = useSettingsStore((s) => s.settings);

  const logoMode: LogoMode = overrideLogoMode ?? settings?.logo_mode ?? 'redesigned';

  const resolvedVariant: Exclude<BrandLogoVariant, 'auto'> =
    variant === 'auto' ? (theme === 'dark' ? 'dark' : 'light') : variant;

  let src: string;
  let styleClass = 'aspect-square shrink-0';

  if (resolvedVariant === 'mark') {
    src = LOGO_ASSETS.favicon;
    styleClass += ' rounded-lg object-cover';
  } else if (resolvedVariant === 'original') {
    src = LOGO_ASSETS.original;
    styleClass += ' rounded-full overflow-hidden object-cover ring-1 ring-[var(--border-hairline)]';
  } else if (resolvedVariant === 'print-official') {
    src =
      settings?.custom_logo_print ||
      (logoMode === 'original' ? LOGO_ASSETS.original : LOGO_ASSETS.printOfficial);
    styleClass += ' rounded-full object-contain mix-blend-multiply';
  } else if (resolvedVariant === 'print-odak') {
    src =
      settings?.custom_logo_print ||
      (logoMode === 'original' ? LOGO_ASSETS.original : LOGO_ASSETS.light);
    styleClass += ' rounded-full object-contain mix-blend-multiply';
  } else if (resolvedVariant === 'print-mono') {
    src = LOGO_ASSETS.printMono;
    styleClass += ' rounded-full object-contain mix-blend-multiply';
  } else if (resolvedVariant === 'dark') {
    src =
      settings?.custom_logo_dark ||
      (logoMode === 'original' ? LOGO_ASSETS.original : LOGO_ASSETS.dark);
    styleClass += ' rounded-full overflow-hidden object-cover ring-1 ring-[#26262B]';
  } else {
    // light
    src =
      settings?.custom_logo_light ||
      (logoMode === 'original' ? LOGO_ASSETS.original : LOGO_ASSETS.light);
    styleClass += ' rounded-full overflow-hidden object-cover ring-1 ring-[var(--border-hairline)]';
  }

  useEffect(() => {
    setImgError(false);
  }, [src]);

  if (imgError) {
    return <BmyoFallbackSvg size={size} isDark={resolvedVariant === 'dark' || resolvedVariant === 'mark'} />;
  }

  return (
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={`${styleClass} ${className}`.trim()}
      onError={() => setImgError(true)}
    />
  );
}
