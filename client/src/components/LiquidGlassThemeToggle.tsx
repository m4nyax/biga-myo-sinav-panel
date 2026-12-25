import { useEffect, useRef, useState } from 'react';
import { useThemeStore } from '../store/themeStore';

interface LiquidGlassThemeToggleProps {
  size?: 'sm' | 'md';
  syncToServer?: boolean;
  className?: string;
}

/**
 * Liquid Glass Solar-Eclipse Theme Switch
 * Smoothly morphs Sun -> glowing Solar Eclipse corona -> Crescent Moon inside a frosted liquid-glass pill.
 */
export function LiquidGlassThemeToggle({
  size = 'md',
  syncToServer = true,
  className = '',
}: LiquidGlassThemeToggleProps) {
  const theme = useThemeStore((s) => s.theme);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);
  const isDark = theme === 'dark';

  const [eclipsing, setEclipsing] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleToggle = () => {
    setEclipsing(true);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setEclipsing(false), 440);
    toggleTheme(syncToServer);
  };

  const isSm = size === 'sm';
  const trackW = isSm ? 54 : 68;
  const trackH = isSm ? 28 : 34;
  const thumbSize = isSm ? 22 : 28;
  const pad = 3;
  const translateX = isDark ? trackW - thumbSize - pad * 2 : 0;

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? 'Açık Moda Geç' : 'OLED Koyu Moda Geç'}
      title={isDark ? 'Açık Moda Geç' : 'OLED Koyu Moda Geç'}
      onClick={handleToggle}
      style={{ width: trackW, height: trackH }}
      className={`liquid-eclipse-track relative inline-flex items-center rounded-full p-[3px] cursor-pointer select-none shrink-0 transition-all duration-500 ${
        isDark ? 'liquid-eclipse-dark' : 'liquid-eclipse-light'
      } ${eclipsing ? 'liquid-eclipse-active' : ''} ${className}`.trim()}
    >
      {/* Ambient specular shimmer inside track */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-full overflow-hidden"
      >
        <span
          className={`absolute inset-0 transition-opacity duration-500 ${
            eclipsing ? 'opacity-100' : 'opacity-0'
          }`}
          style={{
            background:
              'radial-gradient(circle at 50% 50%, rgba(250, 220, 150, 0.35), transparent 70%)',
          }}
        />
      </span>

      {/* Static Track Background Icons (Left: Sun, Right: Moon) */}
      <span className="pointer-events-none relative z-[1] flex w-full items-center justify-between px-[5px]">
        <svg
          width={isSm ? 11 : 13}
          height={isSm ? 11 : 13}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className={`transition-opacity duration-300 ${
            isDark ? 'opacity-55 text-white/80' : 'opacity-0'
          }`}
        >
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
        </svg>
        <svg
          width={isSm ? 11 : 13}
          height={isSm ? 11 : 13}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`transition-opacity duration-300 ${
            isDark ? 'opacity-0' : 'opacity-55 text-[#18181B]'
          }`}
        >
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
        </svg>
      </span>

      {/* Gliding Liquid Glass Thumb */}
      <span
        aria-hidden="true"
        style={{
          width: thumbSize,
          height: thumbSize,
          transform: `translateX(${translateX}px)`,
        }}
        className={`liquid-eclipse-thumb absolute left-[3px] top-[3px] z-[2] flex items-center justify-center rounded-full transition-transform duration-500 ease-[cubic-bezier(0.34,1.3,0.64,1)] ${
          isDark ? 'liquid-eclipse-thumb-dark' : 'liquid-eclipse-thumb-light'
        }`}
      >
        {eclipsing ? (
          /* Solar Eclipse Corona Ring mid-transition */
          <svg
            width={isSm ? 14 : 17}
            height={isSm ? 14 : 17}
            viewBox="0 0 24 24"
            className="liquid-eclipse-corona"
          >
            <circle
              cx="12"
              cy="12"
              r="7.2"
              fill={isDark ? '#0B0B0E' : '#18181B'}
              stroke="#F7D99C"
              strokeWidth="1.9"
            />
          </svg>
        ) : isDark ? (
          /* Luminous Crescent Moon */
          <svg
            width={isSm ? 12 : 15}
            height={isSm ? 12 : 15}
            viewBox="0 0 24 24"
            fill="#FFFDF5"
            className="drop-shadow-[0_0_6px_rgba(255,248,214,0.75)] transition-all duration-300"
          >
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
          </svg>
        ) : (
          /* Crisp Sun */
          <svg
            width={isSm ? 13 : 16}
            height={isSm ? 13 : 16}
            viewBox="0 0 24 24"
            fill="none"
            stroke="#111113"
            strokeWidth="2.1"
            strokeLinecap="round"
            className="transition-all duration-300"
          >
            <circle cx="12" cy="12" r="4" fill="#111113" />
            <path d="M12 2.5v2.2M12 19.3v2.2M5.28 5.28l1.56 1.56M17.16 17.16l1.56 1.56M2.5 12h2.2M19.3 12h2.2M5.28 18.72l1.56-1.56M17.16 6.84l1.56-1.56" />
          </svg>
        )}
      </span>
    </button>
  );
}
