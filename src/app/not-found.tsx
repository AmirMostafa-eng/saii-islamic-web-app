"use client";

import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { ErrorState, outlineAction, primaryAction } from "@/components/error-state";
import { useLanguage } from "@/components/language-provider";

export default function NotFound() {
  const { t } = useLanguage();
  const copy = t.pages.misc.notFound;
  return (
    <AppShell>
      <ErrorState
        code={copy.code}
        title={copy.title}
        message={copy.message}
        actions={
          <>
            <Link href="/" className={primaryAction}>{copy.home}</Link>
            <Link href="/quran" className={outlineAction}>{copy.quran}</Link>
          </>
        }
      />
    </AppShell>
  );
}
