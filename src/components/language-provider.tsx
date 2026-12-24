"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useState } from "react";
import {
  defaultLocale,
  dirForLocale,
  getDictionary,
  getStoredLocale,
  saveLocale,
  type Dictionary,
  type Locale,
} from "@/lib/i18n";

type LanguageContextValue = {
  locale: Locale;
  dir: "rtl" | "ltr";
  t: Dictionary;
  setLocale: (locale: Locale) => void;
  toggleLocale: () => void;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

// Layout effect on the client, effect during the prerender, so React never warns.
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

function applyToDocument(locale: Locale) {
  document.documentElement.lang = locale;
  document.documentElement.dir = dirForLocale(locale);
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  // The page is prerendered in Arabic, so the first render has to be Arabic
  // too: starting at the saved locale makes hydration disagree with the HTML.
  // The script in the root layout has already put the saved lang/dir on
  // <html>, and the sync below copies the locale into React before paint.
  const [locale, setLocaleState] = useState<Locale>(defaultLocale);

  useIsomorphicLayoutEffect(() => {
    const sync = () => {
      const next = getStoredLocale();
      applyToDocument(next);
      setLocaleState(next);
    };
    sync();
    // Keep open tabs in step when the language changes in another tab.
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener("storage", sync); };
  }, []);

  const setLocale = (next: Locale) => {
    setLocaleState(next);
    applyToDocument(next);
    saveLocale(next);
  };

  const toggleLocale = () => setLocale(locale === "ar" ? "en" : "ar");

  return (
    <LanguageContext.Provider
      value={{ locale, dir: dirForLocale(locale), t: getDictionary(locale), setLocale, toggleLocale }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const value = useContext(LanguageContext);
  if (!value) throw new Error("useLanguage must be used within LanguageProvider");
  return value;
}
