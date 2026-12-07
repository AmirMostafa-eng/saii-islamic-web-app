import type { ReactNode } from "react";

// Shared look for the two dead ends in the app: the 404 page and the error
// boundary. Option A's layout - centred column, the copy, two ways out - with
// the big brand numeral where the rosette used to sit.
export function ErrorState({
  code,
  title,
  message,
  actions,
}: {
  code?: string;
  title: string;
  message: string;
  actions: ReactNode;
}) {
  return (
    <div className={`mx-auto flex max-w-xl flex-col items-center px-4 py-16 text-center sm:py-24 ${code ? "" : "sm:min-h-[55vh] justify-center"}`}>
      {code ? <p className="font-brand text-[7rem] leading-none text-gold dark:text-primary-300">{code}</p> : null}
      <h1 className={`${code ? "mt-6" : ""} text-2xl font-bold text-primary-900 dark:text-ink-night sm:text-3xl`}>{title}</h1>
      <p className="mt-3 max-w-md text-sm leading-7 text-ink-muted dark:text-ink-night-muted">{message}</p>
      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">{actions}</div>
    </div>
  );
}

export const primaryAction = "inline-flex min-h-12 items-center justify-center rounded-xl bg-primary-900 px-6 text-sm font-bold text-white dark:bg-primary-700";
export const outlineAction = "inline-flex min-h-12 items-center justify-center rounded-xl border border-outline px-6 text-sm font-bold text-primary-900 dark:border-outline-night dark:text-primary-300";
