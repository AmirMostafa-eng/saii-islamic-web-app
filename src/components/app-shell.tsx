"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { Logo } from "@/components/logo";
import { hijriIntlLocale } from "@/lib/i18n";
import { useTheme } from "@/components/theme-provider";
import { defaultSettings, getSettings, type PrayerSettings } from "@/lib/storage";

// Labels come from the i18n dictionary (src/lib/i18n.ts) by key, so the same
// routes render in Arabic or English; hrefs never change with the language.
const navigation = [
  { href: "/", labelKey: "home", shortKey: "home", icon: "home" as const },
  { href: "/prayer-times", labelKey: "prayerTimes", shortKey: "prayerTimesShort", icon: "clock" as const },
  { href: "/qibla", labelKey: "qibla", shortKey: "qibla", icon: "compass" as const },
  { href: "/quran", labelKey: "quran", shortKey: "quranShort", icon: "book" as const },
  { href: "/azkar", labelKey: "azkar", shortKey: "azkar", icon: "sparkles" as const },
] as const;

// الصوتيات is a desktop sidebar entry only, the mobile bottom bar keeps five items.
const sidebarNavigation = [
  navigation[0],
  navigation[1],
  navigation[2],
  navigation[3],
  { href: "/listen", labelKey: "listen", shortKey: "listen", icon: "play" as const },
  navigation[4],
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const { t } = useLanguage();
  const [settings, setSettings] = useState<PrayerSettings>(defaultSettings);
  // a section stays selected on every route under it: /quran, /quran/tajweed,
  // and the surah reader, which lives on /quran with a page query
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));
  // the approved Home design owns the phone chrome on the home route only; every
  // other route keeps the header and bar it had
  const isHome = pathname === "/";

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
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-[17rem] flex-col border-e border-outline bg-surface px-5 py-7 dark:border-outline-night dark:bg-surface-night lg:flex">
        <div className="mb-10 px-2">
          <Link href="/" className="flex items-center gap-3" aria-label={t.app.homeAria}>
            <Logo className="size-12 shrink-0" />
            <span className="font-brand text-4xl font-bold leading-none text-primary-900 dark:text-primary-300">{t.app.name}</span>
          </Link>
          <p className="mt-2 text-xs text-ink-muted dark:text-ink-night-muted">{t.app.tagline}</p>
        </div>

        <nav aria-label={t.nav.main} className="space-y-1.5">
          {sidebarNavigation.map((item) => {
            const active = isActive(item.href);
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
                {t.nav[item.labelKey]}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto space-y-4 border-t border-outline pt-5 dark:border-outline-night">
          <div className="rounded-2xl border border-outline bg-surface-canvas p-4 dark:border-outline-night dark:bg-surface-night-canvas">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-primary-900 dark:text-primary-300">
              <Icon name="calendar" className="size-4 text-gold" />
              {t.shell.hijriToday}
            </div>
            <HijriDate timezone={settings.location.timezone} />
          </div>
          <ThemeButton theme={theme} toggleTheme={toggleTheme} />
          <LanguageButton />
          <Link href="/settings" className="flex min-h-11 items-center gap-3 rounded-xl px-4 text-sm text-ink-muted transition hover:bg-surface-canvas hover:text-primary-900 dark:text-ink-night-muted dark:hover:bg-surface-night-high dark:hover:text-primary-300"><Icon name="settings" className="size-5"/>{t.nav.settings}</Link>
        </div>
      </aside>

      {isHome ? (
        <header className="sticky top-0 z-20 bg-surface-canvas/90 backdrop-blur dark:bg-surface-night-canvas/90 lg:hidden">
          <div className="mx-auto flex h-12 max-w-2xl items-center justify-between px-[18px]">
            <Link href="/" aria-label={t.app.homeAria}>
              <Logo className="size-8 shadow-[0_6px_14px_-8px_rgba(11,60,73,0.6)]" />
            </Link>
            <div className="flex items-center gap-0.5">
              <Link href="/settings" aria-label={t.nav.settings} className="grid size-9 place-items-center rounded-full text-ink-muted transition hover:bg-surface-paper dark:text-ink-night-muted dark:hover:bg-surface-night-high"><Icon name="sliders" className="size-5" /></Link>
              <LanguageButton compact small />
              <ThemeButton theme={theme} toggleTheme={toggleTheme} compact small />
            </div>
          </div>
        </header>
      ) : (
        <header className="sticky top-0 z-20 border-b border-outline bg-surface/95 px-4 py-3 backdrop-blur dark:border-outline-night dark:bg-surface-night/95 lg:hidden">
          <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-between">
            <div className="min-w-0">
              <Link href="/" className="flex items-center gap-2.5" aria-label={t.app.homeAria}>
                <Logo className="size-10 shrink-0" />
                <span className="font-brand text-2xl font-bold leading-none text-primary-900 dark:text-primary-300">{t.app.name}</span>
              </Link>
            </div>
            <div className="flex items-center gap-1">
              <Link href="/settings" aria-label={t.nav.settings} className="grid size-11 place-items-center rounded-full text-ink-muted hover:bg-surface-canvas dark:text-ink-night-muted dark:hover:bg-surface-night-high"><Icon name="settings" className="size-5" /></Link>
              <LanguageButton compact />
              <ThemeButton theme={theme} toggleTheme={toggleTheme} compact />
            </div>
            <div className="mt-1 w-full text-xs text-ink-muted dark:text-ink-night-muted">{settings.location.name} · <HijriDate inline timezone={settings.location.timezone} /></div>
          </div>
        </header>
      )}

      <div className={`${isHome ? "pb-28" : "pb-24"} lg:ms-[17rem] lg:pb-0`}>
        <header className="hidden h-[4.5rem] items-center justify-between border-b border-outline bg-surface px-8 dark:border-outline-night dark:bg-surface-night lg:flex">
          <div className="flex items-center gap-2 text-sm text-ink-muted dark:text-ink-night-muted">
            <Icon name="location" className="size-[18px] text-gold" />
            <span className="font-semibold text-ink dark:text-ink-night">{settings.location.name}</span>
            <span aria-hidden="true">·</span>
            <span>{t.shell.cairoTime}</span>
            <span className="mx-2 h-4 w-px bg-outline dark:bg-outline-night" />
            <HijriDate />
          </div>
        </header>
        <main id="main-content" className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div aria-hidden="true" className={`pointer-events-none fixed inset-x-0 bottom-0 z-0 h-[44vh] overflow-hidden lg:aspect-[1187/392] lg:h-auto${pathname === "/" ? " hidden" : ""}`}><img alt="" src="data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20width%3D%221187%22%20height%3D%22392%22%20viewBox%3D%220%200%201187%20392%22%20preserveAspectRatio%3D%22xMidYMax%20slice%22%3E%3Cdefs%3E%3ClinearGradient%20id%3D%22g%22%20x1%3D%220%22%20y1%3D%220%22%20x2%3D%220%22%20y2%3D%221%22%3E%3Cstop%20offset%3D%220%22%20stop-color%3D%22%230B3C49%22%20stop-opacity%3D%220.11%22/%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%230B3C49%22%20stop-opacity%3D%220.08800000000000001%22/%3E%3C/linearGradient%3E%3ClinearGradient%20id%3D%22h%22%20x1%3D%220%22%20y1%3D%220%22%20x2%3D%220%22%20y2%3D%221%22%3E%3Cstop%20offset%3D%220%22%20stop-color%3D%22%230B3C49%22%20stop-opacity%3D%220.075%22/%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%230B3C49%22%20stop-opacity%3D%220.036%22/%3E%3C/linearGradient%3E%3ClinearGradient%20id%3D%22i%22%20x1%3D%220%22%20y1%3D%220%22%20x2%3D%220%22%20y2%3D%221%22%3E%3Cstop%20offset%3D%220%22%20stop-color%3D%22%230B3C49%22%20stop-opacity%3D%220.1%22/%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%230B3C49%22%20stop-opacity%3D%220.048%22/%3E%3C/linearGradient%3E%3ClinearGradient%20id%3D%22j%22%20x1%3D%220%22%20y1%3D%220%22%20x2%3D%220%22%20y2%3D%221%22%3E%3Cstop%20offset%3D%220%22%20stop-color%3D%22%230B3C49%22%20stop-opacity%3D%220.125%22/%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%230B3C49%22%20stop-opacity%3D%220.06%22/%3E%3C/linearGradient%3E%3Cfilter%20id%3D%22b%22%20x%3D%22-10%25%22%20y%3D%22-30%25%22%20width%3D%22120%25%22%20height%3D%22160%25%22%3E%3CfeGaussianBlur%20stdDeviation%3D%229%22/%3E%3C/filter%3E%3C/defs%3E%3Cpath%20d%3D%22M0%20150%20C90%20215%20200%20278%20340%20283%20C600%20296%20900%20282%201187%20240%20L1187%20392%20L0%20392%20Z%22%20fill%3D%22url%28%23h%29%22/%3E%3Cpath%20d%3D%22M0%20300%20C180%20292%20380%20335%20600%20345%20C820%20352%201000%20322%201187%20296%20L1187%20392%20L0%20392%20Z%22%20transform%3D%22translate%280%20-4%29%22%20fill%3D%22%230B3C49%22%20fill-opacity%3D%220.3%22%20filter%3D%22url%28%23b%29%22/%3E%3Cpath%20d%3D%22M0%20300%20C180%20292%20380%20335%20600%20345%20C820%20352%201000%20322%201187%20296%20L1187%20392%20L0%20392%20Z%22%20fill%3D%22url%28%23i%29%22/%3E%3Cpath%20d%3D%22M520%20392%20C680%20345%20850%20335%201010%20335%20C1090%20335%201140%20296%201187%20262%20L1187%20392%20Z%22%20transform%3D%22translate%280%20-4%29%22%20fill%3D%22%230B3C49%22%20fill-opacity%3D%220.3%22%20filter%3D%22url%28%23b%29%22/%3E%3Cpath%20d%3D%22M520%20392%20C680%20345%20850%20335%201010%20335%20C1090%20335%201140%20296%201187%20262%20L1187%20392%20Z%22%20fill%3D%22url%28%23j%29%22/%3E%3Cpath%20d%3D%22M0%20338%20C160%20330%20330%20352%20470%20392%20L0%20392%20Z%22%20transform%3D%22translate%280%20-4%29%22%20fill%3D%22%230B3C49%22%20fill-opacity%3D%220.3%22%20filter%3D%22url%28%23b%29%22/%3E%3Cpath%20d%3D%22M0%20338%20C160%20330%20330%20352%20470%20392%20L0%20392%20Z%22%20fill%3D%22url%28%23j%29%22/%3E%3Cg%20opacity%3D%220.099%22%20fill%3D%22%230B3C49%22%3E%3Cpath%20d%3D%22M623.0%20236%20C602.0%20182.9%20681.8%20151.04000000000002%20728%20118%20C774.2%20151.04000000000002%20854.0%20182.9%20833.0%20236%20Z%20M722%20112%20h12%20v22%20h-12%20Z%20M724%20112%20L728%2096%20L732%20112%20Z%20M723.5%20106.4%20a4.5%204.5%200%201%201%209%200%20a4.5%204.5%200%201%201%20-9%200%20Z%20M728.8%2031%20A31%2031%200%201%200%20764.45%2079.05%20A36.58%2036.58%200%201%201%20728.8%2031%20Z%20M522.5%20250%20C520.2%20191.1%20547.8%20186.76%20580%20174.36%20C612.2%20186.76%20639.8%20191.1%20637.5%20250%20Z%20M580%20192%20L583%20174%20L586%20192%20Z%20M578.5%20185.7%20a4.5%204.5%200%201%201%209%200%20a4.5%204.5%200%201%201%20-9%200%20Z%20M819.5%20250%20C817.4%20196.8%20842.6%20192.88%20872%20181.68%20C901.4%20192.88%20926.6%20196.8%20924.5%20250%20Z%20M865%20198%20L868%20182%20L871%20198%20Z%20M863.5%20192.4%20a4.5%204.5%200%201%201%209%200%20a4.5%204.5%200%201%201%20-9%200%20Z%20M439.0%20262%20C431.8%20244.9%20459.16%20234.64%20475%20224%20C490.84%20234.64%20518.2%20244.9%20511.0%20262%20Z%20M476.4%20198%20A8%208%200%201%200%20485.6%20210.4%20A9.44%209.44%200%201%201%20476.4%20198%20Z%20M939.0%20262%20C931.8%20244.9%20959.16%20234.64%20975%20224%20C990.84%20234.64%201018.2%20244.9%201011.0%20262%20Z%20M973.4%20200%20A8%208%200%201%200%20982.6%20212.4%20A9.44%209.44%200%201%201%20973.4%20200%20Z%20M374.0%20285%20C372.88%20252.7%20386.32%20250.32%20402%20243.52%20C417.68%20250.32%20431.12%20252.7%20430.0%20285%20Z%20M342.0%20285%20C341.28%20262.2%20349.92%20260.52%20360%20255.72%20C370.08%20260.52%20378.72%20262.2%20378.0%20285%20Z%20M1018.0%20285%20C1016.72%20252.7%201032.08%20250.32%201050%20243.52%20C1067.92%20250.32%201083.28%20252.7%201082.0%20285%20Z%20M1073.0%20285%20C1072.32%20262.2%201080.48%20260.52%201090%20255.72%20C1099.52%20260.52%201107.68%20262.2%201107.0%20285%20Z%20M510.0%20300%20L510.0%20185%20L517%20125%20L524.0%20185%20L524.0%20300%20Z%20M505.1%20185%20h23.8%20v6%20h-23.8%20Z%20M507.2%20230%20h19.599999999999998%20v5%20h-19.599999999999998%20Z%20M514%20125%20a3%203%200%201%201%206%200%20a3%203%200%201%201%20-6%200%20Z%20M428.0%20300%20L428.0%20243%20L435%20183%20L442.0%20243%20L442.0%20300%20Z%20M423.1%20243%20h23.8%20v6%20h-23.8%20Z%20M425.2%20288%20h19.599999999999998%20v5%20h-19.599999999999998%20Z%20M432%20183%20a3%203%200%201%201%206%200%20a3%203%200%201%201%20-6%200%20Z%20M925.0%20300%20L925.0%20185%20L932%20125%20L939.0%20185%20L939.0%20300%20Z%20M920.1%20185%20h23.8%20v6%20h-23.8%20Z%20M922.2%20230%20h19.599999999999998%20v5%20h-19.599999999999998%20Z%20M929%20125%20a3%203%200%201%201%206%200%20a3%203%200%201%201%20-6%200%20Z%20M1009.0%20300%20L1009.0%20243%20L1016%20183%20L1023.0%20243%20L1023.0%20300%20Z%20M1004.1%20243%20h23.8%20v6%20h-23.8%20Z%20M1006.2%20288%20h19.599999999999998%20v5%20h-19.599999999999998%20Z%20M1013%20183%20a3%203%200%201%201%206%200%20a3%203%200%201%201%20-6%200%20Z%20%22/%3E%3Cpath%20d%3D%22M440%20228%20h590%20v72%20h-590%20Z%20M532.5%20284%20L532.5%20259.5%20A7.5%207.5%200%200%201%20547.5%20259.5%20L547.5%20284%20Z%20M577.5%20284%20L577.5%20259.5%20A7.5%207.5%200%200%201%20592.5%20259.5%20L592.5%20284%20Z%20M622.5%20284%20L622.5%20259.5%20A7.5%207.5%200%200%201%20637.5%20259.5%20L637.5%20284%20Z%20M818.5%20284%20L818.5%20259.5%20A7.5%207.5%200%200%201%20833.5%20259.5%20L833.5%20284%20Z%20M863.5%20284%20L863.5%20259.5%20A7.5%207.5%200%200%201%20878.5%20259.5%20L878.5%20284%20Z%20M908.5%20284%20L908.5%20259.5%20A7.5%207.5%200%200%201%20923.5%20259.5%20L923.5%20284%20Z%20M705.0%20298%20L705.0%20261.0%20A23.0%2023.0%200%200%201%20751.0%20261.0%20L751.0%20298%20Z%20M713.0%20298%20L713.0%20267.0%20A15.0%2015.0%200%200%201%20743.0%20267.0%20L743.0%20298%20Z%20M472.0%20285%20L472.0%20270.0%20A5.0%205.0%200%200%201%20482.0%20270.0%20L482.0%20285%20Z%20M974.0%20285%20L974.0%20270.0%20A5.0%205.0%200%200%201%20984.0%20270.0%20L984.0%20285%20Z%20%22%20fill-rule%3D%22evenodd%22/%3E%3C/g%3E%3C/svg%3E" className="h-full w-full object-cover object-[61%_100%] dark:hidden" /><img alt="" src="data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20width%3D%221187%22%20height%3D%22392%22%20viewBox%3D%220%200%201187%20392%22%20preserveAspectRatio%3D%22xMidYMax%20slice%22%3E%3Cdefs%3E%3ClinearGradient%20id%3D%22g%22%20x1%3D%220%22%20y1%3D%220%22%20x2%3D%220%22%20y2%3D%221%22%3E%3Cstop%20offset%3D%220%22%20stop-color%3D%22%23E8B04A%22%20stop-opacity%3D%220.12%22/%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%23E8B04A%22%20stop-opacity%3D%220.096%22/%3E%3C/linearGradient%3E%3ClinearGradient%20id%3D%22h%22%20x1%3D%220%22%20y1%3D%220%22%20x2%3D%220%22%20y2%3D%221%22%3E%3Cstop%20offset%3D%220%22%20stop-color%3D%22%23E8B04A%22%20stop-opacity%3D%220.08750000000000001%22/%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%23E8B04A%22%20stop-opacity%3D%220.042%22/%3E%3C/linearGradient%3E%3ClinearGradient%20id%3D%22i%22%20x1%3D%220%22%20y1%3D%220%22%20x2%3D%220%22%20y2%3D%221%22%3E%3Cstop%20offset%3D%220%22%20stop-color%3D%22%23E8B04A%22%20stop-opacity%3D%220.11249999999999999%22/%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%23E8B04A%22%20stop-opacity%3D%220.054%22/%3E%3C/linearGradient%3E%3ClinearGradient%20id%3D%22j%22%20x1%3D%220%22%20y1%3D%220%22%20x2%3D%220%22%20y2%3D%221%22%3E%3Cstop%20offset%3D%220%22%20stop-color%3D%22%23E8B04A%22%20stop-opacity%3D%220.15%22/%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%23E8B04A%22%20stop-opacity%3D%220.072%22/%3E%3C/linearGradient%3E%3Cfilter%20id%3D%22b%22%20x%3D%22-10%25%22%20y%3D%22-30%25%22%20width%3D%22120%25%22%20height%3D%22160%25%22%3E%3CfeGaussianBlur%20stdDeviation%3D%229%22/%3E%3C/filter%3E%3C/defs%3E%3Cpath%20d%3D%22M0%20150%20C90%20215%20200%20278%20340%20283%20C600%20296%20900%20282%201187%20240%20L1187%20392%20L0%20392%20Z%22%20fill%3D%22url%28%23h%29%22/%3E%3Cpath%20d%3D%22M0%20300%20C180%20292%20380%20335%20600%20345%20C820%20352%201000%20322%201187%20296%20L1187%20392%20L0%20392%20Z%22%20transform%3D%22translate%280%20-4%29%22%20fill%3D%22%23000%22%20fill-opacity%3D%220.4%22%20filter%3D%22url%28%23b%29%22/%3E%3Cpath%20d%3D%22M0%20300%20C180%20292%20380%20335%20600%20345%20C820%20352%201000%20322%201187%20296%20L1187%20392%20L0%20392%20Z%22%20fill%3D%22url%28%23i%29%22/%3E%3Cpath%20d%3D%22M520%20392%20C680%20345%20850%20335%201010%20335%20C1090%20335%201140%20296%201187%20262%20L1187%20392%20Z%22%20transform%3D%22translate%280%20-4%29%22%20fill%3D%22%23000%22%20fill-opacity%3D%220.4%22%20filter%3D%22url%28%23b%29%22/%3E%3Cpath%20d%3D%22M520%20392%20C680%20345%20850%20335%201010%20335%20C1090%20335%201140%20296%201187%20262%20L1187%20392%20Z%22%20fill%3D%22url%28%23j%29%22/%3E%3Cpath%20d%3D%22M0%20338%20C160%20330%20330%20352%20470%20392%20L0%20392%20Z%22%20transform%3D%22translate%280%20-4%29%22%20fill%3D%22%23000%22%20fill-opacity%3D%220.4%22%20filter%3D%22url%28%23b%29%22/%3E%3Cpath%20d%3D%22M0%20338%20C160%20330%20330%20352%20470%20392%20L0%20392%20Z%22%20fill%3D%22url%28%23j%29%22/%3E%3Cg%20opacity%3D%220.108%22%20fill%3D%22%23E8B04A%22%3E%3Cpath%20d%3D%22M623.0%20236%20C602.0%20182.9%20681.8%20151.04000000000002%20728%20118%20C774.2%20151.04000000000002%20854.0%20182.9%20833.0%20236%20Z%20M722%20112%20h12%20v22%20h-12%20Z%20M724%20112%20L728%2096%20L732%20112%20Z%20M723.5%20106.4%20a4.5%204.5%200%201%201%209%200%20a4.5%204.5%200%201%201%20-9%200%20Z%20M728.8%2031%20A31%2031%200%201%200%20764.45%2079.05%20A36.58%2036.58%200%201%201%20728.8%2031%20Z%20M522.5%20250%20C520.2%20191.1%20547.8%20186.76%20580%20174.36%20C612.2%20186.76%20639.8%20191.1%20637.5%20250%20Z%20M580%20192%20L583%20174%20L586%20192%20Z%20M578.5%20185.7%20a4.5%204.5%200%201%201%209%200%20a4.5%204.5%200%201%201%20-9%200%20Z%20M819.5%20250%20C817.4%20196.8%20842.6%20192.88%20872%20181.68%20C901.4%20192.88%20926.6%20196.8%20924.5%20250%20Z%20M865%20198%20L868%20182%20L871%20198%20Z%20M863.5%20192.4%20a4.5%204.5%200%201%201%209%200%20a4.5%204.5%200%201%201%20-9%200%20Z%20M439.0%20262%20C431.8%20244.9%20459.16%20234.64%20475%20224%20C490.84%20234.64%20518.2%20244.9%20511.0%20262%20Z%20M476.4%20198%20A8%208%200%201%200%20485.6%20210.4%20A9.44%209.44%200%201%201%20476.4%20198%20Z%20M939.0%20262%20C931.8%20244.9%20959.16%20234.64%20975%20224%20C990.84%20234.64%201018.2%20244.9%201011.0%20262%20Z%20M973.4%20200%20A8%208%200%201%200%20982.6%20212.4%20A9.44%209.44%200%201%201%20973.4%20200%20Z%20M374.0%20285%20C372.88%20252.7%20386.32%20250.32%20402%20243.52%20C417.68%20250.32%20431.12%20252.7%20430.0%20285%20Z%20M342.0%20285%20C341.28%20262.2%20349.92%20260.52%20360%20255.72%20C370.08%20260.52%20378.72%20262.2%20378.0%20285%20Z%20M1018.0%20285%20C1016.72%20252.7%201032.08%20250.32%201050%20243.52%20C1067.92%20250.32%201083.28%20252.7%201082.0%20285%20Z%20M1073.0%20285%20C1072.32%20262.2%201080.48%20260.52%201090%20255.72%20C1099.52%20260.52%201107.68%20262.2%201107.0%20285%20Z%20M510.0%20300%20L510.0%20185%20L517%20125%20L524.0%20185%20L524.0%20300%20Z%20M505.1%20185%20h23.8%20v6%20h-23.8%20Z%20M507.2%20230%20h19.599999999999998%20v5%20h-19.599999999999998%20Z%20M514%20125%20a3%203%200%201%201%206%200%20a3%203%200%201%201%20-6%200%20Z%20M428.0%20300%20L428.0%20243%20L435%20183%20L442.0%20243%20L442.0%20300%20Z%20M423.1%20243%20h23.8%20v6%20h-23.8%20Z%20M425.2%20288%20h19.599999999999998%20v5%20h-19.599999999999998%20Z%20M432%20183%20a3%203%200%201%201%206%200%20a3%203%200%201%201%20-6%200%20Z%20M925.0%20300%20L925.0%20185%20L932%20125%20L939.0%20185%20L939.0%20300%20Z%20M920.1%20185%20h23.8%20v6%20h-23.8%20Z%20M922.2%20230%20h19.599999999999998%20v5%20h-19.599999999999998%20Z%20M929%20125%20a3%203%200%201%201%206%200%20a3%203%200%201%201%20-6%200%20Z%20M1009.0%20300%20L1009.0%20243%20L1016%20183%20L1023.0%20243%20L1023.0%20300%20Z%20M1004.1%20243%20h23.8%20v6%20h-23.8%20Z%20M1006.2%20288%20h19.599999999999998%20v5%20h-19.599999999999998%20Z%20M1013%20183%20a3%203%200%201%201%206%200%20a3%203%200%201%201%20-6%200%20Z%20%22/%3E%3Cpath%20d%3D%22M440%20228%20h590%20v72%20h-590%20Z%20M532.5%20284%20L532.5%20259.5%20A7.5%207.5%200%200%201%20547.5%20259.5%20L547.5%20284%20Z%20M577.5%20284%20L577.5%20259.5%20A7.5%207.5%200%200%201%20592.5%20259.5%20L592.5%20284%20Z%20M622.5%20284%20L622.5%20259.5%20A7.5%207.5%200%200%201%20637.5%20259.5%20L637.5%20284%20Z%20M818.5%20284%20L818.5%20259.5%20A7.5%207.5%200%200%201%20833.5%20259.5%20L833.5%20284%20Z%20M863.5%20284%20L863.5%20259.5%20A7.5%207.5%200%200%201%20878.5%20259.5%20L878.5%20284%20Z%20M908.5%20284%20L908.5%20259.5%20A7.5%207.5%200%200%201%20923.5%20259.5%20L923.5%20284%20Z%20M705.0%20298%20L705.0%20261.0%20A23.0%2023.0%200%200%201%20751.0%20261.0%20L751.0%20298%20Z%20M713.0%20298%20L713.0%20267.0%20A15.0%2015.0%200%200%201%20743.0%20267.0%20L743.0%20298%20Z%20M472.0%20285%20L472.0%20270.0%20A5.0%205.0%200%200%201%20482.0%20270.0%20L482.0%20285%20Z%20M974.0%20285%20L974.0%20270.0%20A5.0%205.0%200%200%201%20984.0%20270.0%20L984.0%20285%20Z%20%22%20fill-rule%3D%22evenodd%22/%3E%3C/g%3E%3C/svg%3E" className="hidden h-full w-full object-cover object-[61%_100%] dark:block" /></div><div className="relative z-10">{children}</div>
        </main>
      </div>

      {isHome ? (
        <nav aria-label={t.nav.main} className="home-nav lg:hidden">
          {navigation.map((item) => {
            const active = isActive(item.href);
            return (
              <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className="home-nav-item">
                <span className="home-nav-ind"><Icon name={item.icon} className="size-6" /></span>
                <span className="whitespace-nowrap">{t.nav[item.shortKey]}</span>
              </Link>
            );
          })}
        </nav>
      ) : (
        <nav aria-label={t.nav.main} className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-outline bg-surface/95 px-1 pb-[max(env(safe-area-inset-bottom),0.25rem)] pt-1.5 backdrop-blur dark:border-outline-night dark:bg-surface-night/95 lg:hidden">
          {navigation.map((item) => {
            const active = isActive(item.href);
            return (
              <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={`flex min-h-[3.5rem] flex-col items-center justify-start gap-1 rounded-xl pt-2 text-center text-[10px] font-semibold ${active ? "text-primary-700 dark:text-primary-300" : "text-ink-muted dark:text-ink-night-muted"}`}>
                <Icon name={item.icon} className="size-5" />
                <span>{t.nav[item.labelKey]}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}

function HijriDate({ inline = false, timezone = "Africa/Cairo" }: { inline?: boolean; timezone?: string }) {
  const { locale } = useLanguage();
  const date = new Intl.DateTimeFormat(hijriIntlLocale(locale), {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: timezone,
  }).format(new Date());

  return <span className={inline ? "text-xs text-ink-muted dark:text-ink-night-muted" : "text-xs text-ink-muted dark:text-ink-night-muted"}>{date}</span>;
}

function ThemeButton({ theme, toggleTheme, compact = false, small = false }: { theme: "light" | "dark"; toggleTheme: () => void; compact?: boolean; small?: boolean }) {
  const { t } = useLanguage();
  return (
    <button type="button" onClick={toggleTheme} aria-label={theme === "light" ? t.shell.enableDark : t.shell.enableLight} className={compact ? `${small ? "size-9" : "size-11"} grid place-items-center rounded-full text-ink-muted hover:bg-surface-canvas dark:text-ink-night-muted dark:hover:bg-surface-night-high` : "flex min-h-11 w-full items-center gap-3 rounded-xl px-4 text-sm text-ink-muted transition hover:bg-surface-canvas dark:text-ink-night-muted dark:hover:bg-surface-night-high"}>
      <Icon name={theme === "light" ? "moon" : "sun"} className="size-5" />
      {!compact && <span>{theme === "light" ? t.shell.darkMode : t.shell.lightMode}</span>}
    </button>
  );
}

// Shows the language it switches to, named in that language (English / العربية),
// so it stays findable whichever language the UI is currently in.
function LanguageButton({ compact = false, small = false }: { compact?: boolean; small?: boolean }) {
  const { t, toggleLocale } = useLanguage();
  return (
    <button type="button" onClick={toggleLocale} aria-label={t.shell.switchLanguageAria} className={compact ? `${small ? "h-9 min-w-9 px-1.5" : "h-11 min-w-11 px-2"} grid place-items-center rounded-full text-xs font-bold text-ink-muted hover:bg-surface-canvas dark:text-ink-night-muted dark:hover:bg-surface-night-high` : "flex min-h-11 w-full items-center gap-3 rounded-xl px-4 text-sm text-ink-muted transition hover:bg-surface-canvas dark:text-ink-night-muted dark:hover:bg-surface-night-high"}>
      <span lang={t.shell.switchLanguage === "English" ? "en" : "ar"}>{t.shell.switchLanguage}</span>
    </button>
  );
}
