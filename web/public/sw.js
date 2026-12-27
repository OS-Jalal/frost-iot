// Shows open alerts when the server sends a wake-up push. Nothing is cached.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

async function get(query) {
  const response = await fetch("api.php?" + query, { credentials: "same-origin", cache: "no-store" });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}
const TITLES = { high: "دمای بالا", low: "دمای پایین", offline: "توقف ارسال دستگاه", api: "قطع سرور داده",
  sensor: "خطای حسگر", stuck: "حسگر ثابت مانده", overwork: "کمپرسور پرکار", nocycle: "سرمایش دیده نمی‌شود" };

self.addEventListener("push", (event) => {
  event.waitUntil((async () => {
    let body = "وضعیت تغییر کرده است. برای دیدن جزئیات باز کنید.";
    try {
      const { devices, alerts } = await get("r=alerts");
      // No accessible device (access withdrawn): never claim anything about a device's state.
      if (!devices) throw new Error("no devices");
      const lines = alerts.slice(0, 8).map((a) => a.name + ": " + (TITLES[a.type] ?? a.type));
      if (alerts.length > lines.length) lines.push("و " + (alerts.length - lines.length) + " مورد دیگر");
      body = lines.length ? lines.join("\n") : "مشکل برطرف شد.";
    } catch { /* signed out or offline: keep the generic text */ }
    await self.registration.showNotification("فراست", { body, tag: "frost", renotify: true, icon: "favicon.svg", dir: "rtl", lang: "fa" });
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: "window" });
    if (open) { await open.focus(); return open.navigate("./index.html#events"); }
    return self.clients.openWindow("./index.html#events");
  })());
});
