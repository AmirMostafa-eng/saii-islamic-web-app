"use client";

import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";

// The way back to فهرس السور. Same markup and styling as the button at the top
// of the surah reader; the reader passes its own onClick because it clears the
// open surah from state, everywhere else this just returns to /quran.
export function BackToSurahIndex({ onClick }: { onClick?: () => void }) {
  const router = useRouter();

  return (
    <button
      onClick={onClick ?? (() => router.replace("/quran"))}
      className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-ink-muted hover:bg-surface dark:text-ink-night-muted dark:hover:bg-surface-night-high"
    >
      <Icon name="chevron" className="size-4 rotate-180" /> فهرس السور
    </button>
  );
}
