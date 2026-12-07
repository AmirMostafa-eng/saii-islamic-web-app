"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useState } from "react";
import { getSavedTheme, saveTheme } from "@/lib/storage";

type Theme = "light" | "dark";

type ThemeContextValue = {
  theme: Theme;
  toggleTheme: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

// Layout effect on the client, effect during the prerender, so React never warns.
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // The page is prerendered light, so the first render has to be light too:
  // starting at the saved theme makes hydration disagree with the HTML. The
  // script in the root layout has already put the saved theme on <html>, and the
  // sync below copies it into React before the browser paints.
  const [theme, setTheme] = useState<Theme>("light");

  useIsomorphicLayoutEffect(() => {
    const sync = () => {
      const nextTheme: Theme = getSavedTheme() ?? "light";
      document.documentElement.classList.toggle("dark", nextTheme === "dark");
      setTheme(nextTheme);
    };
    sync();
    window.addEventListener("sakina:settings-updated", sync);
    return () => { window.removeEventListener("sakina:settings-updated", sync); };
  }, []);

  const toggleTheme = () => {
    const nextTheme = theme === "light" ? "dark" : "light";
    setTheme(nextTheme);
    document.documentElement.classList.toggle("dark", nextTheme === "dark");
    saveTheme(nextTheme);
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useTheme must be used within ThemeProvider");
  return value;
}
