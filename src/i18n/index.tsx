import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Language } from '../types';
import en from './en';
import fr, { type Translations } from './fr';

const UI_LANG_KEY = 'va_ui_language';
const AI_LANG_KEY = 'va_ai_language';

const DICTIONARIES: Record<Language, Translations> = { fr, en };

interface I18nContextValue {
  uiLanguage: Language;
  aiLanguage: Language;
  setUiLanguage: (lang: Language) => void;
  setAiLanguage: (lang: Language) => void;
  t: Translations;
  formatDate: (iso: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function readStoredLanguage(key: string, fallback: Language): Language {
  try {
    const val = localStorage.getItem(key);
    if (val === 'fr' || val === 'en') return val;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [uiLanguage, setUiLanguageState] = useState<Language>(() => readStoredLanguage(UI_LANG_KEY, 'fr'));
  const [aiLanguage, setAiLanguageState] = useState<Language>(() => readStoredLanguage(AI_LANG_KEY, 'fr'));

  const setUiLanguage = useCallback((lang: Language) => {
    setUiLanguageState(lang);
    try {
      localStorage.setItem(UI_LANG_KEY, lang);
    } catch {
      // ignore storage errors
    }
  }, []);

  const setAiLanguage = useCallback((lang: Language) => {
    setAiLanguageState(lang);
    try {
      localStorage.setItem(AI_LANG_KEY, lang);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = uiLanguage;
  }, [uiLanguage]);

  const formatDate = useCallback(
    (iso: string) => {
      try {
        return new Intl.DateTimeFormat(uiLanguage === 'fr' ? 'fr-FR' : 'en-US', {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(new Date(iso));
      } catch {
        return iso;
      }
    },
    [uiLanguage]
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      uiLanguage,
      aiLanguage,
      setUiLanguage,
      setAiLanguage,
      t: DICTIONARIES[uiLanguage],
      formatDate,
    }),
    [uiLanguage, aiLanguage, setUiLanguage, setAiLanguage, formatDate]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used within I18nProvider');
  return ctx;
}
