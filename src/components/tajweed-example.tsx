"use client";

import { useLayoutEffect, useRef, useState } from "react";

type Clip = { top: number; right: number; bottom: number; left: number };

// Colours only the letters that carry the rule, without splitting the word:
// the word is laid out once as a single text run, and a second copy of the same
// run is painted in the accent colour, clipped to the measured box of the target
// letter. Shaping, joins and the Uthmani marks are untouched because the visible
// text is never broken into pieces.
export function TajweedExample({
  text,
  ranges,
  causes = [],
}: {
  text: string;
  ranges: [number, number][];
  causes?: [number, number][];
}) {
  const baseRef = useRef<HTMLSpanElement>(null);
  const [clips, setClips] = useState<{ target: Clip[]; cause: Clip[]; nowrap: boolean }>({
    target: [],
    cause: [],
    nowrap: false,
  });

  useLayoutEffect(() => {
    const element = baseRef.current;
    if (!element) return;

    const measure = () => {
      const node = element.firstChild;
      if (!node || node.nodeType !== Node.TEXT_NODE) return;
      const box = element.getBoundingClientRect();
      const measureRanges = (list: [number, number][]) =>
        list.map(([start, end]) => {
          const range = document.createRange();
          range.setStart(node, start);
          range.setEnd(node, end);
          const rect = range.getBoundingClientRect();
          return {
            top: rect.top - box.top,
            right: box.right - rect.right,
            bottom: box.bottom - rect.bottom,
            left: rect.left - box.left,
          };
        });
      // the visible run lays out on one line: the copy must not re-wrap on a
      // sub-pixel narrower box, or its glyphs would no longer sit under the originals
      const nowrap = element.getClientRects().length <= 1;
      setClips({ target: measureRanges(ranges), cause: measureRanges(causes), nowrap });
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (document.fonts) void document.fonts.ready.then(measure);
    return () => observer.disconnect();
  }, [text, ranges, causes]);

  // vertical slack so the letter's own marks (shaddah, maddah, sukun) stay inside the clip
  const pad = 8;
  // horizontal slack: a joined glyph is often painted a little wider than its
  // advance box, and clipping to the box alone cuts the letter itself in two
  const padX = 1;

  return (
    <span className="relative inline-block">
      <span ref={baseRef}>{text}</span>
      {[
        ...clips.target.map((clip) => ({ clip, colour: "var(--tajweed-accent)", kind: "target" })),
        ...clips.cause.map((clip) => ({ clip, colour: "var(--tajweed-cause)", kind: "cause" })),
      ].map(({ clip, colour, kind }, index) => (
        <span
          key={`${kind}-${index}`}
          aria-hidden="true"
          data-tajweed-overlay={kind}
          className="pointer-events-none absolute inset-0"
          style={{
            color: colour,
            whiteSpace: clips.nowrap ? "nowrap" : undefined,
            clipPath: `inset(${Math.max(0, clip.top - pad)}px ${Math.max(0, clip.right - padX)}px ${Math.max(0, clip.bottom - pad)}px ${Math.max(0, clip.left - padX)}px)`,
          }}
        >
          {text}
        </span>
      ))}
    </span>
  );
}
