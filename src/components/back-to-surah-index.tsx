"use client";

import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";

// The way back to the surah index. Same markup and styling as the button at the
// top of the surah reader; the reader passes its own onClick because it clears
// the open surah from state, everywhere else this just returns to /quran. The
// chevron points to the start of the line, so it turns round in English.
export function BackToSurahIndex({ onClick }: { onClick?: () => void }) {
  const router = useRouter();
  const { t } = useLanguage();

  return (
    <button
      onClick={onClick ?? (() => router.replace("/quran"))}
      className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-ink-muted hover:bg-surface dark:text-ink-night-muted dark:hover:bg-surface-night-high"
    >
      <Icon name="chevron" className="size-4 ltr:rotate-180" /> {t.pages.quran.backToIndex}
    </button>
  );
}
