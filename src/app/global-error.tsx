"use client";

import { useState } from "react";
import { getDictionary, getStoredLocale, dirForLocale, type Locale } from "@/lib/i18n";

// The last boundary: it replaces the root layout, so it cannot rely on the
// app's stylesheet, shell or language provider. Everything here is inline and
// self-contained, and the saved language is read straight from storage.
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // Read once, while rendering: this boundary has no providers to ask.
  const [locale] = useState<Locale>(() => getStoredLocale());

  const copy = getDictionary(locale).pages.misc.globalError;
  const arabic = locale === "ar";

  return (
    <html lang={locale} dir={dirForLocale(locale)}>
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "#F8F2E2",
          color: "#0B2229",
          fontFamily: arabic ? '"Noto Kufi Arabic", system-ui, sans-serif' : "system-ui, sans-serif",
          padding: "2rem",
          textAlign: "center",
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: "1.5rem", fontWeight: 700 }}>{copy.title}</h1>
          <p style={{ margin: "0.75rem 0 0", fontSize: "0.875rem", lineHeight: 1.9, color: "#5E6B68" }}>
            {copy.message}
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: "1.5rem",
              minHeight: 48,
              border: 0,
              borderRadius: 12,
              background: "#0B3C49",
              color: "#ffffff",
              padding: "0 1.5rem",
              fontSize: "0.875rem",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            {copy.retry}
          </button>
        </div>
      </body>
    </html>
  );
}
