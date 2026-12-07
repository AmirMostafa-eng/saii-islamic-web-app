"use client";

import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { ErrorState, outlineAction, primaryAction } from "@/components/error-state";

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <AppShell>
      <ErrorState
        title="حدث خطأ"
        message="تعذّر إكمال هذه الصفحة. أعد المحاولة، وإذا تكرر الخطأ ارجع إلى الرئيسية."
        actions={
          <>
            <button type="button" onClick={reset} className={primaryAction}>إعادة المحاولة</button>
            <Link href="/" className={outlineAction}>الرئيسية</Link>
          </>
        }
      />
    </AppShell>
  );
}
