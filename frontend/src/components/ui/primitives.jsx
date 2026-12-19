import React, { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, animate, motion } from 'motion/react';
import { DUR, EASE, SPRING, TWEEN, motionTransition, staggerContainer, staggerItem, useReducedMotion } from '@/lib/motion';
import { cn } from 'cn';
import { Check, ChevronLeft, ChevronRight, Inbox } from '../icons';
import { LoaderCircle } from 'lucide-react';
import { trText } from '../../i18n/translations';

import {
  Avatar as ShadcnAvatar,
  AvatarFallback,
} from './avatar';
import { Skeleton as ShadcnSkeleton } from './skeleton';
import { Input as ShadcnInput } from './input';
import { Progress as ShadcnProgress } from './progress';
import { Button, buttonVariants } from './button';
import {
  Pagination as ShadcnPagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
} from './pagination';
import {
  Breadcrumb as ShadcnBreadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from './breadcrumb';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from './empty';

/* FinancePro wrappers around shadcn/ui primitives.
   Props/API mirror the old src/components/ui.jsx so no caller has to change yet.
   Legacy class names are kept alongside Tailwind utilities until Phase 3 removes
   designSystem.css. */


function useAnimatedNumber(target, enabled) {
  const reduced = useReducedMotion();
  const value = Number(target || 0);
  const [display, setDisplay] = useState(reduced || !enabled ? value : 0);
  const previous = useRef(reduced || !enabled ? value : 0);
  useEffect(() => {
    if (reduced || !enabled) { setDisplay(value); previous.current = value; return undefined; }
    const controls = animate(previous.current, value, {
      duration: DUR.slow,
      ease: EASE.out,
      onUpdate: (v) => { previous.current = v; setDisplay(v); },
    });
    return () => controls.stop();
  }, [value, enabled, reduced]);
  return reduced || !enabled ? value : display;
}

/* Staggered reveal container/item (transform/opacity only). */
export function Stagger({ className = '', children, style }) {
  const reduced = useReducedMotion();
  return (
    <motion.div className={className} style={style} variants={staggerContainer(reduced)} initial="hidden" animate="show">
      {children}
    </motion.div>
  );
}

export function StaggerItem({ className = '', children, style, as = 'div' }) {
  const reduced = useReducedMotion();
  const Tag = motion[as] || motion.div;
  return (
    <Tag className={className} style={style} variants={staggerItem(reduced)}>
      {children}
    </Tag>
  );
}

/* Cross-fades skeleton -> data content. */
export function SkeletonMorph({ loading, skeleton, children }) {
  const reduced = useReducedMotion();
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={loading ? 'skeleton' : 'data'}
        initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={reduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
        transition={motionTransition(reduced, TWEEN.out)}
      >
        {loading ? skeleton : children}
      </motion.div>
    </AnimatePresence>
  );
}

function hasAmountValue(amount) {
  return amount !== null && amount !== undefined && amount !== '' && !Number.isNaN(Number(amount));
}

/* ---------- INR display (whole + faint decimals) ---------- */
export function INR({ amount, className = '', style, animateCount = true }) {
  const hasValue = hasAmountValue(amount);
  const num = useAnimatedNumber(hasValue ? amount : 0, animateCount && hasValue);
  if (!hasValue) {
    return <span className={cn('tabular', className)} style={style}>—</span>;
  }
  const sign = num < 0 ? '-' : '';
  const formatted = Math.abs(num).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const [whole, decimals] = formatted.split('.');
  return (
    <span className={cn('tabular', className)} style={style}>
      {sign}₹{whole}
      <span className="inr-decimals">.{decimals}</span>
    </span>
  );
}

/* ---------- Semantic Money display ---------- */
export function getMoneyTone({ amount, tone, status }) {
  const num = Number(amount || 0);
  if (!hasAmountValue(amount) || num === 0 || status === 'closed') return 'muted';
  if (tone) return tone;
  if (status === 'overdue' || status === 'broken') return 'overdue';
  if (status === 'paid' || status === 'fulfilled' || status === 'received') return 'received';
  if (status === 'active' || status === 'upcoming' || status === 'pending' || status === 'partially_paid') {
    return 'outstanding';
  }
  return 'muted';
}

const MONEY_TONE_CLASS = {
  overdue: 'text-money-overdue money-overdue',
  outstanding: 'text-money-outstanding money-outstanding',
  received: 'text-money-received money-received',
  muted: 'text-money-muted money-muted',
};

export function Money({
  amount,
  tone,
  status,
  decimals = false,
  prefix = '',
  alignRight = false,
  className = '',
  style,
  animateCount = false,
}) {
  const hasValue = hasAmountValue(amount);
  const num = useAnimatedNumber(hasValue ? amount : 0, animateCount && hasValue);
  const resolvedTone = getMoneyTone({ amount: hasValue ? num : undefined, tone, status });
  const toneClass = resolvedTone === 'default' ? '' : (MONEY_TONE_CLASS[resolvedTone] || '');
  const alignClass = alignRight ? 'num-right' : '';

  if (!hasValue) {
    return (
      <span className={cn('tabular', toneClass, alignClass, className)} style={style}>
        —
      </span>
    );
  }
  const sign = num < 0 ? '-' : '';

  if (decimals) {
    const formatted = Math.abs(num).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const [whole, dec] = formatted.split('.');
    return (
      <span className={cn('tabular', toneClass, alignClass, className)} style={style}>
        {prefix}{sign}₹{whole}
        <span className="inr-decimals">.{dec}</span>
      </span>
    );
  }

  return (
    <span className={cn('tabular', toneClass, alignClass, className)} style={style}>
      {prefix}{sign}₹{Math.abs(num).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
    </span>
  );
}


/* ---------- Morphing submit button: idle -> loading -> success ---------- */
export function MorphSubmitButton({
  status = 'idle',
  idleLabel,
  loadingLabel,
  successLabel,
  className = '',
  ...props
}) {
  const reduced = useReducedMotion();
  const busy = status === 'loading';
  return (
    <Button
      type="submit"
      className={cn('btn btn-primary relative overflow-hidden', className)}
      disabled={busy || props.disabled}
      {...props}
      aria-busy={busy || undefined}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={status}
          className="inline-flex items-center gap-2"
          initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
          transition={motionTransition(reduced, TWEEN.fast)}
        >
          {status === 'loading' && <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />}
          {status === 'success' && <Check size={16} aria-hidden="true" />}
          {status === 'loading' ? loadingLabel : status === 'success' ? successLabel : idleLabel}
        </motion.span>
      </AnimatePresence>
    </Button>
  );
}

/* ---------- Avatar (initials) ---------- */
export function Avatar({ name = '', size = '', className = '' }) {
  const initials = name
    .split(' ')
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <ShadcnAvatar className={cn('avatar after:hidden', size, className)}>
      <AvatarFallback className="bg-primary text-on-primary group-data-[size=sm]/avatar:text-xs">
        {initials || '?'}
      </AvatarFallback>
    </ShadcnAvatar>
  );
}

/* ---------- Skeleton ---------- */
export function Skeleton({ width = '100%', height = 14, radius, style }) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      data-slot="skeleton"
      className="skeleton animate-none rounded-sm bg-elevated"
      style={{ width, height, borderRadius: radius || undefined, ...style }}
      animate={reduced ? undefined : { opacity: [0.55, 1, 0.55] }}
      transition={reduced ? undefined : { duration: 0.9, repeat: Infinity, ease: 'easeInOut' }}
    />
  );
}

