import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import en from './en.js';
import hi from './hi.js';
import kn from './kn.js';

export const DICTS = { en, hi, kn };
export const LANGUAGES = [
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'hi', label: 'हिन्दी', short: 'HI' },
  { code: 'kn', label: 'ಕನ್ನಡ', short: 'KN' },
];

const STORAGE_KEY = 'fsn.lang';
const I18nContext = createContext(null);

function detectLanguage() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && DICTS[saved]) return saved;
  } catch {
    /* ignore */
  }
  const nav = (navigator.language || 'en').slice(0, 2).toLowerCase();
  if (DICTS[nav]) return nav;
  return 'en';
}

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(detectLanguage);

  const setLang = useCallback((next) => {
    if (!DICTS[next]) return;
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
    document.documentElement.lang = next;
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const t = useCallback(
    (key, vars) => {
      const dict = DICTS[lang] || en;
      let str = dict[key] ?? en[key] ?? key;
      if (vars && typeof str === 'string') {
        for (const [k, v] of Object.entries(vars)) str = str.replaceAll(`{${k}}`, String(v));
      }
      return str;
    },
    [lang],
  );

  const value = useMemo(() => ({ lang, setLang, t, languages: LANGUAGES }), [lang, setLang, t]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside <I18nProvider>');
  return ctx;
}

/**
 * Translate a server enum ("available", "animal_feed", …) when a translation
 * exists, otherwise fall back to a readable label.
 */
export function useEnumLabel() {
  const { lang } = useI18n();
  return useCallback(
    (group, value, fallback) => {
      if (!value) return fallback || '—';
      const key = `${group}.${value}`;
      const dict = DICTS[lang] || en;
      const hit = dict[key] ?? en[key];
      if (hit) return hit;
      if (fallback) return fallback;
      return String(value).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    },
    [lang],
  );
}
