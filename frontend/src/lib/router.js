import { useEffect, useState } from 'react';

// Tiny path router (D2): history pushState + popstate. No dependency.
// Public/auth routes are matched here; the authenticated app shell keeps
// its existing state-based views (legacy paths map onto tabs in App.jsx).

export function currentPath() {
  if (typeof window === 'undefined') return '/';
  const path = window.location.pathname || '/';
  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}

export function navigate(path, { replace = false } = {}) {
  if (typeof window === 'undefined') return;
  if (currentPath() === path) return;
  if (replace) {
    window.history.replaceState({}, '', path);
  } else {
    window.history.pushState({}, '', path);
  }
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo({ top: 0 });
}

export function usePathRoute() {
  const [path, setPath] = useState(currentPath);
  useEffect(() => {
    const onPop = () => setPath(currentPath());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  return path;
}

export const PUBLIC_ROUTES = new Set([
  '/',
  '/login',
  '/customer-login',
  '/customer/login',
  '/borrower/login',
  '/borrower/portal',
  '/staff/login',
  '/privacy',
  '/terms',
  '/grievance',
  '/contact',
  '/calculator',
  '/faq',
]);

export const NOTIFICATION_ROUTES = new Set([
  '/notifications',
  '/customer/notifications',
]);

// Legacy app URLs (pre-router bookmarks). Logged-out visits redirect to
// the matching login with a path-only return target; logged-in visits
// open the corresponding app tab.
export const LEGACY_APP_PATHS = {
  '/dashboard': 'dashboard',
  '/admin': 'settings',
  '/customers': 'customers',
  '/loans': 'loans',
  '/payments': 'payments',
  '/cashbook': 'cashbook',
  '/reports': 'reports',
  '/settings': 'settings',
  '/audit': 'audit',
  '/branches': 'branches',
  '/communications': 'communications',
  '/calculator-app': 'calculator',
  '/organizations': 'organizations',
  '/loan-requests': 'loan_requests',
};
