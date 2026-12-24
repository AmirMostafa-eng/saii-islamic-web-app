"use client";

import { useEffect, useRef, useState } from "react";
import { defaultSettings, exportAppData, getSettings, importAppData, resetAppData, updateSettings, type PrayerSettings } from "@/lib/storage";
import { notificationSupport, requestNotificationPermission, type NotificationSupport } from "@/lib/prayer-notifications";

export function SettingsPage() {
  const [settings, setSettings] = useState<PrayerSettings>(defaultSettings);
  const [message, setMessage] = useState("");
  const [notifySupport, setNotifySupport] = useState<NotificationSupport>("unsupported");
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => { const frame = requestAnimationFrame(() => { setSettings(getSettings()); setNotifySupport(notificationSupport()); }); return () => cancelAnimationFrame(frame); }, []);

  const update = (patch: Partial<PrayerSettings>) => { updateSettings(patch); setSettings(getSettings()); setMessage("تم حفظ الإعدادات على هذا الجهاز."); };

  // Permission is asked for here, on the user's tap, never on page load. The
  // saved opt-in only turns on once the browser actually grants it.
  async function toggleNotifications() {
    if (settings.prayerNotifications) { update({ prayerNotifications: false }); setMessage("تم إيقاف تنبيهات الصلاة."); return; }
    const permission = await requestNotificationPermission();
    setNotifySupport(permission);
    if (permission === "granted") { update({ prayerNotifications: true }); setMessage("تم تفعيل تنبيهات الصلاة على هذا الجهاز."); }
    else if (permission === "denied") setMessage("الإشعارات محظورة لهذا الموقع من إعدادات المتصفح. اسمح بها من هناك ثم فعّل التنبيهات هنا.");
    else if (permission === "unsupported") setMessage("هذا المتصفح لا يدعم الإشعارات.");
    else setMessage("لم يتم منح إذن الإشعارات، فظلت التنبيهات متوقفة.");
  }

  function exportData() {
    const blob = new Blob([JSON.stringify(exportAppData(), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
    anchor.href = url; anchor.download = `saei-backup-${new Date().toISOString().slice(0, 10)}.json`; anchor.click(); URL.revokeObjectURL(url);
    setMessage("تم تنزيل نسخة بياناتك.");
  }

  async function importData(file?: File) {
    if (!file) return;
    try { const ok = importAppData(JSON.parse(await file.text())); setMessage(ok ? "تم استيراد بياناتك." : "الملف لا يبدو نسخة صالحة من سعي."); if (ok) setSettings(getSettings()); }
    catch { setMessage("تعذر قراءة الملف. تأكد من اختيار نسخة JSON صحيحة."); }
    if (fileInput.current) fileInput.current.value = "";
  }

  return <div className="mx-auto max-w-3xl"><header className="mb-7"><p className="mb-2 text-xs font-bold text-gold">تخصيص سعي</p><h1 className="text-3xl font-bold text-primary-900 dark:text-primary-200">الإعدادات</h1><p className="mt-2 text-sm text-ink-muted dark:text-ink-night-muted">تُحفظ تفضيلاتك على هذا الجهاز فقط.</p></header>
    <div className="space-y-4">
      <section className="rounded-2xl border border-outline bg-surface p-5 dark:border-outline-night dark:bg-surface-night"><h2 className="text-lg font-bold">المظهر</h2><div className="mt-4 flex flex-wrap gap-2"><button onClick={() => update({ theme: "light" })} aria-pressed={settings.theme === "light"} className={`min-h-11 rounded-xl px-4 text-sm font-semibold ${settings.theme === "light" ? "bg-primary-900 text-white" : "bg-surface-canvas dark:bg-surface-night-high"}`}>فاتح</button><button onClick={() => update({ theme: "dark" })} aria-pressed={settings.theme === "dark"} className={`min-h-11 rounded-xl px-4 text-sm font-semibold ${settings.theme === "dark" ? "bg-primary-900 text-white" : "bg-surface-canvas dark:bg-surface-night-high"}`}>داكن</button></div></section>
      <section className="rounded-2xl border border-outline bg-surface p-5 dark:border-outline-night dark:bg-surface-night"><h2 className="text-lg font-bold">حجم خط القرآن</h2><div className="mt-4 flex items-center gap-4"><input aria-label="حجم خط القرآن" type="range" min="80" max="150" step="5" value={settings.fontSize} onChange={(event) => update({ fontSize: Number(event.target.value) })} className="flex-1 accent-primary-800"/><span className="w-14 text-center text-sm">{settings.fontSize}%</span></div></section>
      <section className="rounded-2xl border border-outline bg-surface p-5 dark:border-outline-night dark:bg-surface-night"><h2 className="text-lg font-bold">تنبيهات الصلاة</h2><p className="mt-2 text-sm leading-7 text-ink-muted dark:text-ink-night-muted">تنبيه على هذا الجهاز عند دخول وقت كل صلاة، حسب موقعك وطريقة الحساب المحفوظة. يعمل أثناء فتح سعي في المتصفح أو تثبيته كتطبيق؛ لا يوجد خادم يرسل التنبيهات، فإذا أُغلق المتصفح تماماً لن يصلك التنبيه حتى تفتح سعي من جديد.</p><div className="mt-4 flex flex-wrap items-center gap-3"><button type="button" role="switch" aria-checked={settings.prayerNotifications} disabled={notifySupport === "unsupported"} onClick={() => void toggleNotifications()} className={`min-h-11 rounded-xl px-4 text-sm font-semibold disabled:opacity-50 ${settings.prayerNotifications ? "bg-primary-900 text-white" : "bg-surface-canvas dark:bg-surface-night-high"}`}>{settings.prayerNotifications ? "التنبيهات مفعّلة" : "تفعيل التنبيهات"}</button>{notifySupport === "unsupported" && <span className="text-sm text-ink-muted dark:text-ink-night-muted">هذا المتصفح لا يدعم الإشعارات.</span>}{notifySupport === "denied" && <span className="text-sm text-ink-muted dark:text-ink-night-muted">الإشعارات محظورة من إعدادات المتصفح لهذا الموقع، فلن تصل التنبيهات حتى تسمح بها من هناك.</span>}</div></section>
      <section className="rounded-2xl border border-outline bg-surface p-5 dark:border-outline-night dark:bg-surface-night"><h2 className="text-lg font-bold">بياناتك</h2><p className="mt-2 text-sm leading-7 text-ink-muted dark:text-ink-night-muted">موضع القراءة، الآيات المحفوظة، إعدادات الصلاة وتقدم الأذكار موجودة في هذا المتصفح. قد تفقدها عند حذف بيانات المتصفح أو تبديل الهاتف. نزّل نسخة احتياطية لنقلها يدوياً.</p><div className="mt-4 flex flex-wrap gap-2"><button onClick={exportData} className="min-h-11 rounded-xl bg-primary-900 px-4 text-sm font-bold text-white">تصدير نسخة JSON</button><button onClick={() => fileInput.current?.click()} className="min-h-11 rounded-xl border border-outline px-4 text-sm font-semibold dark:border-outline-night">استيراد نسخة</button><input ref={fileInput} type="file" accept="application/json,.json" className="sr-only" aria-label="اختيار ملف نسخة احتياطية" onChange={(event) => void importData(event.target.files?.[0])}/></div></section>
      <section className="rounded-2xl border border-outline bg-surface p-5 dark:border-outline-night dark:bg-surface-night"><h2 className="text-lg font-bold">مسح بيانات الجهاز</h2><p className="mt-2 text-sm leading-7 text-ink-muted dark:text-ink-night-muted">سيتم حذف الإعدادات والمواضع المحفوظة وتقدم الأذكار من هذا المتصفح.</p><button onClick={() => { if (window.confirm("هل تريد مسح كل بيانات سعي المحفوظة على هذا الجهاز؟")) { resetAppData(); setSettings(getSettings()); setMessage("تم مسح البيانات."); } }} className="mt-4 min-h-11 rounded-xl border border-red-300 px-4 text-sm font-semibold text-red-700 dark:border-red-900 dark:text-red-300">مسح كل البيانات</button></section>
      {message && <p aria-live="polite" role="status" className="rounded-xl bg-primary-100 p-3 text-sm font-semibold text-primary-900 dark:bg-surface-night-high dark:text-primary-200">{message}</p>}
    </div>
  </div>;
}
