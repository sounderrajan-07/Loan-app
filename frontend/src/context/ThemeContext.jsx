import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { Sun, Moon } from '../components/icons';
import { trText } from '../i18n/translations';

const ThemeContext = createContext(null);
const STORAGE_KEY = 'fp_theme';

function getInitialTheme() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
  } catch {
    // ignore storage errors
  }
  return 'light';
}

function resolveIsDark(mode) {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return true;
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(getInitialTheme);
  const [systemDark, setSystemDark] = useState(() => resolveIsDark('system'));

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e) => setSystemDark(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const isDark = theme === 'system' ? systemDark : theme === 'dark';

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme, isDark]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const currentlyDark = prev === 'system' ? resolveIsDark('system') : prev === 'dark';
      return currentlyDark ? 'light' : 'dark';
    });
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, isDark, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

const THEME_PROVIDER_ERROR = 'useTheme must be used within ThemeProvider';

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error(THEME_PROVIDER_ERROR);
  return ctx;
}

export function ThemeToggle({ className = '', lang = 'en' }) {
  const { isDark, toggleTheme } = useTheme();
  const label = isDark ? trText(lang, 'ui.switch_to_light_mode') : trText(lang, 'ui.switch_to_dark_mode');
  return (
    <button
      type="button"
      className={`icon-btn theme-toggle-btn ${className}`.trim()}
      onClick={toggleTheme}
      title={label}
      aria-label={label}
    >
      {isDark ? <Sun size={16} strokeWidth={1.75} /> : <Moon size={16} strokeWidth={1.75} />}
    </button>
  );
}
