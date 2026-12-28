import React from 'react';

/* ---------------------------------------------------------------------------
   FinancePro Custom Layered Duotone SVG Icon System (24×24 integer viewBox)
   - Primary stroke: currentColor (royal blue on light badges, white on active)
   - Secondary layered fill: currentColor @ 0.18–0.22 opacity
   - Checkmarks: crisp emerald (#10b981) when used as standalone verified marks
--------------------------------------------------------------------------- */
function svgProps(size, className, rest) {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    className: className ? `fp-duotone-ic ${className}` : 'fp-duotone-ic',
    'aria-hidden': true,
    ...rest,
  };
}

export function DuotoneWallet({ size = 22, className = '', ...rest }) {
  return (
    <svg {...svgProps(size, className, rest)}>
      <rect x="3" y="5.5" width="18" height="13.5" rx="3" fill="currentColor" fillOpacity="0.2" stroke="none" />
      <rect x="3" y="5.5" width="18" height="13.5" rx="3" />
      <path d="M15 10.5h6v3.5h-6a1.75 1.75 0 0 1 0-3.5Z" fill="currentColor" fillOpacity="0.24" />
      <path d="M6.5 5.5 15.5 3a1.5 1.5 0 0 1 1.9 1.4V5.5" />
    </svg>
  );
}

export function DuotoneReceipt({ size = 22, className = '', ...rest }) {
  return (
    <svg {...svgProps(size, className, rest)}>
      <path d="M5.5 3.5h13a1 1 0 0 1 1 1v16l-2.6-1.7-2.4 1.7-2.5-1.7-2.5 1.7-2.4-1.7-2.6 1.7v-16a1 1 0 0 1 1-1Z" fill="currentColor" fillOpacity="0.18" stroke="none" />
      <path d="M5.5 3.5h13a1 1 0 0 1 1 1v16l-2.6-1.7-2.4 1.7-2.5-1.7-2.5 1.7-2.4-1.7-2.6 1.7v-16a1 1 0 0 1 1-1Z" />
      <path d="M9 8.5h6M9 12h6M9 15.5h3.5" />
    </svg>
  );
}

export function DuotoneTrendingUp({ size = 22, className = '', ...rest }) {
  return (
    <svg {...svgProps(size, className, rest)}>
      <path d="M3.5 17.5 9 12l4 3.5L20.5 7v10.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z" fill="currentColor" fillOpacity="0.2" stroke="none" />
      <path d="M3.5 17 9 11.5l4 3.5 7.5-8" />
      <path d="M15.5 7h5v5" />
    </svg>
  );
}

export function DuotoneBarChart({ size = 22, className = '', ...rest }) {
  return (
    <svg {...svgProps(size, className, rest)}>
      <rect x="3.5" y="13" width="4" height="7.5" rx="1.4" fill="currentColor" fillOpacity="0.22" />
      <rect x="10" y="9" width="4" height="11.5" rx="1.4" fill="currentColor" fillOpacity="0.22" />
      <rect x="16.5" y="4.5" width="4" height="16" rx="1.4" fill="currentColor" fillOpacity="0.28" />
    </svg>
  );
}

export function DuotoneShieldCheck({ size = 22, className = '', accent = false, ...rest }) {
  return (
    <svg {...svgProps(size, className, rest)}>
      <path d="M12 2.8 4.8 5.8v6.1c0 4.6 3 8.1 7.2 9.4 4.2-1.3 7.2-4.8 7.2-9.4V5.8L12 2.8Z" fill="currentColor" fillOpacity="0.2" stroke="none" />
      <path d="M12 2.8 4.8 5.8v6.1c0 4.6 3 8.1 7.2 9.4 4.2-1.3 7.2-4.8 7.2-9.4V5.8L12 2.8Z" />
      <path d="m8.8 12.1 2.2 2.2 4.3-4.6" stroke={accent ? '#10b981' : 'currentColor'} />
    </svg>
  );
}

