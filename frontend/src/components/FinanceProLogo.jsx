import React, { useId } from 'react';

export function FinanceProLogo({
  variant = 'full', // 'icon' | 'badge' | 'full'
  size = 36,
  showTagline = false,
  className = '',
}) {
  const uid = useId().replace(/:/g, '');
  const fGradId = `fp-f-${uid}`;
  const arrowGradId = `fp-arrow-${uid}`;
  const barGradId = `fp-bar-${uid}`;
  const badgeBgId = `fp-bg-${uid}`;

  const renderMark = (isBadge = false) => (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0${variant === 'full' ? '' : ` ${className}`}`}
    >
      <defs>
        <linearGradient id={badgeBgId} x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0E2A5C" />
          <stop offset="65%" stopColor="#1D4ED8" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>
        <linearGradient id={fGradId} x1="12" y1="8" x2="48" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0F172A" />
          <stop offset="100%" stopColor="#0E2A5C" />
        </linearGradient>
        <linearGradient id={arrowGradId} x1="8" y1="48" x2="56" y2="20" gradientUnits="userSpaceOnUse">
          {isBadge ? (
            <>
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#60A5FA" />
            </>
          ) : (
            <>
              <stop offset="0%" className="fp-arrow-stop-1" />
              <stop offset="55%" className="fp-arrow-stop-2" />
              <stop offset="100%" className="fp-arrow-stop-3" />
            </>
          )}
        </linearGradient>
        <linearGradient id={barGradId} x1="0" y1="54" x2="0" y2="30" gradientUnits="userSpaceOnUse">
          {isBadge ? (
            <>
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#60A5FA" />
            </>
          ) : (
            <>
              <stop offset="0%" className="fp-bar-stop-1" />
              <stop offset="100%" className="fp-bar-stop-2" />
            </>
          )}
        </linearGradient>
      </defs>

      {isBadge && (
        <rect x="2" y="2" width="60" height="60" rx="15" fill={`url(#${badgeBgId})`} />
      )}

      {/* Stylized 'F' */}
      <path
        d="M15 53V20C15 13.4 20.4 8 27 8H50L43 17H27C25.3 17 24 18.3 24 20V26H39L34 34H24V53H15Z"
        fill={isBadge ? '#FFFFFF' : `url(#${fGradId})`}
        className={isBadge ? '' : 'dark:fill-white'}
      />

      {/* Ascending 3 Growth Bars */}
      <rect x="29" y="44" width="6" height="10" rx="1.5" fill={`url(#${barGradId})`} />
      <rect x="38" y="38" width="6" height="16" rx="1.5" fill={`url(#${barGradId})`} />
      <rect x="47" y="31" width="6" height="23" rx="1.5" fill={`url(#${barGradId})`} />

      {/* Sweeping Upward Growth Arrow */}
      <path
        d="M10 50C17 37 31 28 48 23L44 19L57 20.5L51 31.5L49 27C35 31 23 39 15 52.5C13 53 10.5 52 10 50Z"
        fill={`url(#${arrowGradId})`}
      />
    </svg>
  );

  if (variant === 'icon') return renderMark(false);
  if (variant === 'badge') return renderMark(true);

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      {renderMark(false)}
      <div className="fp-logo-wordmark flex flex-col leading-none">
        <span className="font-bold tracking-tight text-[1.25rem] leading-none">
          <span className="text-[var(--text-primary)]">Finance</span>
          <span className="text-[var(--primary)]">Pro</span>
        </span>
        {showTagline && (
          <span className="mt-1 text-[0.62rem] font-medium tracking-[0.14em] uppercase text-slate-500 dark:text-slate-400">
            Smarter Money. Brighter Future.
          </span>
        )}
      </div>
    </div>
  );
}

export default FinanceProLogo;
