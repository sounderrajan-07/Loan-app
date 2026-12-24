import { useEffect } from 'react';
import { trText } from '../i18n/translations';

let uid = 0;

function isVisible(el) {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.hasAttribute('disabled') || el.getAttribute('aria-hidden') === 'true') return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  return el.getClientRects().length > 0;
}

function getFocusable(root) {
  const selector = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ].join(',');
  return Array.from(root.querySelectorAll(selector)).filter(isVisible);
}

/**
 * Progressive enhancement for hand-rolled modals across the app:
 * dialog semantics, accessible names, close-button labels, Escape to close,
 * focus trap / focus restore, and background scroll lock.
 */
export function useModalA11y(lang = 'en') {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof MutationObserver === 'undefined') return undefined;

    let lastFocused = null;
    let activeModal = null;
    let scrollLocked = false;
    let previousOverflow = '';

    const enhance = () => {
      const firstBackdrop = document.querySelector('.modal-backdrop');
      if (!firstBackdrop && !activeModal) return;
      const backdrops = firstBackdrop ? Array.from(document.querySelectorAll('.modal-backdrop')) : [];
      // Enhance everything currently in the DOM.
      for (const backdrop of backdrops) {
        const modal = backdrop.querySelector('.modal');
        if (!modal) continue;
        if (!backdrop.dataset.a11yDialog) {
          backdrop.dataset.a11yDialog = '1';
          modal.setAttribute('role', 'dialog');
          modal.setAttribute('aria-modal', 'true');
          modal.setAttribute('tabindex', '-1');
          if (!modal.hasAttribute('aria-labelledby') && !modal.hasAttribute('aria-label')) {
            const titleEl = modal.querySelector('.modal-title, h2, h3');
            if (titleEl) {
              if (!titleEl.id) titleEl.id = `fp-dialog-title-${++uid}`;
              modal.setAttribute('aria-labelledby', titleEl.id);
            } else {
              modal.setAttribute('aria-label', trText(lang, 'ui.dialog'));
            }
          }
          for (const btn of modal.querySelectorAll('.modal-header .btn-icon, .modal-header .icon-btn, .modal-close')) {
            if (!btn.getAttribute('aria-label')) {
              btn.dataset.fpAutoLabel = '1';
              btn.setAttribute('aria-label', trText(lang, 'ui.close'));
            }
            for (const svg of btn.querySelectorAll('svg')) svg.setAttribute('aria-hidden', 'true');
          }
        } else {
          // Refresh localized labels / nameless dialog fallback when language changes.
          for (const btn of modal.querySelectorAll('.modal-header .btn-icon, .modal-header .icon-btn, .modal-close')) {
            if (btn.dataset.fpAutoLabel === '1') btn.setAttribute('aria-label', trText(lang, 'ui.close'));
            else if (!btn.getAttribute('aria-label')) {
              btn.dataset.fpAutoLabel = '1';
              btn.setAttribute('aria-label', trText(lang, 'ui.close'));
            }
          }
        }
      }

      const nextActive = backdrops.length ? backdrops[backdrops.length - 1].querySelector('.modal') : null;
      if (nextActive !== activeModal) {
        if (!nextActive) {
          if (scrollLocked) {
            document.body.style.overflow = previousOverflow;
            scrollLocked = false;
          }
          if (lastFocused && document.contains(lastFocused)) {
            try {
              lastFocused.focus({ preventScroll: true });
            } catch {
              /* ignore */
            }
          }
          lastFocused = null;
        } else {
          if (!scrollLocked) {
            previousOverflow = document.body.style.overflow;
            document.body.style.overflow = 'hidden';
            scrollLocked = true;
          }
          if (!lastFocused) lastFocused = document.activeElement;
          if (nextActive && !nextActive.contains(document.activeElement)) {
            const focusables = getFocusable(nextActive);
            const target = focusables[0] || nextActive;
            try {
              target.focus({ preventScroll: true });
            } catch {
              /* ignore */
            }
          }
        }
        activeModal = nextActive;
      }
    };

    const onKeyDown = (e) => {
      if (!document.querySelector('.modal-backdrop')) return;
      const backdrops = Array.from(document.querySelectorAll('.modal-backdrop'));
      if (!backdrops.length) return;
      const topBackdrop = backdrops[backdrops.length - 1];
      const modal = topBackdrop.querySelector('.modal');
      if (!modal) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        // Prefer the header close button so busy-state guards remain respected.
        const closeBtn = modal.querySelector('.modal-header .btn-icon, .modal-header .icon-btn, .modal-close');
        if (closeBtn && !closeBtn.disabled) closeBtn.click();
        else topBackdrop.click();
        return;
      }
      if (e.key === 'Tab') {
        const focusables = getFocusable(modal);
        if (focusables.length === 0) {
          e.preventDefault();
          modal.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (e.shiftKey) {
          if (active === first || !modal.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (active === last || !modal.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    const observer = new MutationObserver(() => enhance());
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener('keydown', onKeyDown, true);
    enhance();

    return () => {
      observer.disconnect();
      document.removeEventListener('keydown', onKeyDown, true);
      if (scrollLocked) document.body.style.overflow = previousOverflow;
    };
  }, [lang]);
}
