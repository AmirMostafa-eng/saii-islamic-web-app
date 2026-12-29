"use client";

import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { ErrorState, outlineAction, primaryAction } from "@/components/error-state";
import { useLanguage } from "@/components/language-provider";

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useLanguage();
  const copy = t.pages.misc.error;
  return (
    <AppShell>
      <ErrorState
        title={copy.title}
        message={copy.message}
        actions={
          <>
            <button type="button" onClick={reset} className={primaryAction}>{copy.retry}</button>
            <Link href="/" className={outlineAction}>{copy.home}</Link>
          </>
        }
      />
    </AppShell>
  );
}
