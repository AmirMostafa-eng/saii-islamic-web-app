"use client";

import { useEffect } from "react";
import { useLanguage } from "@/components/language-provider";

// The document's own metadata is rendered on the server in Arabic; this keeps
// the title, description and the share-card tags in step with the chosen
// language once the app is running on the client.
export function LocaleMetadata() {
  const { locale, t } = useLanguage();
  const { title, description } = t.pages.misc.meta;

  useEffect(() => {
    document.title = title;
    const setMeta = (selector: string, value: string) => {
      document.querySelector(selector)?.setAttribute("content", value);
    };
    setMeta('meta[name="description"]', description);
    setMeta('meta[property="og:title"]', title);
    setMeta('meta[property="og:description"]', description);
    setMeta('meta[property="og:locale"]', locale === "ar" ? "ar_EG" : "en_US");
    setMeta('meta[name="twitter:title"]', title);
    setMeta('meta[name="twitter:description"]', description);
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
  }, [locale, title, description]);

  return null;
}