export function DuotoneLanguages({ size = 22, className = '', ...rest }) {
  return (
    <svg {...svgProps(size, className, rest)}>
      <rect x="3" y="4" width="12" height="11" rx="2.5" fill="currentColor" fillOpacity="0.18" stroke="none" />
      <path d="M5 7h8M9 5v2M11 7c-.4 2.8-2.2 5-4.8 6.2M7 9.6c1 1.4 2.4 2.6 4.2 3.4" />
      <path d="M13 20l3.2-7.5L19.5 20M14.2 17.5h4.2" />
    </svg>
  );
}

export function DuotoneUserRound({ size = 22, className = '', ...rest }) {
  return (
    <svg {...svgProps(size, className, rest)}>
      <circle cx="12" cy="8.2" r="3.8" fill="currentColor" fillOpacity="0.22" />
      <path d="M5 19.6a7 7 0 0 1 14 0" fill="currentColor" fillOpacity="0.18" stroke="none" />
      <path d="M5 19.6a7 7 0 0 1 14 0" />
    </svg>
  );
}

export function DuotoneUsers({ size = 22, className = '', ...rest }) {
  return (
    <svg {...svgProps(size, className, rest)}>
      <circle cx="9.2" cy="8.5" r="3.4" fill="currentColor" fillOpacity="0.22" />
      <path d="M3.2 19.5a6 6 0 0 1 12 0" fill="currentColor" fillOpacity="0.18" stroke="none" />
      <path d="M3.2 19.5a6 6 0 0 1 12 0" />
      <path d="M16 6.1a3 3 0 0 1 0 5.6M17.2 14.3a5.2 5.2 0 0 1 3.6 5.2" />
    </svg>
  );
}

export function DuotoneUserCheck({ size = 22, className = '', ...rest }) {
  return (
    <svg {...svgProps(size, className, rest)}>
      <circle cx="9.5" cy="8.2" r="3.6" fill="currentColor" fillOpacity="0.22" />
      <path d="M3.5 19.5a6 6 0 0 1 12 0" fill="currentColor" fillOpacity="0.18" stroke="none" />
      <path d="M3.5 19.5a6 6 0 0 1 12 0" />
      <path d="m16.2 11.4 1.8 1.9 3.4-3.7" />
    </svg>
  );
}

export function DuotoneLandmark({ size = 22, className = '', ...rest }) {
  return (
    <svg {...svgProps(size, className, rest)}>
      <path d="M3 9.5 12 4l9 5.5H3Z" fill="currentColor" fillOpacity="0.22" />
      <path d="M5.5 12.2v5.6M9.8 12.2v5.6M14.2 12.2v5.6M18.5 12.2v5.6" />
      <path d="M3.5 20h17" />
    </svg>
  );
}

export function DuotoneBriefcase({ size = 22, className = '', ...rest }) {
  return (
    <svg {...svgProps(size, className, rest)}>
      <rect x="3" y="7" width="18" height="12.5" rx="2.8" fill="currentColor" fillOpacity="0.2" stroke="none" />
      <rect x="3" y="7" width="18" height="12.5" rx="2.8" />
      <path d="M8.5 7V5.4a1.9 1.9 0 0 1 1.9-1.9h3.2a1.9 1.9 0 0 1 1.9 1.9V7M3 12.5h18" />
    </svg>
  );
}

export function DuotoneCalendarClock({ size = 22, className = '', ...rest }) {
  return (
    <svg {...svgProps(size, className, rest)}>
      <rect x="3.5" y="5" width="16" height="14.5" rx="2.8" fill="currentColor" fillOpacity="0.18" stroke="none" />
      <path d="M19.5 10.5V7.8A2.8 2.8 0 0 0 16.7 5H6.3A2.8 2.8 0 0 0 3.5 7.8v8.9a2.8 2.8 0 0 0 2.8 2.8h4.2" />
      <path d="M8 3.2v3.3M15 3.2v3.3M3.5 9.5h16" />
      <circle cx="16.5" cy="16.5" r="4" fill="currentColor" fillOpacity="0.22" />
      <path d="M16.5 14.8v1.9l1.2.8" />
    </svg>
  );
}

