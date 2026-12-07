"use client";

// The last boundary: it replaces the root layout, so it cannot rely on the
// app's stylesheet or shell. Everything here is inline and self-contained.
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="ar" dir="rtl">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "#F8F2E2",
          color: "#0B2229",
          fontFamily: '"Noto Kufi Arabic", system-ui, sans-serif',
          padding: "2rem",
          textAlign: "center",
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: "1.5rem", fontWeight: 700 }}>حدث خطأ</h1>
          <p style={{ margin: "0.75rem 0 0", fontSize: "0.875rem", lineHeight: 1.9, color: "#5E6B68" }}>
            تعذّر تحميل التطبيق. أعد المحاولة.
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
            إعادة المحاولة
          </button>
        </div>
      </body>
    </html>
  );
}