/* ---------- Empty state ---------- */
export function EmptyState({ icon: Icon = Inbox, title, hint, children }) {
  return (
    <Empty className="empty-state rounded-none">
      <EmptyHeader>
        <EmptyMedia variant="icon" className="empty-state-icon bg-elevated text-muted">
          <Icon size={22} />
        </EmptyMedia>
        {title && <EmptyTitle className="font-medium text-md">{title}</EmptyTitle>}
        {hint && <EmptyDescription className="text-sm">{hint}</EmptyDescription>}
      </EmptyHeader>
      {children && <EmptyContent>{children}</EmptyContent>}
    </Empty>
  );
}

/* ---------- Segmented control ---------- */
export function SegmentedControl({ options, value, onChange, size = '' }) {
  const reduced = useReducedMotion();
  const indicatorId = useId();
  const trackRef = useRef(null);
  const [scrollable, setScrollable] = useState(false);
  useEffect(() => {
    const el = trackRef.current;
    if (!el) return undefined;
    const update = () => setScrollable(el.scrollWidth > el.clientWidth + 1);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [options]);
  return (
    <div ref={trackRef} className={cn('segmented', scrollable && 'segmented-scrollable')}>
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <motion.button
            key={opt.value}
            type="button"
            className={cn(
              buttonVariants({ variant: 'ghost', size: 'sm' }),
              'segmented-btn relative',
              size,
              active && 'active',
            )}
            onClick={() => onChange(opt.value)}
            whileTap={reduced ? undefined : { scale: 0.97 }}
            transition={motionTransition(reduced, SPRING.press)}
          >
            {active && (
              <motion.span
                layoutId={indicatorId}
                className="pointer-events-none absolute inset-0 rounded-sm bg-elevated shadow-hover"
                transition={motionTransition(reduced, SPRING.layout)}
              />
            )}
            <span className="relative">{opt.label}</span>
          </motion.button>
        );
      })}
    </div>
  );
}

