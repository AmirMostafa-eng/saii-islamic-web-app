// The riwayah a reading position, bookmark or open page belongs to. Hafs is the
// app's original reading mode and the default everywhere; Warsh is a second
// mushaf with its own text, page division and ayah numbering, so anything that
// points at an ayah has to say which riwayah it points into.
export type Riwayah = "hafs" | "warsh";

export const riwayahs: ReadonlyArray<{ id: Riwayah; short: string; full: string }> = [
  { id: "hafs", short: "حفص", full: "حفص عن عاصم" },
  { id: "warsh", short: "ورش", full: "ورش عن نافع" },
];

// Stored values and old backups may predate the field or carry something else;
// they read as Hafs, which is what they were saved as.
export function asRiwayah(value: unknown): Riwayah {
  return value === "warsh" ? "warsh" : "hafs";
}

export function riwayahLabel(value: Riwayah): string {
  return riwayahs.find((item) => item.id === value)?.full ?? riwayahs[0].full;
}

export function riwayahShort(value: Riwayah): string {
  return riwayahs.find((item) => item.id === value)?.short ?? riwayahs[0].short;
}
