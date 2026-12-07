"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";

type Book = { number: string; nameAr: string; hadithCount: number };

type Collection = {
  name: string;
  titleAr: string;
  hadithCount: number;
  cover: string;
  coverAuthor: string;
  coverLicense: string;
  coverSource: string;
  books: Book[];
};

type Payload = { collections: Collection[] };

function count(value: number) {
  return value.toLocaleString("ar-EG");
}

export function HadithLibrary() {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/data/hadith.json", { cache: "force-cache" })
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

  const collections = data?.collections ?? [];
  const authors = Array.from(new Set(collections.map((collection) => collection.coverAuthor)));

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
            كتب السنة الستة، كل كتاب مرتّب على أبوابه. اختر كتاباً لعرض أبوابه وعدد أحاديث كل باب.
          </p>
          {collections.length ? (
            <div className="mt-5 flex flex-wrap items-center gap-2 text-xs font-semibold text-primary-100">
              <span className="rounded-full bg-white/10 px-3 py-1.5">
                {collections.length.toLocaleString("ar-EG")} كتب
              </span>
              <span className="rounded-full bg-white/10 px-3 py-1.5">
                {count(collections.reduce((total, collection) => total + collection.hadithCount, 0))} حديث
              </span>
            </div>
          ) : null}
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

      {collections.length ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
          {collections.map((collection) => (
            <Link
              key={collection.name}
              href={`/hadith/${collection.name}`}
              className="group overflow-hidden rounded-2xl border border-outline bg-surface shadow-calm transition duration-200 hover:-translate-y-0.5 hover:border-outline-strong dark:border-outline-night dark:bg-surface-night dark:hover:border-outline-night-strong"
            >
              <div className="relative aspect-[3/4] overflow-hidden bg-surface-high dark:bg-surface-night-high">
                <Image
                  src={collection.cover}
                  alt={`غلاف ${collection.titleAr}`}
                  fill
                  sizes="(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 45vw"
                  className="object-cover transition duration-500 group-hover:scale-[1.03]"
                />
              </div>
              <div className="flex items-start justify-between gap-2 p-3 sm:p-4">
                <div className="min-w-0">
                  <p className="truncate font-bold text-primary-900 dark:text-ink-night">{collection.titleAr}</p>
                  <p className="mt-1 text-xs text-ink-muted dark:text-ink-night-muted">{count(collection.hadithCount)} حديث</p>
                </div>
                <Icon name="chevron" className="mt-1 size-4 shrink-0 rotate-180 text-ink-muted transition group-hover:text-primary-700 dark:text-ink-night-muted dark:group-hover:text-primary-300" />
              </div>
            </Link>
          ))}
        </div>
      ) : null}

      {collections.length ? (
        <p className="px-1 text-[11px] leading-6 text-ink-muted dark:text-ink-night-muted">
          أغلفة الكتب من{" "}
          <a href="https://commons.wikimedia.org" target="_blank" rel="noreferrer" className="font-semibold text-primary-700 underline dark:text-primary-300">
            ويكيميديا كومنز
          </a>
          : {authors.join("، ")} — رخصة{" "}
          <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noreferrer" className="font-semibold text-primary-700 underline dark:text-primary-300">
            CC BY-SA 3.0
          </a>{" "}
          و
          <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer" className="font-semibold text-primary-700 underline dark:text-primary-300">
            CC BY-SA 4.0
          </a>
          . الصور معدّلة بالقص والتصغير.
        </p>
      ) : null}
    </div>
  );
}