export function DuotoneCalendarCheck({ size = 22, className = '', ...rest }) {
  return (
    <svg {...svgProps(size, className, rest)}>
      <rect x="3.5" y="5" width="17" height="15" rx="2.8" fill="currentColor" fillOpacity="0.18" stroke="none" />
      <rect x="3.5" y="5" width="17" height="15" rx="2.8" />
      <path d="M8 3.2v3.3M16 3.2v3.3M3.5 9.5h17" />
      <path d="m8.8 14.7 2.2 2.2 4.3-4.3" />
    </svg>
  );
}

export function DuotoneFileText({ size = 22, className = '', ...rest }) {
  return (
    <svg {...svgProps(size, className, rest)}>
      <path d="M6 3.2h8l4.5 4.5v12.1a1.5 1.5 0 0 1-1.5 1.5H6a1.5 1.5 0 0 1-1.5-1.5V4.7A1.5 1.5 0 0 1 6 3.2Z" fill="currentColor" fillOpacity="0.18" stroke="none" />
      <path d="M6 3.2h8l4.5 4.5v12.1a1.5 1.5 0 0 1-1.5 1.5H6a1.5 1.5 0 0 1-1.5-1.5V4.7A1.5 1.5 0 0 1 6 3.2Z" />
      <path d="M13.5 3.4V8h4.6M8.5 12.2h7M8.5 16h5" />
    </svg>
  );
}

export function DuotoneRoute({ size = 22, className = '', ...rest }) {
  return (
    <svg {...svgProps(size, className, rest)}>
      <circle cx="6.2" cy="17.8" r="2.6" fill="currentColor" fillOpacity="0.24" />
      <circle cx="17.8" cy="6.2" r="2.6" fill="currentColor" fillOpacity="0.24" />
      <path d="M8.8 17.8h4.2a3 3 0 0 0 0-6H11a3 3 0 0 1 0-6h4.2" />
    </svg>
  );
}

export function DuotoneMapPin({ size = 22, className = '', ...rest }) {
  return (
    <svg {...svgProps(size, className, rest)}>
      <path d="M12 21.2s6.8-5.4 6.8-10.7a6.8 6.8 0 1 0-13.6 0c0 5.3 6.8 10.7 6.8 10.7Z" fill="currentColor" fillOpacity="0.2" />
      <circle cx="12" cy="10.4" r="2.4" fill="currentColor" fillOpacity="0.22" />
    </svg>
  );
}

export function DuotoneCalculator({ size = 20, className = '', ...rest }) {
  return (
    <svg {...svgProps(size, className, rest)}>
      <rect x="4.5" y="3" width="15" height="18" rx="3" fill="currentColor" fillOpacity="0.18" stroke="none" />
      <rect x="4.5" y="3" width="15" height="18" rx="3" />
      <rect x="8" y="6.3" width="8" height="3.2" rx="1" fill="currentColor" fillOpacity="0.24" />
      <path d="M8.5 13h.01M12 13h.01M15.5 13h.01M8.5 16.5h.01M12 16.5h.01M15.5 16.5h.01" strokeWidth="2.1" />
    </svg>
  );
}

export function DuotoneMessage({ size = 20, className = '', ...rest }) {
  return (
    <svg {...svgProps(size, className, rest)}>
      <path d="M4 6.2A2.8 2.8 0 0 1 6.8 3.4h10.4A2.8 2.8 0 0 1 20 6.2v7.2a2.8 2.8 0 0 1-2.8 2.8h-5.8l-4.2 3.4v-3.4h-.4A2.8 2.8 0 0 1 4 13.4Z" fill="currentColor" fillOpacity="0.18" stroke="none" />
      <path d="M4 6.2A2.8 2.8 0 0 1 6.8 3.4h10.4A2.8 2.8 0 0 1 20 6.2v7.2a2.8 2.8 0 0 1-2.8 2.8h-5.8l-4.2 3.4v-3.4h-.4A2.8 2.8 0 0 1 4 13.4Z" />
      <path d="M8.5 9.8h7" />
    </svg>
  );
}

export function DuotoneCheck({ size = 14, className = '', emerald = false, ...rest }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={emerald ? '#10b981' : 'currentColor'}
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className ? `fp-duotone-ic ${className}` : 'fp-duotone-ic'}
      aria-hidden="true"
      {...rest}
    >
      <path d="m5 12.5 4.8 4.8L19.5 7.5" />
    </svg>
  );
}
