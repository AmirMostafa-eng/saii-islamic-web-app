"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { getSavedTheme, saveTheme } from "@/lib/storage";

type Theme = "light" | "dark";

type ThemeContextValue = {
  theme: Theme;
  toggleTheme: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

/** The theme the bootstrap script in the root layout already put on <html>. */
function themeFromDocument(): Theme {
  if (typeof document === "undefined") return "light";
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>(themeFromDocument);

  useEffect(() => {
    const sync = () => {
      const nextTheme: Theme = getSavedTheme() ?? "light";
      document.documentElement.classList.toggle("dark", nextTheme === "dark");
      setTheme(nextTheme);
    };
    const frame = window.requestAnimationFrame(sync);
    window.addEventListener("sakina:settings-updated", sync);
    return () => { window.cancelAnimationFrame(frame); window.removeEventListener("sakina:settings-updated", sync); };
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
