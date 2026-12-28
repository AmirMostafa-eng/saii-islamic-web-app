"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { QuranExperience } from "@/components/quran-experience";
import { WarshExperience } from "@/components/warsh-reader";
import { asRiwayah, riwayahLabel, riwayahs, type Riwayah } from "@/lib/riwayah";
import { getSettings, updateSettings } from "@/lib/storage";

// The Quran section is one page with two readings behind it: Hafs, the app's
// original mushaf, and Warsh, which has its own text, page division and ayah
// numbering. The switch above decides which reader renders, and the chosen
// riwayah is remembered for the next visit.
export function QuranView() {
  const router = useRouter();
  const query = useSearchParams();
  const param = query.get("riwayah");
  const [riwayah, setRiwayah] = useState<Riwayah>(asRiwayah(param));
  const synced = useRef(false);

  useEffect(() => {
    setRiwayah(asRiwayah(param));
  }, [param]);

  // A link that names the riwayah wins. One that does not keeps the reading
  // mode the reader was last used in, so a Warsh reader comes back to Warsh.
  useEffect(() => {
    if (synced.current) return;
    synced.current = true;
    if (param) { updateSettings({ riwayah: asRiwayah(param) }); return; }
    if (getSettings().riwayah === "warsh") setRiwayah("warsh");
  }, [param]);

  function choose(next: Riwayah) {
    if (next === riwayah) return;
    updateSettings({ riwayah: next });
    setRiwayah(next);
    // Ayah numbers and page division differ between the two mushafs, so the
    // switch lands on that riwayah's index, not on the same page number.
    router.replace(`/quran?riwayah=${next}`, { scroll: false });
  }

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <span className="text-xs font-bold text-ink-muted dark:text-ink-night-muted">الرواية</span>
        <div role="group" aria-label="اختيار الرواية" className="inline-flex overflow-hidden rounded-xl border border-outline dark:border-outline-night">
          {riwayahs.map((item) => <button key={item.id} type="button" onClick={() => choose(item.id)} aria-pressed={riwayah === item.id} className={`min-h-11 px-4 text-sm font-bold ${riwayah === item.id ? "bg-primary-900 text-white" : "bg-surface text-ink dark:bg-surface-night dark:text-ink-night"}`}>{item.short}</button>)}
        </div>
        <span className="text-xs text-ink-muted dark:text-ink-night-muted">{riwayahLabel(riwayah)}</span>
      </div>
      {riwayah === "warsh" ? <WarshExperience /> : <QuranExperience />}
    </div>
  );
}
