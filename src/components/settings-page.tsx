"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { defaultSettings, exportAppData, getSettings, importAppData, resetAppData, updateSettings, type PrayerSettings } from "@/lib/storage";

export function SettingsPage() {
  const { t } = useLanguage();
  const copy = t.pages.misc.settings;
  const [settings, setSettings] = useState<PrayerSettings>(defaultSettings);
  const [message, setMessage] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => { const frame = requestAnimationFrame(() => setSettings(getSettings())); return () => cancelAnimationFrame(frame); }, []);

  const update = (patch: Partial<PrayerSettings>) => { updateSettings(patch); setSettings(getSettings()); setMessage(copy.saved); };

  function exportData() {
    const blob = new Blob([JSON.stringify(exportAppData(), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
    anchor.href = url; anchor.download = `saei-backup-${new Date().toISOString().slice(0, 10)}.json`; anchor.click(); URL.revokeObjectURL(url);
    setMessage(copy.exported);
  }

  async function importData(file?: File) {
    if (!file) return;
    try { const ok = importAppData(JSON.parse(await file.text())); setMessage(ok ? copy.imported : copy.invalidBackup); if (ok) setSettings(getSettings()); }
    catch { setMessage(copy.readError); }
    if (fileInput.current) fileInput.current.value = "";
  }

  return <div className="mx-auto max-w-3xl"><header className="mb-7"><p className="mb-2 text-xs font-bold text-gold">{copy.kicker}</p><h1 className="text-3xl font-bold text-primary-900 dark:text-primary-200">{copy.title}</h1><p className="mt-2 text-sm text-ink-muted dark:text-ink-night-muted">{copy.subtitle}</p></header>
    <div className="space-y-4">
      <section className="rounded-2xl border border-outline bg-surface p-5 dark:border-outline-night dark:bg-surface-night"><h2 className="text-lg font-bold">{copy.appearance}</h2><div className="mt-4 flex flex-wrap gap-2"><button onClick={() => update({ theme: "light" })} aria-pressed={settings.theme === "light"} className={`min-h-11 rounded-xl px-4 text-sm font-semibold ${settings.theme === "light" ? "bg-primary-900 text-white" : "bg-surface-canvas dark:bg-surface-night-high"}`}>{copy.light}</button><button onClick={() => update({ theme: "dark" })} aria-pressed={settings.theme === "dark"} className={`min-h-11 rounded-xl px-4 text-sm font-semibold ${settings.theme === "dark" ? "bg-primary-900 text-white" : "bg-surface-canvas dark:bg-surface-night-high"}`}>{copy.dark}</button></div></section>
      <section className="rounded-2xl border border-outline bg-surface p-5 dark:border-outline-night dark:bg-surface-night"><h2 className="text-lg font-bold">{copy.quranFont}</h2><div className="mt-4 flex items-center gap-4"><input aria-label={copy.quranFontAria} type="range" min="80" max="150" step="5" value={settings.fontSize} onChange={(event) => update({ fontSize: Number(event.target.value) })} className="flex-1 accent-primary-800"/><span className="w-14 text-center text-sm">{settings.fontSize}%</span></div></section>
      <section className="rounded-2xl border border-outline bg-surface p-5 dark:border-outline-night dark:bg-surface-night"><h2 className="text-lg font-bold">{copy.dataTitle}</h2><p className="mt-2 text-sm leading-7 text-ink-muted dark:text-ink-night-muted">{copy.dataText}</p><div className="mt-4 flex flex-wrap gap-2"><button onClick={exportData} className="min-h-11 rounded-xl bg-primary-900 px-4 text-sm font-bold text-white">{copy.exportJson}</button><button onClick={() => fileInput.current?.click()} className="min-h-11 rounded-xl border border-outline px-4 text-sm font-semibold dark:border-outline-night">{copy.importBackup}</button><input ref={fileInput} type="file" accept="application/json,.json" className="sr-only" aria-label={copy.importAria} onChange={(event) => void importData(event.target.files?.[0])}/></div></section>
      <section className="rounded-2xl border border-outline bg-surface p-5 dark:border-outline-night dark:bg-surface-night"><h2 className="text-lg font-bold">{copy.eraseTitle}</h2><p className="mt-2 text-sm leading-7 text-ink-muted dark:text-ink-night-muted">{copy.eraseText}</p><button onClick={() => { if (window.confirm(copy.eraseConfirm)) { resetAppData(); setSettings(getSettings()); setMessage(copy.erased); } }} className="mt-4 min-h-11 rounded-xl border border-red-300 px-4 text-sm font-semibold text-red-700 dark:border-red-900 dark:text-red-300">{copy.eraseButton}</button></section>
      {message && <p aria-live="polite" role="status" className="rounded-xl bg-primary-100 p-3 text-sm font-semibold text-primary-900 dark:bg-surface-night-high dark:text-primary-200">{message}</p>}
    </div>
  </div>;
}
