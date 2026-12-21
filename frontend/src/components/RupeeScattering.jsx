import React from 'react';

const NOTES = [
  [3, 8, -18, 0.72, 500], [20, 5, 14, 0.88, 200], [40, 8, -8, 0.66, 100],
  [66, 5, 19, 0.72, 50], [83, 14, -12, 0.78, 500], [10, 26, 21, 0.62, 100],
  [31, 25, -24, 0.84, 200], [54, 27, 8, 0.68, 500], [75, 31, -17, 0.74, 100],
  [1, 45, 11, 0.70, 50], [20, 44, -9, 0.82, 500], [44, 47, 23, 0.63, 200],
  [64, 45, -21, 0.88, 100], [84, 48, 14, 0.68, 500], [7, 64, -13, 0.78, 200],
  [29, 65, 18, 0.65, 50], [52, 63, -7, 0.84, 500], [74, 67, 22, 0.68, 100],
  [16, 83, 13, 0.70, 500], [40, 84, -19, 0.82, 200], [62, 82, 9, 0.72, 50],
  [84, 84, -15, 0.78, 500],
];

const SYMBOLS = [
  [12, 16, -12, 0.62], [36, 16, 17, 0.50], [58, 17, -8, 0.58], [89, 28, 12, 0.54],
  [13, 54, 15, 0.52], [39, 56, -14, 0.60], [58, 74, 9, 0.52], [91, 61, -17, 0.58],
  [31, 91, 12, 0.50], [72, 91, -11, 0.55],
];

export default function RupeeScattering() {
  return (
    <div className="rupee-note-field" aria-hidden="true">
      <svg className="rupee-note-defs" width="0" height="0" focusable="false">
        <defs>
          <linearGradient id="fpNoteGradientLight" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.82" />
            <stop offset="55%" stopColor="#DCEEFB" stopOpacity="0.72" />
            <stop offset="100%" stopColor="#B9DEF6" stopOpacity="0.68" />
          </linearGradient>
          <linearGradient id="fpNoteGradientDark" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#333333" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#1E1E1E" stopOpacity="0.45" />
          </linearGradient>
        </defs>
      </svg>
      {NOTES.map(([x, y, rotation, scale, denomination], index) => (
        <span
          className="rupee-note"
          key={`note-${index}`}
          style={{
            left: `${x}%`,
            top: `${y}%`,
            '--rot': `${rotation}deg`,
            '--sc': scale,
            '--dx': `${index % 2 ? '-' : ''}${12 + (index % 5) * 3}px`,
            '--dy': `${index % 3 ? '-' : ''}${10 + (index % 4) * 3}px`,
            '--dur': `${18 + (index % 7) * 2}s`,
            '--delay': `${-1 * (index % 11)}s`,
          }}
        >
          <svg width="160" height="78" viewBox="0 0 160 78" fill="none">
            <path className="note-stroke" strokeWidth="1.6" d="M12 18 C48 4, 112 28, 148 12 L154 58 C116 74, 52 50, 6 66 Z" />
            <path className="note-detail" strokeWidth="1" d="M20 24 C50 13, 108 33, 141 19 L145 53 C112 67, 54 47, 14 59 Z" />
            <ellipse className="note-detail" cx="79" cy="40" rx="20" ry="16" strokeWidth="1.1" />
            <circle className="note-detail" cx="79" cy="40" r="10.5" strokeWidth="0.9" strokeDasharray="3 2" />
            <text className="note-symbol" x="25" y="42" fontSize="11" fontWeight="700" fontFamily="Inter, sans-serif">₹{denomination}</text>
            <text className="note-symbol" x="112" y="42" fontSize="11" fontWeight="700" fontFamily="Inter, sans-serif">₹{denomination}</text>
          </svg>
        </span>
      ))}
      {SYMBOLS.map(([x, y, rotation, scale], index) => (
        <span
          className="rupee-note rupee-note-symbol"
          key={`symbol-${index}`}
          style={{
            left: `${x}%`,
            top: `${y}%`,
            '--rot': `${rotation}deg`,
            '--sc': scale,
            '--dx': `${index % 2 ? '-' : ''}10px`,
            '--dy': `${index % 3 ? '-' : ''}12px`,
            '--dur': `${20 + (index % 5) * 2}s`,
            '--delay': `${-1 * (index % 9)}s`,
          }}
        >
          <svg width="42" height="52" viewBox="0 0 42 52" fill="none">
            <text className="note-symbol" x="5" y="42" fontSize="44" fontWeight="700" fontFamily="Inter, sans-serif">₹</text>
          </svg>
        </span>
      ))}
    </div>
  );
}
