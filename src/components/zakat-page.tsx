"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Icon } from "@/components/icons";

// النصاب: ٨٥ جرامًا من الذهب الخالص (عيار ٢٤) أو ٥٩٥ جرامًا من الفضة،
// والمقدار الواجب ربع العشر (٢٫٥٪) بعد خصم الديون وحوْل الحول.
const GOLD_NISAB_GRAMS = 85;
const SILVER_NISAB_GRAMS = 595;
const ZAKAT_RATE = 0.025;
const KARATS = [24, 21, 18] as const;

type Karat = (typeof KARATS)[number];
type Basis = "gold" | "silver";

// ar-EG groups digits with U+066C, which sits high beside the Arabic-Indic
// digits. The group separator here is a plain comma, low on the baseline, and
// the digits stay Arabic-Indic.
const formatNumber = (value: number, fractionDigits = 0) =>
  value
    .toLocaleString("ar-EG", { maximumFractionDigits: fractionDigits, minimumFractionDigits: 0 })
    .replace(/\u066C/g, ",");

const formatMoney = (value: number) => `${formatNumber(value, 2)} ج.م`;

const toAmount = (raw: string) => {
  const cleaned = raw.replace(/[^\d.]/g, "");
  if (!cleaned) return 0;
  const value = Number(cleaned);
  return Number.isFinite(value) && value > 0 ? value : 0;
};

