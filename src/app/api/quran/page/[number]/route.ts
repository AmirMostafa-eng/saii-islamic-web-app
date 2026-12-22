import { fetchPageUpstream, isPageNumber } from "@/lib/quran-page-source";

type Context = { params: Promise<{ number: string }> };

export const revalidate = 31536000;

export async function GET(_request: Request, { params }: Context) {
  const page = Number((await params).number);
  if (!isPageNumber(page)) return Response.json({ error: "رقم الصفحة غير صحيح" }, { status: 400 });
  try {
    const payload = await fetchPageUpstream(page);
    return Response.json(payload, { headers: { "Cache-Control": "public, max-age=31536000, immutable" } });
  } catch {
    return Response.json({ success: false, error: "تعذّر تحميل صفحة المصحف. تحقق من اتصال الإنترنت ثم أعد المحاولة." }, { status: 503 });
  }
}
