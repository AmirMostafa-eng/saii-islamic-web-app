"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { Logo } from "@/components/logo";
import { useTheme } from "@/components/theme-provider";
import { defaultSettings, getSettings, type PrayerSettings } from "@/lib/storage";

const navigation = [
  { href: "/", label: "الرئيسية", icon: "home" as const },
  { href: "/prayer-times", label: "مواقيت الصلاة", icon: "clock" as const },
  { href: "/qibla", label: "القبلة", icon: "compass" as const },
  { href: "/quran", label: "القرآن الكريم", icon: "book" as const },
  { href: "/azkar", label: "الأذكار", icon: "sparkles" as const },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const [settings, setSettings] = useState<PrayerSettings>(defaultSettings);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setSettings(getSettings()));
    const sync = () => setSettings(getSettings());
    window.addEventListener("sakina:settings-updated", sync);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("sakina:settings-updated", sync);
    };
  }, []);

  return (
    <div className="min-h-screen bg-surface-canvas text-ink transition-colors dark:bg-surface-night-canvas dark:text-ink-night">
      <aside className="fixed inset-y-0 right-0 z-30 hidden w-[17rem] flex-col border-l border-outline bg-surface px-5 py-7 dark:border-outline-night dark:bg-surface-night lg:flex">
        <Link href="/" className="mb-10 flex items-center gap-3 px-2" aria-label="سعي، الرئيسية">
          <Logo className="size-12" />
          <span>
            <span className="block font-brand text-3xl font-bold leading-snug text-primary-900 dark:text-primary-300">سعي</span>
            <span className="text-xs text-ink-muted dark:text-ink-night-muted">رفيقك للعبادة اليومية</span>
          </span>
        </Link>

        <nav aria-label="التنقل الرئيسي" className="space-y-1.5">
          {navigation.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-12 items-center gap-3 rounded-xl px-4 text-sm font-semibold transition-colors ${
                  active
                    ? "bg-primary-100 text-primary-900 dark:bg-surface-night-high dark:text-primary-300"
                    : "text-ink-muted hover:bg-surface-canvas hover:text-primary-900 dark:text-ink-night-muted dark:hover:bg-surface-night-high dark:hover:text-primary-300"
                }`}
              >
                <Icon name={item.icon} className="size-5" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto space-y-4 border-t border-outline pt-5 dark:border-outline-night">
          <div className="rounded-2xl border border-outline bg-surface-canvas p-4 dark:border-outline-night dark:bg-surface-night-canvas">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-primary-900 dark:text-primary-300">
              <Icon name="calendar" className="size-4 text-gold" />
              التاريخ الهجري اليوم
            </div>
            <HijriDate timezone={settings.location.timezone} />
          </div>
          <ThemeButton theme={theme} toggleTheme={toggleTheme} />
          <Link href="/settings" className="flex min-h-11 items-center gap-3 rounded-xl px-4 text-sm text-ink-muted transition hover:bg-surface-canvas hover:text-primary-900 dark:text-ink-night-muted dark:hover:bg-surface-night-high dark:hover:text-primary-300"><Icon name="settings" className="size-5"/>الإعدادات</Link>
        </div>
      </aside>

      <header className="sticky top-0 z-20 border-b border-outline bg-surface/95 px-4 py-3 backdrop-blur dark:border-outline-night dark:bg-surface-night/95 lg:hidden">
        <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-between">
          <div className="min-w-0 shrink">
            <Link href="/" className="flex items-center gap-2" aria-label="سعي، الرئيسية">
              <Logo className="size-9 shrink-0 min-[360px]:size-10" />
              <span className="font-brand text-2xl font-bold leading-none text-primary-900 dark:text-primary-300">سعي</span>
            </Link>
          </div>
          <div className="flex shrink-0 items-center gap-0 min-[360px]:gap-1">
            <button type="button" aria-label="البحث" className="grid size-9 place-items-center min-[360px]:size-11 rounded-full text-ink-muted hover:bg-surface-canvas dark:text-ink-night-muted dark:hover:bg-surface-night-high"><Icon name="search" className="size-5" /></button>
            <button type="button" aria-label="التنبيهات" className="grid size-9 place-items-center min-[360px]:size-11 rounded-full text-ink-muted hover:bg-surface-canvas dark:text-ink-night-muted dark:hover:bg-surface-night-high"><Icon name="bell" className="size-5" /></button>
            <Link href="/settings" aria-label="الإعدادات" className="grid size-9 place-items-center min-[360px]:size-11 rounded-full text-ink-muted hover:bg-surface-canvas dark:text-ink-night-muted dark:hover:bg-surface-night-high"><Icon name="settings" className="size-5" /></Link>
            <ThemeButton theme={theme} toggleTheme={toggleTheme} compact />
          </div>
          <div className="mt-1 w-full text-xs text-ink-muted dark:text-ink-night-muted">{settings.location.name} · <HijriDate inline timezone={settings.location.timezone} /></div>
        </div>
      </header>

      <div className="pb-24 lg:ms-[17rem] lg:pb-0">
        <header className="hidden h-[4.5rem] items-center justify-between border-b border-outline bg-surface px-8 dark:border-outline-night dark:bg-surface-night lg:flex">
          <div className="flex items-center gap-2 text-sm text-ink-muted dark:text-ink-night-muted">
            <Icon name="location" className="size-[18px] text-gold" />
            <span className="font-semibold text-ink dark:text-ink-night">{settings.location.name}</span>
            <span aria-hidden="true">·</span>
            <span>بتوقيت القاهرة</span>
            <span className="mx-2 h-4 w-px bg-outline dark:bg-outline-night" />
            <HijriDate />
          </div>
          <div className="flex items-center gap-2">
            <button type="button" aria-label="البحث" className="grid size-11 place-items-center rounded-full text-ink-muted transition hover:bg-surface-canvas dark:text-ink-night-muted dark:hover:bg-surface-night-high"><Icon name="search" className="size-5" /></button>
            <button type="button" aria-label="التنبيهات" className="grid size-11 place-items-center rounded-full text-ink-muted transition hover:bg-surface-canvas dark:text-ink-night-muted dark:hover:bg-surface-night-high"><Icon name="bell" className="size-5" /></button>
          </div>
        </header>
        <main id="main-content" className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>

      <nav aria-label="التنقل الرئيسي" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-[repeat(5,minmax(0,1fr))] border-t border-outline bg-surface/95 px-1 pb-[max(env(safe-area-inset-bottom),0.25rem)] pt-1.5 backdrop-blur dark:border-outline-night dark:bg-surface-night/95 lg:hidden">
        {navigation.map((item) => {
          const active = pathname === item.href;
          return (
            <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={`flex min-h-[3.5rem] min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-0.5 text-center text-[9px] font-semibold leading-tight min-[360px]:text-[10px] ${active ? "text-primary-700 dark:text-primary-300" : "text-ink-muted dark:text-ink-night-muted"}`}>
              <Icon name={item.icon} className="size-5" />
              <span className="max-w-full break-words">{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

function HijriDate({ inline = false, timezone = "Africa/Cairo" }: { inline?: boolean; timezone?: string }) {
  const date = new Intl.DateTimeFormat("ar-EG-u-ca-islamic", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: timezone,
  }).format(new Date());

  return <span className={inline ? "text-xs text-ink-muted dark:text-ink-night-muted" : "text-xs text-ink-muted dark:text-ink-night-muted"}>{date} هـ</span>;
}

function ThemeButton({ theme, toggleTheme, compact = false }: { theme: "light" | "dark"; toggleTheme: () => void; compact?: boolean }) {
  return (
    <button type="button" onClick={toggleTheme} aria-label={theme === "light" ? "تفعيل الوضع الداكن" : "تفعيل الوضع الفاتح"} className={compact ? "grid size-11 place-items-center rounded-full text-ink-muted hover:bg-surface-canvas dark:text-ink-night-muted dark:hover:bg-surface-night-high" : "flex min-h-11 w-full items-center gap-3 rounded-xl px-4 text-sm text-ink-muted transition hover:bg-surface-canvas dark:text-ink-night-muted dark:hover:bg-surface-night-high"}>
      <Icon name={theme === "light" ? "moon" : "sun"} className="size-5" />
      {!compact && <span>{theme === "light" ? "الوضع الداكن" : "الوضع الفاتح"}</span>}
    </button>
  );
}
