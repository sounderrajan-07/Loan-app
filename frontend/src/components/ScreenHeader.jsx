import React, { useEffect, useRef } from 'react';
import { ChevronLeft, Search, X } from 'lucide-react';
import { SegmentedControl } from './ui/primitives';

/**
 * Reusable per-screen adaptive headers. One primitive, composable variants:
 *
 *  - `standard`    Dashboard pattern (brand left + actions right). On the
 *                  authenticated shell the docked `.topbar` already IS this
 *                  header, so Dashboard renders no extra ScreenHeader;
 *                  this variant covers standalone/embedded bars.
 *  - `centered`    Settings + Customer detail: balanced 3-slot grid
 *                  (back chevron / centered truncated title / action slot).
 *  - `collapsing`  Loan Portfolio: large title that condenses on scroll into
 *                  a compact sticky bar with tabs (All/Active/Overdue/Closed).
 *  - `profile`     Customer detail summary block: avatar/initials, name,
 *                  subtitle, tabular stats row (flat, no nested card borders).
 *  - `search`      Collections: sticky rounded-full search pill with clear.
 *
 * Sticky sub-headers live inside `.workspace` (the scroll container); the
 * docked topbar is fixed grid chrome above it, so `top: var(--fp-subheader-top)`
 * (0px) sticks flush below the topbar. All sticky bars sit below the unified
 * scrim tiers (--fp-z-scrim/overlay) — modals dim them like everything else.
 */

function findScrollContainer(el) {
  let node = el?.parentElement;
  while (node && node !== document.body) {
    const style = window.getComputedStyle(node);
    if ((style.overflowY === 'auto' || style.overflowY === 'scroll') && node.scrollHeight > node.clientHeight + 4) {
      return node;
    }
    node = node.parentElement;
  }
  return document.scrollingElement || document.documentElement;
}

export function ScreenHeader({
  variant = 'standard',
  title = '',
  titleAs: TitleTag = 'h1',
  onBack,
  backLabel,
  action,
  brand,
  actions,
  tabs,
  avatar,
  avatarText = '',
  name = '',
  subtitle = '',
  stats,
  badge,
  value = '',
  onChange,
  placeholder = '',
  searchLabel = '',
  clearLabel = '',
  className = '',
}) {
  const largeRef = useRef(null);
  const barRef = useRef(null);
  const tabsRef = useRef(null);

  // Collapsing variant: drive --sh-p (0..1) from the REAL scroll container
  // (.workspace on mobile/tablet; static on desktop where the loans shell
  // does not scroll) with a rAF-throttled passive listener. No React state
  // churn per scroll frame — the CSS var is written straight to the nodes.
  useEffect(() => {
    if (variant !== 'collapsing') return undefined;
    const largeEl = largeRef.current;
    const barEl = barRef.current;
    if (!largeEl || !barEl) return undefined;
    const scroller = findScrollContainer(largeEl);
    let raf = 0;
    const COLLAPSE_DISTANCE = 120;
    const apply = () => {
      raf = 0;
      const top = scroller.scrollTop || 0;
      const p = Math.min(1, Math.max(0, top / COLLAPSE_DISTANCE));
      const v = p.toFixed(3);
      largeEl.style.setProperty('--sh-p', v);
      barEl.style.setProperty('--sh-p', v);
    };
    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(apply);
    };
    apply();
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [variant]);

  const onTabsKeyDown = (event) => {
    if (!tabs || !['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
    const buttons = Array.from(tabsRef.current?.querySelectorAll('[role="tab"]') || []);
    if (!buttons.length) return;
    const current = buttons.findIndex((b) => b.getAttribute('aria-selected') === 'true');
    let next = current;
    if (event.key === 'ArrowRight') next = (current + 1) % buttons.length;
    if (event.key === 'ArrowLeft') next = (current - 1 + buttons.length) % buttons.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = buttons.length - 1;
    event.preventDefault();
    const option = tabs.options[next];
    if (option) {
      tabs.onChange(option.value);
      buttons[next]?.focus();
    }
  };

  if (variant === 'centered') {
    return (
      <div className={`screen-header sh-centered ${className}`.trim()}>
        {onBack ? (
          <button type="button" className="sh-icon-btn" onClick={onBack} aria-label={backLabel || 'Back'}>
            <ChevronLeft size={22} aria-hidden="true" />
          </button>
        ) : (
          <span className="sh-slot" aria-hidden="true" />
        )}
        <TitleTag className="sh-centered-title tamil-text">{title}</TitleTag>
        <div className="sh-slot-end">{action || null}</div>
      </div>
    );
  }

  if (variant === 'collapsing') {
    return (
      <>
        <div className="sh-collapse-large" ref={largeRef}>
          <h1 className="sh-collapse-title tamil-text">{title}</h1>
          {action || null}
        </div>
        <div className="sh-bar" ref={barRef}>
          <span className="sh-bar-title tamil-text" aria-hidden="true">{title}</span>
          {tabs && (
            <div className="sh-tabs-wrap" ref={tabsRef} onKeyDown={onTabsKeyDown}>
              <SegmentedControl options={tabs.options} value={tabs.value} onChange={tabs.onChange} />
            </div>
          )}
        </div>
      </>
    );
  }

  if (variant === 'profile') {
    return (
      <div className={`screen-header sh-profile ${className}`.trim()}>
        {avatar || (
          <span className="sh-profile-avatar" aria-hidden="true">{avatarText}</span>
        )}
        <div className="sh-profile-main">
          <div className="sh-profile-name-row">
            <span className="sh-profile-name tamil-text">{name}</span>
            {badge || null}
          </div>
          {subtitle && <div className="sh-profile-subtitle tamil-text">{subtitle}</div>}
          {Array.isArray(stats) && stats.length > 0 && (
            <div className="sh-profile-stats">
              {stats.map((stat, index) => (
                <React.Fragment key={index}>
                  {index > 0 && <span aria-hidden="true">•</span>}
                  <span className="tabular">
                    {stat.value}
                    {stat.label ? ` ${stat.label}` : ''}
                  </span>
                </React.Fragment>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (variant === 'search') {
    return (
      <form
        className={`screen-header sh-search ${className}`.trim()}
        role="search"
        onSubmit={(event) => event.preventDefault()}
      >
        <Search size={18} className="sh-search-icon" aria-hidden="true" />
        <input
          type="search"
          className="sh-search-input tamil-text"
          value={value}
          onChange={(event) => onChange?.(event.target.value)}
          placeholder={placeholder}
          aria-label={searchLabel}
        />
        {value ? (
          <button
            type="button"
            className="sh-search-clear"
            onClick={() => onChange?.('')}
            aria-label={clearLabel || 'Clear search'}
          >
            <X size={16} aria-hidden="true" />
          </button>
        ) : null}
      </form>
    );
  }

  // variant === 'standard'
  return (
    <div className={`screen-header sh-standard ${className}`.trim()}>
      <div className="sh-standard-brand">{brand || null}</div>
      <div className="sh-standard-actions">{actions || null}</div>
    </div>
  );
}

export default ScreenHeader;
