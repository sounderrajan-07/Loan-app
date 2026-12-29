import React, { useState } from 'react';
import { motion } from 'motion/react';
import { DUR, EASE, useReducedMotion } from '@/lib/motion';
import { trText } from '../../i18n/translations';

/* ============================================================================
   CHARTS — lightweight, dependency-free SVG components
   ============================================================================ */

/* ---------- Shared tooltip pill ---------- */
function ChartTip({ left, top, text }) {
  if (!text) return null;
  return (
    <span
      className="chart-tip"
      style={{ left: `${left}%`, top: `${top}%` }}
      role="status"
    >
      {text}
    </span>
  );
}

/* ---------- Sparkline ---------- */
export function Sparkline({ data = [], width = 120, height = 32, color = 'var(--primary)' }) {
  const reduced = useReducedMotion();
  if (!data.length) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const stepX = width / Math.max(1, data.length - 1);
  const pts = data.map((d, i) => {
    const x = i * stepX;
    const y = height - 2 - ((d - min) / range) * (height - 4);
    return [x, y];
  });
  const path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  const area = `${path} L ${width} ${height} L 0 ${height} Z`;
  const gid = `spark-${Math.random().toString(36).slice(2, 8)}`;
  return (
    <svg width={width} height={height} className="chart-area" aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.35" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <motion.path d={area} fill={`url(#${gid})`} initial={reduced ? undefined : { opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true, amount: 0.4 }} transition={{ duration: DUR.slow, ease: EASE.out }} />
      <motion.path d={path} className="chart-line" style={{ stroke: color }} initial={reduced ? undefined : { pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true, amount: 0.4 }} transition={{ duration: DUR.slow, ease: EASE.out }} />
    </svg>
  );
}