export function ZakatPage() {
  const [cash, setCash] = useState("");
  const [goldGrams, setGoldGrams] = useState("");
  const [silverGrams, setSilverGrams] = useState("");
  const [business, setBusiness] = useState("");
  const [debts, setDebts] = useState("");
  const [karat, setKarat] = useState<Karat>(21);
  const [basis, setBasis] = useState<Basis>("gold");
  const [goldPrice, setGoldPrice] = useState("");
  const [silverPrice, setSilverPrice] = useState("");

  const totals = useMemo(() => {
    const cashValue = toAmount(cash);
    const goldValue = toAmount(goldGrams) * toAmount(goldPrice) * (karat / 24);
    const silverValue = toAmount(silverGrams) * toAmount(silverPrice);
    const businessValue = toAmount(business);
    const debtsValue = toAmount(debts);
    const assets = cashValue + goldValue + silverValue + businessValue;
    const base = Math.max(0, assets - debtsValue);
    const nisab = basis === "gold" ? GOLD_NISAB_GRAMS * toAmount(goldPrice) : SILVER_NISAB_GRAMS * toAmount(silverPrice);
    return { assets, debtsValue, base, nisab, zakat: base * ZAKAT_RATE };
  }, [cash, goldGrams, silverGrams, business, debts, karat, basis, goldPrice, silverPrice]);

  const hasPrice = totals.nisab > 0;
  const reachedNisab = hasPrice && totals.base >= totals.nisab;

  return (
    <div className="mx-auto max-w-2xl font-sans-arabic">
      <header className="mb-5">
        <Link href="/" className="mb-2 inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-primary-700 dark:text-primary-300">
          <Icon name="chevron" className="size-3" />
          الرئيسية
        </Link>
        <h1 className="font-messiri text-[26px] font-bold leading-[1.35] text-primary-900 dark:text-primary-200">حاسبة الزكاة</h1>
        <p className="mt-1 text-[13px] leading-7 text-ink-muted dark:text-ink-night-muted">زكاة المال: ٢٫٥٪ على ما بلغ النصاب وحال عليه الحول.</p>
      </header>

      <div className="space-y-3.5">
        <section className="rounded-[18px] border border-outline bg-surface p-4 shadow-calm dark:border-outline-night dark:bg-surface-night">
          <div className="mb-1 flex items-center justify-between">
            <h2 className="font-messiri text-[15px] font-bold text-ink dark:text-ink-night">أموال الزكاة</h2>
            <span className="rounded-full bg-primary-100 px-2.5 py-0.5 text-[10px] font-bold text-primary-900 dark:bg-surface-night-high dark:text-primary-300">ج.م</span>
          </div>

          <div>
          <Row label="النقد والمدخرات">
            <NumberBox>
              <input
                aria-label="النقد والمدخرات بالجنيه"
                inputMode="decimal"
                value={cash}
                onChange={(event) => setCash(event.target.value)}
                placeholder="0"
                className="w-24 bg-transparent text-center font-amiri text-[16px] text-ink outline-none placeholder:text-ink-muted/50 dark:text-ink-night"
              />
              <span className="text-[10px] text-ink-muted dark:text-ink-night-muted">ج.م</span>
            </NumberBox>
          </Row>

          <Row label="الذهب">
            <NumberBox>
              <input
                aria-label="وزن الذهب بالجرام"
                inputMode="decimal"
                value={goldGrams}
                onChange={(event) => setGoldGrams(event.target.value)}
                placeholder="0"
                className="w-12 bg-transparent text-center font-amiri text-[16px] text-ink outline-none placeholder:text-ink-muted/50 dark:text-ink-night"
              />
              <span className="text-[10px] text-ink-muted dark:text-ink-night-muted">جرام · عيار</span>
              <select
                aria-label="عيار الذهب"
                value={karat}
                onChange={(event) => setKarat(Number(event.target.value) as Karat)}
                className="rounded-md bg-transparent font-amiri text-[13px] text-ink outline-none dark:text-ink-night"
              >
                {KARATS.map((option) => (
                  <option key={option} value={option}>
                    {formatNumber(option)}
                  </option>
                ))}
              </select>
            </NumberBox>
          </Row>

          <Row label="الفضة">
            <NumberBox>
              <input
                aria-label="وزن الفضة بالجرام"
                inputMode="decimal"
                value={silverGrams}
                onChange={(event) => setSilverGrams(event.target.value)}
                placeholder="0"
                className="w-16 bg-transparent text-center font-amiri text-[16px] text-ink outline-none placeholder:text-ink-muted/50 dark:text-ink-night"
              />
              <span className="text-[10px] text-ink-muted dark:text-ink-night-muted">جرام</span>
            </NumberBox>
          </Row>

          <Row label="عروض التجارة والأسهم">
            <NumberBox>
              <input
                aria-label="قيمة عروض التجارة والأسهم"
                inputMode="decimal"
                value={business}
                onChange={(event) => setBusiness(event.target.value)}
                placeholder="0"
                className="w-24 bg-transparent text-center font-amiri text-[16px] text-ink outline-none placeholder:text-ink-muted/50 dark:text-ink-night"
              />
              <span className="text-[10px] text-ink-muted dark:text-ink-night-muted">ج.م</span>
            </NumberBox>
          </Row>

          <Row label="ديون عليّ" hint="تُخصم">
            <NumberBox>
              <input
                aria-label="الديون المخصومة"
                inputMode="decimal"
                value={debts}
                onChange={(event) => setDebts(event.target.value)}
                placeholder="0"
                className="w-24 bg-transparent text-center font-amiri text-[16px] text-ink outline-none placeholder:text-ink-muted/50 dark:text-ink-night"
              />
              <span className="text-[10px] text-ink-muted dark:text-ink-night-muted">ج.م</span>
            </NumberBox>
          </Row>
          </div>
        </section>

        <section className="rounded-[18px] border border-outline bg-surface p-4 shadow-calm dark:border-outline-night dark:bg-surface-night">
          <div className="mb-1 flex items-center justify-between">
            <h2 className="font-messiri text-[15px] font-bold text-ink dark:text-ink-night">النصاب</h2>
            <span className="rounded-full border border-outline px-2.5 py-0.5 text-[10px] font-semibold text-ink-muted dark:border-outline-night dark:text-ink-night-muted">اليوم</span>
          </div>

          <div>
          <Row label="أساس النصاب">
            <div className="flex gap-0.5 rounded-[10px] border border-outline bg-surface-canvas p-0.5 dark:border-outline-night dark:bg-surface-night-high">
              <BasisButton active={basis === "gold"} onClick={() => setBasis("gold")} label={`الذهب ${formatNumber(GOLD_NISAB_GRAMS)} جم`} />
              <BasisButton active={basis === "silver"} onClick={() => setBasis("silver")} label={`الفضة ${formatNumber(SILVER_NISAB_GRAMS)} جم`} />
            </div>
          </Row>

          <Row label="سعر جرام الذهب عيار ٢٤">
            <NumberBox>
              <input
                aria-label="سعر جرام الذهب عيار ٢٤"
                inputMode="decimal"
                value={goldPrice}
                onChange={(event) => setGoldPrice(event.target.value)}
                placeholder="0"
                className="w-20 bg-transparent text-center font-amiri text-[16px] text-ink outline-none placeholder:text-ink-muted/50 dark:text-ink-night"
              />
              <span className="text-[10px] text-ink-muted dark:text-ink-night-muted">ج.م</span>
            </NumberBox>
          </Row>

          <Row label="سعر جرام الفضة">
            <NumberBox>
              <input
                aria-label="سعر جرام الفضة"
                inputMode="decimal"
                value={silverPrice}
                onChange={(event) => setSilverPrice(event.target.value)}
                placeholder="0"
                className="w-20 bg-transparent text-center font-amiri text-[16px] text-ink outline-none placeholder:text-ink-muted/50 dark:text-ink-night"
              />
              <span className="text-[10px] text-ink-muted dark:text-ink-night-muted">ج.م</span>
            </NumberBox>
          </Row>

          </div>
          <div className="mt-1 flex items-center justify-between border-t border-dashed border-outline pt-2.5 text-[12px] text-ink-muted dark:border-outline-night dark:text-ink-night-muted">
            <span>النصاب اليوم</span>
            <strong className="font-amiri text-[17px] font-bold text-gold dark:text-primary-300">
              {hasPrice ? formatMoney(totals.nisab) : "—"}
            </strong>
          </div>
        </section>

        <section
          aria-live="polite"
          className="relative overflow-hidden rounded-[118px_118px_18px_18px] border-2 border-primary-300 bg-primary-900 px-4 pb-6 pt-8 text-center text-[#F8F2E2] shadow-[0_6px_22px_-12px_rgba(11,60,73,0.35)] dark:bg-surface-night-high"
        >
          <span aria-hidden="true" className="pointer-events-none absolute inset-x-4 top-2.5 rounded-[120px_120px_0_0] border-t border-primary-300/40" />
          {hasPrice ? (
            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${reachedNisab ? "bg-primary-300/20 text-primary-300" : "bg-white/10 text-[#F8F2E2]/85"}`}>
              {reachedNisab ? "بلغ النصاب" : "لم يبلغ النصاب"}
            </span>
          ) : null}
          <p className="mt-3 text-[12px] text-[#F8F2E2]/80">الزكاة المستحقة</p>
          {hasPrice && !reachedNisab ? (
            <p className="mt-1 text-[22px] font-bold leading-[1.5]">لا زكاة على هذا المال</p>
          ) : (
            <p className="mt-0.5 font-amiri text-[46px] font-bold leading-[1.3]">
              {hasPrice ? (
                <>
                  {formatNumber(totals.zakat, 2)}
                  <span className="ms-1 font-sans-arabic text-[15px] font-normal text-[#F8F2E2]/75">ج.م</span>
                </>
              ) : (
                "—"
              )}
            </p>
          )}
          <p className="mt-0.5 text-[11px] text-[#F8F2E2]/70">
            {hasPrice
              ? reachedNisab
                ? `٢٫٥٪ من ${formatMoney(totals.base)}`
                : `الوعاء الزكوي ${formatMoney(totals.base)} أقل من النصاب`
              : "أدخل سعر الجرام لحساب النصاب"}
          </p>
        </section>

        <section className="rounded-[18px] border border-outline bg-surface p-4 shadow-calm dark:border-outline-night dark:bg-surface-night">
          <div className="mb-1 flex items-center justify-between">
            <h2 className="font-messiri text-[15px] font-bold text-ink dark:text-ink-night">التفصيل</h2>
            <span className="rounded-full border border-outline px-2.5 py-0.5 text-[10px] font-semibold text-ink-muted dark:border-outline-night dark:text-ink-night-muted">ج.م</span>
          </div>
          <div>
            <DetailRow label="مجموع الأموال" value={formatMoney(totals.assets)} />
            <DetailRow label="ديون مخصومة" value={`− ${formatMoney(totals.debtsValue)}`} />
            <DetailRow label="الوعاء الزكوي" value={formatMoney(totals.base)} strong />
            <DetailRow label="النصاب" value={hasPrice ? formatMoney(totals.nisab) : "—"} />
          </div>
        </section>

        <section className="rounded-[18px] border border-outline bg-surface p-4 shadow-calm dark:border-outline-night dark:bg-surface-night">
          <h2 className="font-messiri text-[15px] font-bold text-ink dark:text-ink-night">كيف تُحسب</h2>
          <div>
            <StepRow number="١" text={`النصاب: ${formatNumber(GOLD_NISAB_GRAMS)} جرامًا من الذهب أو ${formatNumber(SILVER_NISAB_GRAMS)} جرامًا من الفضة.`} />
            <StepRow number="٢" text="الحول: سنة قمرية كاملة على المال وهو بالغ النصاب." />
            <StepRow number="٣" text="القدر الواجب: ٢٫٥٪ من الوعاء الزكوي." />
          </div>
        </section>

        <p className="flex items-start gap-1.5 px-0.5 pb-2 text-[11px] leading-7 text-ink-muted dark:text-ink-night-muted">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="mt-1.5 size-3 shrink-0 text-gold">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 11v6M12 7.6v.6" />
          </svg>
          الأسعار يدخلها المستخدم، والحساب تقديري حتى تراجع سعر اليوم.
        </p>
      </div>
    </div>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 border-t border-outline/70 py-2 first:border-t-0 dark:border-outline-night/70">
      <span className="flex items-center gap-1.5 text-[13px] text-ink dark:text-ink-night">
        {label}
        {hint ? <span className="rounded-md border border-outline px-1.5 py-px text-[10px] text-ink-muted dark:border-outline-night dark:text-ink-night-muted">{hint}</span> : null}
      </span>
      {children}
    </div>
  );
}

function NumberBox({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex min-w-[150px] items-center justify-center gap-1 rounded-[10px] border border-outline bg-surface-canvas px-2 py-1 dark:border-outline-night dark:bg-surface-night-high">
      {children}
    </span>
  );
}

function BasisButton({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-[8px] px-2 py-1 text-[10px] font-semibold transition-colors ${
        active ? "bg-primary-900 text-white dark:bg-primary-300 dark:text-primary-900" : "text-ink-muted dark:text-ink-night-muted"
      }`}
    >
      {label}
    </button>
  );
}

function DetailRow({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between border-t border-outline/70 py-2 first-of-type:border-t-0 dark:border-outline-night/70">
      <span className={`text-[13px] ${strong ? "font-bold text-gold dark:text-primary-300" : "text-ink dark:text-ink-night"}`}>{label}</span>
      <span className={`font-amiri text-[15px] ${strong ? "font-bold text-gold dark:text-primary-300" : "text-ink dark:text-ink-night"}`}>{value}</span>
    </div>
  );
}

function StepRow({ number, text }: { number: string; text: string }) {
  return (
    <div className="flex items-start gap-2 border-t border-outline/70 py-2 first-of-type:border-t-0 dark:border-outline-night/70">
      <span className="mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-full bg-primary-100 font-amiri text-[10px] text-primary-900 dark:bg-surface-night-high dark:text-primary-300">
        {number}
      </span>
      <p className="text-[12px] leading-7 text-ink-muted dark:text-ink-night-muted">{text}</p>
    </div>
  );
}
