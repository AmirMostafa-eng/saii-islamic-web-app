"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icons";

type Book = { number: string; nameAr: string; hadithCount: number };

type Collection = {
  name: string;
  titleAr: string;
  authorAr: string;
  hadithCount: number;
  cover: string | null;
  coverAuthor: string | null;
  coverLicense: string | null;
  coverSource: string | null;
  books: Book[];
};

type Payload = { collections: Collection[] };

// Arabic-Indic digits with the separator on the baseline: ٧،٢٧٧ rather than ٧٬٢٧٧.
function count(value: number) {
  const digits = value.toLocaleString("ar-EG", { useGrouping: false });
  const groups: string[] = [];
  for (let end = digits.length; end > 0; end -= 3) groups.unshift(digits.slice(Math.max(0, end - 3), end));
  return groups.join("،");
}

function normalize(value: string) {
  return value
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .trim();
}

export function HadithLibrary() {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/data/hadith.json")
      .then((response) => {
        if (!response.ok) throw new Error("hadith data");
        return response.json() as Promise<Payload>;
      })
      .then((payload) => {
        if (!payload || !Array.isArray(payload.collections)) throw new Error("hadith data");
        if (active) setData(payload);
      })
      .catch(() => {
        if (active) setError("تعذّر تحميل كتب الحديث. تحقق من اتصالك ثم أعد المحاولة.");
      });
    return () => {
      active = false;
    };
  }, []);

  const collections = useMemo(() => data?.collections ?? [], [data]);
  const credits = useMemo(() => {
    const byLicense = new Map<string, string[]>();
    for (const collection of collections) {
      if (!collection.coverAuthor || !collection.coverLicense) continue;
      const list = byLicense.get(collection.coverLicense) ?? [];
      if (!list.includes(collection.coverAuthor)) list.push(collection.coverAuthor);
      byLicense.set(collection.coverLicense, list);
    }
    return Array.from(byLicense.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [collections]);
  const needle = normalize(search);
  const visible = needle
    ? collections.filter((collection) =>
        normalize(`${collection.titleAr} ${collection.authorAr}`).includes(needle),
      )
    : collections;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-primary-900 px-6 py-9 text-primary-100 sm:px-10 sm:py-12 dark:bg-surface-night-high">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.22]"
          style={{
            backgroundImage: "radial-gradient(circle at 1px 1px, currentColor 1.4px, transparent 0)",
            backgroundSize: "20px 20px",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-16 -top-20 size-64 rounded-full bg-primary-500/30 blur-3xl"
        />
        <div className="relative">
          <p className="text-xs font-semibold tracking-[0.2em] text-primary-300">المكتبة</p>
          <h1 className="mt-3 font-brand text-4xl leading-tight text-white sm:text-5xl">الحديث النبوي</h1>
          <p className="mt-4 max-w-xl text-sm leading-8 text-primary-100/85 sm:text-[15px]">
            خمسة عشر كتاباً من كتب الحديث والسنن والمسانيد والأذكار، كل كتاب مرتّب على أبوابه. اختر كتاباً لعرض أبوابه وعدد أحاديث كل باب.
          </p>
          {collections.length ? (
            <div className="mt-5 flex flex-wrap items-center gap-2 text-xs font-semibold text-primary-100">
              <span className="rounded-full bg-white/10 px-3 py-1.5">
                {collections.length.toLocaleString("ar-EG")} كتاباً
              </span>
              <span className="rounded-full bg-white/10 px-3 py-1.5">
                {count(collections.reduce((total, collection) => total + collection.hadithCount, 0))} حديث
              </span>
            </div>
          ) : null}
          <form
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              setSearch(query.trim());
            }}
            className="mt-5 max-w-xl"
          >
            <div className="flex items-center gap-2">
              <span className="relative block min-w-0 flex-1">
                <label htmlFor="hadith-search" className="sr-only">
                  ابحث في كتب الحديث
                </label>
                <Icon
                  name="search"
                  className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-primary-100/60"
                />
                <input
                  id="hadith-search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  type="search"
                  enterKeyHint="search"
                  placeholder="ابحث في كتب الحديث"
                  className="min-h-12 w-full rounded-xl border border-white/20 bg-white/10 ps-11 pe-4 text-sm text-white outline-none placeholder:text-primary-100/60 focus:border-primary-300 focus:ring-2 focus:ring-primary-300/30"
                />
              </span>
              <button
                type="submit"
                className="min-h-12 shrink-0 rounded-xl bg-gold px-5 text-sm font-bold text-white transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-300"
              >
                بحث
              </button>
            </div>
            <p className="mt-2 text-[11px] leading-5 text-primary-100/60">النتائج تظهر بعد الضغط على بحث</p>
          </form>
        </div>
      </section>

      {error ? (
        <div className="rounded-2xl border border-outline bg-surface p-6 text-center dark:border-outline-night dark:bg-surface-night">
          <p className="font-semibold">{error}</p>
        </div>
      ) : null}

      {!data && !error ? (
        <div className="py-16 text-center text-sm text-ink-muted dark:text-ink-night-muted">جارٍ تحميل الكتب…</div>
      ) : null}

      {needle && collections.length ? (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-ink-muted dark:text-ink-night-muted">
          <p>
            {visible.length
              ? `${count(visible.length)} من ${count(collections.length)} كتاباً تطابق «${search}»`
              : `لا يوجد كتاب يطابق «${search}»`}
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setSearch("");
            }}
            className="font-semibold text-primary-700 underline dark:text-primary-300"
          >
            عرض كل الكتب
          </button>
        </div>
      ) : null}

      {visible.length ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((collection) => (
            <Link
              key={collection.name}
              href={`/hadith/${collection.name}`}
              className="group block rounded-[22px] border border-outline p-[3px] transition duration-200 hover:-translate-y-0.5 hover:border-outline-strong dark:border-outline-night dark:hover:border-outline-night-strong"
            >
              <div className="flex min-h-[8.5rem] items-stretch gap-3 rounded-[18px] border border-outline bg-surface p-3 dark:border-outline-night dark:bg-surface-night">
                <div className="relative w-[84px] shrink-0 overflow-hidden rounded-xl bg-surface-high dark:bg-surface-night-high">
                  {collection.cover ? (
                    <Image
                      src={collection.cover}
                      alt={`غلاف ${collection.titleAr}`}
                      fill
                      sizes="84px"
                      className="object-cover transition duration-500 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div aria-hidden="true" className="grid h-full w-full place-items-center bg-primary-900 text-primary-300 dark:bg-surface-night-high">
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 opacity-[0.18]"
                        style={{
                          backgroundImage: "radial-gradient(circle at 1px 1px, currentColor 1.2px, transparent 0)",
                          backgroundSize: "12px 12px",
                        }}
                      />
                      <Icon name="book" className="relative size-7" />
                    </div>
                  )}
                </div>
                <div className="flex min-w-0 flex-1 flex-col justify-center text-start">
                  <p className="font-amiri text-[18px] leading-7 text-primary-900 dark:text-ink-night">
                    {collection.titleAr}
                  </p>
                  <p className="mt-1 font-amiri text-[13px] text-ink-muted dark:text-ink-night-muted">{collection.authorAr}</p>
                  <p className="mt-1 text-xs font-semibold text-primary-700 dark:text-primary-300">
                    {count(collection.hadithCount)} حديث
                  </p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      ) : null}

      {credits.length ? (
        <p className="px-1 text-[11px] leading-6 text-ink-muted dark:text-ink-night-muted">
          أغلفة الكتب من{" "}
          <a href="https://commons.wikimedia.org" target="_blank" rel="noreferrer" className="font-semibold text-primary-700 underline dark:text-primary-300">
            ويكيميديا كومنز
          </a>
          {credits.map(([license, names], index) => (
            <span key={license}>
              {index === 0 ? ": " : "، "}
              {names.join("، ")} (رخصة{" "}
              <a
                href={license.includes("4.0") ? "https://creativecommons.org/licenses/by-sa/4.0/" : "https://creativecommons.org/licenses/by-sa/3.0/"}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-primary-700 underline dark:text-primary-300"
              >
                {license}
              </a>
              )
            </span>
          ))}
          . الصور معدّلة بالقص والتصغير.
        </p>
      ) : null}

    </div>
  );
}