/* ---------- Line / Area chart ---------- */
export function LineChart({
  series = [],
  labels = [],
  height = 220,
  formatValue = (v) => v,
  formatX = (l) => l,
  tooltipFormat,
  tooltipLabels = [],
  ariaLabel,
  lang = 'en',
}) {
  const reduced = useReducedMotion();
  const [active, setActive] = useState(null);
  // series: [{ name, color, data: [numbers] }]
  const width = 720;
  const padL = 52;
  const padR = 16;
  const padT = 14;
  const padB = 26;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const allValues = series.flatMap((s) => s.data);
  if (!allValues.length) return null;
  const max = Math.max(...allValues, 1);
  const min = 0;
  const range = max - min || 1;

  const n = labels.length || series[0]?.data.length || 1;
  const stepX = innerW / Math.max(1, n - 1);
  const xFor = (i) => padL + i * stepX;
  const yFor = (v) => padT + innerH - ((v - min) / range) * innerH;

  // Y grid lines (4 ticks)
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => min + range * t);

  const chartLabel = ariaLabel || trText(lang, 'ui.chart');
  return (
    <div className="chart-scroll" tabIndex={0} role="region" aria-label={ariaLabel || trText(lang, 'ui.chart_scroll_hint')}>
      <svg viewBox={`0 0 ${width} ${height}`} className="chart-area" preserveAspectRatio="none" role="img" aria-label={chartLabel}>
        <defs>
          <linearGradient id="chart-gradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.32" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t, i) => {
          const y = yFor(t);
          return (
            <g key={i}>
              <line className="chart-grid-line" x1={padL} y1={y} x2={width - padR} y2={y} />
              <text className="chart-axis-label" x={padL - 8} y={y + 3} textAnchor="end">
                {formatValue(Math.round(t))}
              </text>
            </g>
          );
        })}
        {series.map((s, si) => {
          const pts = s.data.map((d, i) => `${xFor(i).toFixed(1)} ${yFor(d).toFixed(1)}`);
          const path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p}`).join(' ');
          const gid = `lc-${si}-${Math.random().toString(36).slice(2, 7)}`;
          const area = `${path} L ${xFor(s.data.length - 1)} ${padT + innerH} L ${xFor(0)} ${padT + innerH} Z`;
          return (
            <g key={si}>
              {series.length === 1 && (
                <path className={reduced ? '' : 'chart-area-fill'} d={area} fill={`url(#${gid})`} />
              )}
              <defs>
                <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={s.color} stopOpacity="0.3" />
                  <stop offset="100%" stopColor={s.color} stopOpacity="0" />
                </linearGradient>
              </defs>
              <path
                className={reduced ? '' : 'chart-line-draw'}
                d={path}
                pathLength="1"
                fill="none"
                stroke={s.color}
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
                style={reduced ? undefined : { animationDelay: `${si * 60}ms` }}
              />
              {s.data.map((d, i) => {
                const isActive = active?.si === si && active?.i === i;
                const label = `${tooltipLabels[i] || labels[i] || `#${i + 1}`} · ${(tooltipFormat || formatValue)(d)}`;
                return (
                  <g key={i}>
                    {isActive && (
                      <line className="chart-guide" x1={xFor(i)} x2={xFor(i)} y1={padT} y2={padT + innerH} />
                    )}
                    {isActive && (
                      <circle
                        className="chart-point-ring"
                        cx={xFor(i)}
                        cy={yFor(d)}
                        r="9"
                        fill="none"
                        stroke={s.color}
                        strokeWidth="1.5"
                        opacity="0.4"
                      />
                    )}
                    <circle
                      cx={xFor(i)}
                      cy={yFor(d)}
                      r={isActive ? 5 : 2.5}
                      fill={isActive ? s.color : 'var(--bg-card)'}
                      stroke={s.color}
                      strokeWidth="1.5"
                      tabIndex={0}
                      aria-label={label}
                      onPointerEnter={() => setActive({ si, i, label, x: xFor(i), y: yFor(d) })}
                      onPointerLeave={() => setActive(null)}
                      onFocus={() => setActive({ si, i, label, x: xFor(i), y: yFor(d) })}
                      onBlur={() => setActive(null)}
                      onClick={() => setActive({ si, i, label, x: xFor(i), y: yFor(d) })}
                    />
                  </g>
                );
              })}
            </g>
          );
        })}
        {labels.map((l, i) => (
          <text key={i} className="chart-axis-label" x={xFor(i)} y={height - 8} textAnchor="middle">
            {formatX(l)}
          </text>
        ))}
      </svg>
      <ChartTip
        left={active ? (active.x / width) * 100 : 0}
        top={active ? (active.y / height) * 100 : 0}
        text={active?.label}
      />
      {series.length > 1 && (
        <div className="chart-legend" style={{ marginTop: 8 }}>
          {series.map((s) => (
            <span key={s.name} className="chart-legend-item">
              <span className="chart-legend-dot" style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- Bar chart ---------- */
export function BarChart({
  data = [],
  height = 220,
  color = 'var(--primary)',
  formatValue = (v) => v,
  ariaLabel,
  lang = 'en',
}) {
  const reduced = useReducedMotion();
  const [active, setActive] = useState(null);
  // data: [{ label, value, color? }]
  const width = 720;
  const padL = 52;
  const padR = 16;
  const padT = 14;
  const padB = 30;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  if (!data.length) return null;
  const max = Math.max(...data.map((d) => d.value), 1);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => max * t);
  const barW = (innerW / data.length) * 0.55;
  const gap = (innerW / data.length) * 0.45;

  const chartLabel = ariaLabel || trText(lang, 'ui.chart');
  return (
    <div className="chart-scroll" tabIndex={0} role="region" aria-label={ariaLabel || trText(lang, 'ui.chart_scroll_hint')}>
      <svg viewBox={`0 0 ${width} ${height}`} className="chart-area" preserveAspectRatio="none" role="img" aria-label={chartLabel}>
        {ticks.map((t, i) => {
          const y = padT + innerH - (t / max) * innerH;
          return (
            <g key={i}>
              <line className="chart-grid-line" x1={padL} y1={y} x2={width - padR} y2={y} />
              <text className="chart-axis-label" x={padL - 8} y={y + 3} textAnchor="end">
                {formatValue(Math.round(t))}
              </text>
            </g>
          );
        })}
        {data.map((d, i) => {
          const h = (d.value / max) * innerH;
          const x = padL + i * (barW + gap) + gap / 2;
          const y = padT + innerH - h;
          return (
            <g key={i}>
              <motion.rect
                x={x}
                y={y}
                width={barW}
                height={h}
                rx="3"
                fill={d.color || color}
                opacity={active !== null && active !== i ? 0.45 : 1}
                style={{ transformBox: 'fill-box', transformOrigin: '50% 100%', cursor: 'pointer' }}
                initial={reduced ? undefined : { scaleY: 0 }}
                whileInView={{ scaleY: 1 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={reduced ? { duration: 0 } : { duration: DUR.chart, ease: EASE.calm, delay: i * 0.045 }}
                tabIndex={0}
                aria-label={`${d.label} · ${formatValue(d.value)}`}
                onPointerEnter={() => setActive(i)}
                onPointerLeave={() => setActive(null)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                onClick={() => setActive(i)}
              />
              <text className="chart-axis-label" x={x + barW / 2} y={height - 10} textAnchor="middle">
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>
      <ChartTip
        left={active !== null ? ((padL + active * (barW + gap) + gap / 2 + barW / 2) / width) * 100 : 0}
        top={active !== null ? ((padT + innerH - (data[active].value / max) * innerH) / height) * 100 : 0}
        text={active !== null ? `${data[active].label} · ${formatValue(data[active].value)}` : null}
      />
    </div>
  );
}

/* ---------- Donut chart ---------- */
export function DonutChart({ data = [], size = 160, thickness = 14, centerLabel, centerValue, ariaLabel, lang = 'en' }) {
  const reduced = useReducedMotion();
  const [active, setActive] = useState(null);
  // data: [{ label, value, color }]
  const total = data.reduce((s, d) => s + (d.value || 0), 0);
  const shares = data.map((d) => (total > 0 ? Math.round(((d.value || 0) / total) * 100) : 0));
  if (total > 0 && shares.length > 0) {
    const others = shares.slice(0, -1).reduce((s, n) => s + n, 0);
    shares[shares.length - 1] = Math.max(0, 100 - others);
  }
  const radius = (size - thickness) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const circumference = 2 * Math.PI * radius;
  const activeDatum = active !== null ? data[active] : null;
  const displayValue = activeDatum ? String(activeDatum.value) : centerValue;
  const displayLabel = activeDatum ? `${activeDatum.label} · ${shares[active]}%` : centerLabel;

  let offset = 0;
  return (
    <div className="donut-chart-row" style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap', justifyContent: 'center' }}>
      <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
        <svg width={size} height={size} role="img" aria-label={ariaLabel || centerLabel || trText(lang, 'ui.chart')}>
          <circle cx={cx} cy={cy} r={radius} className="donut-track" strokeWidth={thickness} />
          {total > 0 &&
            data.map((d, i) => {
              const frac = (d.value || 0) / total;
              const len = frac * circumference;
              const seg = (
                <motion.circle
                  key={i}
                  cx={cx}
                  cy={cy}
                  r={radius}
                  className="donut-seg"
                  stroke={d.color}
                  strokeWidth={active === i ? thickness + 4 : thickness}
                  opacity={active !== null && active !== i ? 0.45 : 1}
                  strokeDasharray={`${len} ${circumference - len}`}
                  strokeDashoffset={-offset}
                  transform={`rotate(-90 ${cx} ${cy})`}
                  tabIndex={0}
                  aria-label={`${d.label} · ${shares[i]}%`}
                  onPointerEnter={() => setActive(i)}
                  onPointerLeave={() => setActive(null)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                  onClick={() => setActive(i)}
                  initial={reduced ? { strokeDashoffset: -offset } : { strokeDashoffset: -offset + len, opacity: 0.45 }}
                  animate={{ strokeDashoffset: -offset, opacity: active !== null && active !== i ? 0.45 : 1 }}
                  transition={reduced ? { duration: 0 } : { duration: DUR.chart, ease: EASE.calm, delay: i * 0.06 }}
                />
              );
              offset += len;
              return seg;
            })}
        </svg>
        <ChartTip
          left={50}
          top={0}
          text={active !== null ? `${data[active].label} · ${data[active].value} · ${shares[active]}%` : null}
        />
        {(displayLabel || displayValue) && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              pointerEvents: 'none',
            }}
          >
            {displayValue && (
              <div className="tabular" style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.1 }}>
                {displayValue}
              </div>
            )}
            {displayLabel && (
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{displayLabel}</div>
            )}
          </div>
        )}
      </div>
      {data.length > 0 && (
        <div className="stack stack-gap-2 donut-legend">
          {data.map((d, i) => (
            <div
              key={i}
              className="row row-gap-2"
              style={{ justifyContent: 'space-between', opacity: active !== null && active !== i ? 0.55 : 1 }}
              onPointerEnter={() => setActive(i)}
              onPointerLeave={() => setActive(null)}
              onClick={() => setActive(i)}
            >
              <span className="chart-legend-item">
                <span className="chart-legend-dot" style={{ background: d.color }} />
                {d.label}
              </span>
              <span className="tabular text-sm font-semibold">
                {shares[i]}%
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
