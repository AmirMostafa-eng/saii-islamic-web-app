import type { SVGProps } from "react";

type IconName =
  | "home"
  | "clock"
  | "compass"
  | "book"
  | "sparkles"
  | "moon"
  | "sun"
  | "search"
  | "bell"
  | "pin"
  | "arrow"
  | "play"
  | "calendar"
  | "location"
  | "chevron"
  | "settings";

const paths: Record<IconName, React.ReactNode> = {
  home: <><path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9M9 20v-6h6v6"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  compass: <><circle cx="12" cy="12" r="9"/><path d="m15.8 8.2-2.4 5.2-5.2 2.4 2.4-5.2z"/></>,
  book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22z"/><path d="M4 5.5v14A2.5 2.5 0 0 1 6.5 17H20"/></>,
  sparkles: <><path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/><path d="m19 14 1.1 2.9L23 18l-2.9 1.1L19 22l-1.1-2.9L15 18l2.9-1.1z"/></>,
  moon: <path d="M20.8 14.2A8.5 8.5 0 0 1 9.8 3.2 8.5 8.5 0 1 0 20.8 14.2Z"/>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></>,
  search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></>,
  pin: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
  arrow: <><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></>,
  play: <path d="m8 5 12 7-12 7z"/>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></>,
  location: <><path d="M12 21s7-5.5 7-12a7 7 0 0 0-14 0c0 6.5 7 12 7 12Z"/><circle cx="12" cy="9" r="2"/></>,
  chevron: <path d="m9 18 6-6-6-6"/>,
  settings: <><circle cx="12" cy="12" r="3"/><path d="M19 13.5a1.5 1.5 0 0 0 1.5 1.5v2a1.5 1.5 0 0 0-1.5 1.5h-2A1.5 1.5 0 0 0 15.5 20h-2a1.5 1.5 0 0 0-3 0h-2A1.5 1.5 0 0 0 7 18.5H5A1.5 1.5 0 0 0 3.5 17v-2A1.5 1.5 0 0 0 5 13.5v-2A1.5 1.5 0 0 0 3.5 10V8A1.5 1.5 0 0 0 5 6.5h2A1.5 1.5 0 0 0 8.5 5h2a1.5 1.5 0 0 0 3 0h2A1.5 1.5 0 0 0 17 6.5h2A1.5 1.5 0 0 0 20.5 8v2A1.5 1.5 0 0 0 19 11.5z"/></>,
};

export function Icon({
  name,
  ...props
}: SVGProps<SVGSVGElement> & { name: IconName }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      {paths[name]}
    </svg>
  );
}
