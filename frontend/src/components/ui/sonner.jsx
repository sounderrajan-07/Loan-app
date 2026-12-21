import React from 'react';
import { Toaster as Sonner } from 'sonner';
import { useTheme } from '@/context/ThemeContext';

/** Stacked Sonner toasts (collapsible on hover) themed to FinancePro. */
export function Toaster() {
  const { isDark } = useTheme();
  return (
    <Sonner
      theme={isDark ? 'dark' : 'light'}
      position="top-center"
      richColors
      visibleToasts={3}
      expand={false}
      closeButton
      toastOptions={{
        style: {
          background: 'var(--glass-bg)',
          color: 'var(--text-primary)',
          border: '1px solid var(--border)',
        },
      }}
    />
  );
}
