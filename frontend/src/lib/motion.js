import { useReducedMotion as useMotionReducedMotion } from 'motion/react';

/**
 * FinancePro motion tokens, mirrored from designSystem.css:
 *   --dur-fast: 120ms, --dur: 170ms, --dur-slow: 240ms
 *   --ease: cubic-bezier(0.4, 0, 0.2, 1)
 *   --ease-out: cubic-bezier(0.16, 1, 0.3, 1)
 * All UI-feedback durations stay under 300ms and only transform/opacity
 * (plus SVG pathLength for charts) are animated.
 */
export const DUR = {
  fast: 0.14,
  base: 0.24,
  slow: 0.5,
  chart: 0.75,
  bar: 0.8,
};

export const EASE = {
  standard: [0.4, 0, 0.2, 1],
  out: [0.22, 1, 0.36, 1],
  calm: [0.22, 1, 0.36, 1],
};

export const SPRING = {
  press: { type: 'spring', stiffness: 500, damping: 30, mass: 0.6 },
  layout: { type: 'spring', stiffness: 420, damping: 34, mass: 0.8 },
  reveal: { type: 'spring', stiffness: 260, damping: 28, mass: 0.9 },
  sheet: { type: 'spring', stiffness: 320, damping: 32, mass: 0.9 },
  shake: { type: 'spring', stiffness: 520, damping: 18, mass: 0.7 },
};

export const TWEEN = {
  fast: { duration: DUR.fast, ease: EASE.standard },
  base: { duration: DUR.base, ease: EASE.calm },
  out: { duration: DUR.slow, ease: EASE.calm },
  popover: { duration: 0.26, ease: EASE.calm },
};

/** Wrapper around Motion's reduced-motion hook (prefers-reduced-motion). */
export function useReducedMotion() {
  return useMotionReducedMotion() ?? false;
}

/** Return a transition, or an instant one when reduced motion is preferred. */
export function motionTransition(reduced, transition = TWEEN.base) {
  if (reduced) return { duration: 0 };
  return transition;
}

export const staggerContainer = (reduced) => ({
  hidden: {},
  show: {
    transition: reduced
      ? {}
      : { staggerChildren: 0.08, delayChildren: 0.03 },
  },
});

export const staggerItem = (reduced) => ({
  hidden: reduced ? { opacity: 1 } : { opacity: 0, y: 12 },
  show: reduced
    ? { opacity: 1 }
    : { opacity: 1, y: 0, transition: { duration: DUR.slow, ease: EASE.calm } },
});
