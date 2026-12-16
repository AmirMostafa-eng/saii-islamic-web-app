"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { defaultSettings, exportAppData, getSettings, importAppData, resetAppData, updateSettings, type PrayerSettings } from "@/lib/storage";

const cardClass = "rounded-[22px] border border-outline bg-surface p-5 shadow-calm dark:border-outline-night dark:bg-surface-night sm:p-6";
const titleClass = "font-messiri text-[17px] font-semibold text-primary-900 dark:text-ink-night";
const tileClass = "grid size-10 shrink-0 place-items-center rounded-[14px] bg-gold-light text-gold dark:bg-surface-night-high dark:text-primary-300";
const secondaryButton = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-outline bg-surface px-4 text-sm font-semibold text-primary-900 transition hover:border-primary-300 dark:border-outline-night dark:bg-surface-night dark:text-primary-300";
const primaryButton = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-primary-700 px-4 text-sm font-bold text-white transition hover:bg-primary-900";

export function SettingsPage() {
  const [settings, setSettings] = useState<PrayerSettings>(defaultSettings);
  const [message, setMessage] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => { const frame = requestAnimationFrame(() => setSettings(getSettings())); return () => cancelAnimationFrame(frame); }, []);

  const update = (patch: Partial<PrayerSettings>) => { updateSettings(patch); setSettings(getSettings()); setMessage("تم حفظ الإعدادات على هذا الجهاز."); };

  function exportData() {
    const blob = new Blob([JSON.stringify(exportAppData(), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
    anchor.href = url; anchor.download = `saei-backup-${new Date().toISOString().slice(0, 10)}.json`; anchor.click(); URL.revokeObjectURL(url);
    setMessage("تم تنزيل نسخة بياناتك.");
  }

  async function importData(file?: File) {
    if (!file) return;
    try { const ok = importAppData(JSON.parse(await file.text())); setMessage(ok ? "تم استيراد بياناتك." : "الملف لا يبدو نسخة صالحة من سعي."); if (ok) setSettings(getSettings()); }
    catch { setMessage("تعذر قراءة الملف. تأكد من اختيار نسخة JSON صحيحة."); }
    if (fileInput.current) fileInput.current.value = "";
  }

  const themeButton = (value: "light" | "dark", label: string) => (
    <button
      onClick={() => update({ theme: value })}
      aria-pressed={settings.theme === value}
      className={`min-h-11 rounded-full px-5 text-sm font-semibold transition ${settings.theme === value ? "border-2 border-gold bg-gold-light text-gold dark:bg-surface-night-high dark:text-[#E8B04A]" : "border border-outline bg-surface-canvas text-ink-muted hover:border-gold/60 dark:border-outline-night dark:bg-surface-night-canvas dark:text-ink-night-muted"}`}
    >
      {label}
    </button>
  );

  return (
    <div className="mx-auto max-w-3xl space-y-6 lg:space-y-8">
      <div className="flex flex-col items-start gap-3 pb-5 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
        <div>
          <h1 className="font-messiri text-[26px] font-semibold leading-[1.34] text-primary-900 dark:text-ink-night">الإعدادات</h1>
          <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">تُحفظ تفضيلاتك على هذا الجهاز فقط.</p>
        </div>
      </div>

      <div className="space-y-4">
        <section className={cardClass}>
          <div className="flex items-start gap-3">
            <span className={tileClass}><Icon name="moon" className="size-5" /></span>
            <div>
              <h2 className={titleClass}>المظهر</h2>
              <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">فاتح أو داكن، ويُحفظ مع بقية إعداداتك.</p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {themeButton("light", "فاتح")}
            {themeButton("dark", "داكن")}
          </div>
        </section>

        <section className={cardClass}>
          <div className="flex items-start gap-3">
            <span className={tileClass}><Icon name="book" className="size-5" /></span>
            <div>
              <h2 className={titleClass}>حجم خط القرآن</h2>
              <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">يُطبَّق على صفحة المصحف في القرآن الكريم.</p>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-4">
            <input aria-label="حجم خط القرآن" type="range" min="80" max="150" step="5" value={settings.fontSize} onChange={(event) => update({ fontSize: Number(event.target.value) })} className="h-6 flex-1 accent-primary-700" />
            <span className="font-messiri w-14 text-center text-sm font-semibold tabular-nums text-primary-900 dark:text-ink-night">{settings.fontSize}%</span>
          </div>
        </section>

        <section className={cardClass}>
          <div className="flex items-start gap-3">
            <span className={tileClass}><Icon name="sliders" className="size-5" /></span>
            <div>
              <h2 className={titleClass}>بياناتك</h2>
              <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">نسخة احتياطية تنقل بياناتك إلى جهاز آخر.</p>
            </div>
          </div>
          <p className="mt-3 text-sm leading-7 text-ink-muted dark:text-ink-night-muted">موضع القراءة، الآيات المحفوظة، إعدادات الصلاة وتقدم الأذكار موجودة في هذا المتصفح. قد تفقدها عند حذف بيانات المتصفح أو تبديل الهاتف. نزّل نسخة احتياطية لنقلها يدوياً.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button onClick={exportData} className={primaryButton}>تصدير نسخة JSON</button>
            <button onClick={() => fileInput.current?.click()} className={secondaryButton}>استيراد نسخة</button>
            <input ref={fileInput} type="file" accept="application/json,.json" className="sr-only" aria-label="اختيار ملف نسخة احتياطية" onChange={(event) => void importData(event.target.files?.[0])} />
          </div>
        </section>

        <section className={cardClass}>
          <div className="flex items-start gap-3">
            <span className={tileClass}><Icon name="settings" className="size-5" /></span>
            <div>
              <h2 className={titleClass}>مسح بيانات الجهاز</h2>
              <p className="mt-1 text-sm text-ink-muted dark:text-ink-night-muted">سيتم حذف الإعدادات والمواضع المحفوظة وتقدم الأذكار من هذا المتصفح.</p>
            </div>
          </div>
          <button onClick={() => { if (window.confirm("هل تريد مسح كل بيانات سعي المحفوظة على هذا الجهاز؟")) { resetAppData(); setSettings(getSettings()); setMessage("تم مسح البيانات."); } }} className="mt-4 inline-flex min-h-11 items-center justify-center rounded-full border border-error/40 bg-surface px-4 text-sm font-semibold text-error transition hover:bg-error/5 dark:border-error/50 dark:bg-surface-night">مسح كل البيانات</button>
        </section>

        {message && <p aria-live="polite" role="status" className="flex items-start gap-2 rounded-[16px] border border-gold/30 bg-gold-light px-4 py-3 text-sm font-semibold leading-6 text-primary-900 dark:border-[#E8B04A]/30 dark:bg-surface-night-high dark:text-ink-night"><Icon name="sparkles" className="mt-1 size-4 shrink-0 text-gold dark:text-[#E8B04A]" /><span>{message}</span></p>}
      </div>
    </div>
  );
}
