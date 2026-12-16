export type Reciter = {
  id: number;
  name: string;
  name_arabic: string;
  style: string;
  /** Where this reciter's per-ayah audio comes from. */
  source?: "ummahapi" | "everyayah";
  /** everyayah folder name, e.g. Husary_128kbps. */
  dir?: string;
};

/**
 * Per-ayah audio for the reciters the app adds itself.
 * EveryAyah names its files as zero-padded surah + zero-padded ayah, e.g. 001001.
 */
export function everyAyahUrl(dir: string, surah: number, ayah: number): string {
  const s = String(surah).padStart(3, "0");
  const a = String(ayah).padStart(3, "0");
  return `https://everyayah.com/data/${dir}/${s}${a}.mp3`;
}

/**
 * The URL of one ayah in one reciter's voice.
 *
 * The original thirteen reciters come from the app's own audio route, which asks
 * UmmahAPI per ayah. The reciters added later carry their own folder and are
 * built here directly, so both pages share one rule.
 */
export async function audioUrlFor(
  reciter: Reciter | undefined,
  surah: number,
  ayah: number,
): Promise<string> {
  if (reciter?.source === "everyayah" && reciter.dir) {
    return everyAyahUrl(reciter.dir, surah, ayah);
  }
  const response = await fetch(`/api/quran/audio/${surah}/${ayah}`);
  const data = await response.json();
  const list: Array<{ id: number; audio_url?: string }> = data.data?.reciters ?? data.reciters ?? [];
  const chosen = list.find((item) => String(item.id) === String(reciter?.id)) ?? list[0];
  if (!chosen?.audio_url) throw new Error("no audio");
  return chosen.audio_url;
}
