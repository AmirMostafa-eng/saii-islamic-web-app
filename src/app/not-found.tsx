import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { ErrorState, outlineAction, primaryAction } from "@/components/error-state";

export default function NotFound() {
  return (
    <AppShell>
      <ErrorState
        code="٤٠٤"
        title="الصفحة غير موجودة"
        message="الرابط الذي فتحته ليس في سعي. ارجع للرئيسية، أو افتح المصحف من حيث توقفت."
        actions={
          <>
            <Link href="/" className={primaryAction}>الرئيسية</Link>
            <Link href="/quran" className={outlineAction}>القرآن الكريم</Link>
          </>
        }
      />
    </AppShell>
  );
}
