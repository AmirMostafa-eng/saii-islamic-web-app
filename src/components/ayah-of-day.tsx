"use client";

import Link from "next/link";
import { useState } from "react";
import { ayahForDate } from "@/data/daily-ayahs";
import { surahNames } from "@/lib/surah-names";

/**
 * بطاقة «آية اليوم» على الرئيسية: اختيار حتمي بحسب التاريخ، يعمل بدون نت.
 * زر المشاركة يستخدم مشاركة الجهاز إن توفرت، وإلا ينسخ النص.
 */
export function AyahOfDay({ date }: { date: string }) {
  const [copied, setCopied] = useState(false);
  if (!date) return null;
  const ayah = ayahForDate(date);
  const reference = `سورة ${surahNames[ayah.surah] ?? ayah.surah} · الآية ${ayah.ayah}`;
  const shareText = `${ayah.text}\n${reference}`;

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ text: shareText });
        return;
      } catch {
        // ألغى المستخدم المشاركة؛ لا نفعل شيئًا
        return;
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // النسخ غير متاح في هذا المتصفح
    }
  }

  return (
    <section
      aria-labelledby="ayah-of-day-title"
      className="rounded-[22px] border border-outline bg-surface px-3 py-3 shadow-calm dark:border-outline-night dark:bg-surface-night lg:px-6 lg:py-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="ayah-of-day-title"
          className="rounded-full border border-[#EFE0BE] bg-gold-light px-2 py-0.5 text-[9px] font-bold tracking-[0.1px] text-gold dark:border-outline-night dark:bg-surface-night-high dark:text-primary-300 lg:px-3 lg:py-1 lg:text-[11px]"
        >
          آية اليوم
        </h2>
        <span className="text-[9px] font-medium text-ink-muted dark:text-ink-night-muted lg:text-[12px]">{reference}</span>
      </div>
      <p lang="ar" className="font-quran my-[6px] text-[14px] leading-[1.9] text-primary-900 dark:text-ink-night lg:my-2.5 lg:text-[20px] lg:leading-[2]">
        {ayah.text}
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={share}
          className="rounded-full border border-outline px-3 py-1 text-[10px] font-semibold text-primary-700 transition hover:border-primary-300 dark:border-outline-night dark:text-primary-300 lg:text-[12px]"
        >
          {copied ? "تم النسخ" : "مشاركة الآية"}
        </button>
        <Link
          href={`/quran?surah=${ayah.surah}`}
          className="rounded-full border border-outline px-3 py-1 text-[10px] font-semibold text-primary-700 transition hover:border-primary-300 dark:border-outline-night dark:text-primary-300 lg:text-[12px]"
        >
          افتح في المصحف
        </Link>
      </div>
    </section>
  );
}