/* ---------- Search input ---------- */
export function SearchInput({ icon: Icon, value, onChange, placeholder, onSubmit, style, name, error = false }) {
  const reduced = useReducedMotion();
  const input = (
    <ShadcnInput
      error={error}
      reducedMotion={reduced}
      className="input"
      style={style}
      placeholder={placeholder}
      value={value}
      onChange={onChange}
      name={name}
    />
  );
  if (!Icon) return input;
  return (
    <div className="search-input-wrap grow">
      <Icon size={15} />
      {input}
    </div>
  );
}

/* ---------- Pagination ---------- */
export function Pagination({ page, totalPages, total, pageSize, onPageChange, lang = 'en' }) {
  if (totalPages <= 1) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  const pages = [];
  const add = (p) => pages.push(p);
  if (totalPages <= 7) {
    for (let p = 1; p <= totalPages; p++) add(p);
  } else {
    add(1);
    if (page > 3) add('…');
    const start = Math.max(2, page - 1);
    const end = Math.min(totalPages - 1, page + 1);
    for (let p = start; p <= end; p++) add(p);
    if (page < totalPages - 2) add('…');
    add(totalPages);
  }

  const pageButton = cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'page-btn');

  return (
    <div className="table-footer">
      <span>
        {from}–{to} of {total}
      </span>
      <ShadcnPagination className="pagination w-auto">
        <PaginationContent>
          <PaginationItem>
            <button
              type="button"
              className={pageButton}
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              aria-label={trText(lang, 'ui.previous_page')}
            >
              <ChevronLeft size={15} />
            </button>
          </PaginationItem>
          {pages.map((p, i) =>
            p === '…' ? (
              <PaginationItem key={`e${i}`}>
                <PaginationEllipsis className="page-btn cursor-default [&_svg]:hidden">…</PaginationEllipsis>
              </PaginationItem>
            ) : (
              <PaginationItem key={p}>
                <button
                  type="button"
                  className={cn(pageButton, p === page && 'active')}
                  onClick={() => onPageChange(p)}
                >
                  {p}
                </button>
              </PaginationItem>
            )
          )}
          <PaginationItem>
            <button
              type="button"
              className={pageButton}
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              aria-label={trText(lang, 'ui.next_page')}
            >
              <ChevronRight size={15} />
            </button>
          </PaginationItem>
        </PaginationContent>
      </ShadcnPagination>
    </div>
  );
}

/* ---------- Breadcrumb ---------- */
export function Breadcrumb({ items = [], lang = 'en' }) {
  return (
    <ShadcnBreadcrumb className="breadcrumb" aria-label={trText(lang, 'ui.breadcrumb')}>
      <BreadcrumbList>
        {items.map((it, i) => {
          const last = i === items.length - 1;
          return (
            <React.Fragment key={i}>
              {i > 0 && (
                <BreadcrumbSeparator className="opacity-60">
                  <ChevronRight size={13} />
                </BreadcrumbSeparator>
              )}
              <BreadcrumbItem>
                {last ? (
                  <BreadcrumbPage className="breadcrumb-current">{it.label}</BreadcrumbPage>
                ) : (
                  <BreadcrumbLink
                    href={it.href || '#'}
                    onClick={(e) => {
                      if (it.onClick) {
                        e.preventDefault();
                        it.onClick();
                      }
                    }}
                  >
                    {it.label}
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
            </React.Fragment>
          );
        })}
      </BreadcrumbList>
    </ShadcnBreadcrumb>
  );
}

/* ---------- Horizontal progress bar ---------- */
export function ProgressBar({ value = 0, max = 100, color = 'var(--primary)', height = 6 }) {
  const pct = Math.min(100, max ? (value / max) * 100 : 0);
  return (
    <ShadcnProgress
      value={pct}
      className="kpi-bar-track bg-elevated [&_[data-slot=progress-indicator]]:bg-[var(--fp-progress-color)]"
      style={{ height, '--fp-progress-color': color }}
    />
  );
}
