import { createContext, useContext } from "react";

const dict = {
  home: ["خانه", "Home"], charts: ["نمودارها", "Charts"], events: ["رخدادها", "Alerts"], reports: ["گزارش‌ها", "Reports"], settings: ["تنظیمات", "Settings"],
  ok: ["دما در محدوده است", "Temperature is in range"], high: ["دما بالاتر از حد است", "Temperature is too high"], low: ["دما پایین‌تر از حد است", "Temperature is too low"],
  fault: ["حسگر خطا می‌دهد", "The sensor is failing"], offline: ["داده‌ی تازه نمی‌رسد", "No recent data"],
  lastSeen: ["آخرین ثبت", "Last reading"], measured: ["ثبت", "Measured"], allowed: ["محدوده‌ی مجاز", "Allowed range"], dayRange: ["نوسان ۲۴ ساعت", "Last 24 h spread"],
  avg: ["میانگین", "Average"], min: ["کمینه", "Lowest"], max: ["بیشینه", "Highest"],
  compressor: ["کمپرسور", "Compressor"], cooling: ["در حال سرمایش", "Cooling"], resting: ["در استراحت", "Resting"], unknown: ["نامعلوم", "Unknown"],
  duty: ["سهم زمان کار", "Running share"], energy: ["برق مصرفی", "Energy"], outside: ["خارج از محدوده", "Out of range"], starts: ["دفعات روشن شدن", "Starts"],
  estimated: ["تخمین از روند دما", "Estimated from the temperature trend"], humidity: ["رطوبت", "Humidity"], temperature: ["دما", "Temperature"], limit: ["حد مجاز", "Limit"], spread: ["کمینه تا بیشینه", "Lowest to highest"],
  h6: ["۶ ساعت", "6 h"], h24: ["۲۴ ساعت", "24 h"], d7: ["۷ روز", "7 days"], d30: ["۳۰ روز", "30 days"], day: ["امروز", "Today"], week: ["هفته", "Week"], month: ["ماه", "Month"],
  openDoor: ["باز کردن در", "Open door"], closeDoor: ["بستن در", "Close door"], parts: ["قطعات", "Parts"], thermal: ["نمای حرارتی", "Thermal view"], reset: ["نمای اول", "Reset view"],
  modelNote: ["مدل نمایشی است؛ در و قطعات اندازه‌گیری نمی‌شوند.", "Illustrative model; door and parts are not measured."],
  noAlerts: ["هشدار فعالی نیست.", "No active alerts."], noEvents: ["هنوز رخدادی ثبت نشده است.", "Nothing has been recorded yet."], noData: ["در این بازه داده‌ای ثبت نشده است.", "No readings in this period."],
  active: ["ادامه دارد", "Active"], ended: ["رفع شد", "Resolved"], critical: ["بحرانی", "Critical"], worst: ["بدترین مقدار", "Worst"], minutes: ["دقیقه", "min"],
  ack: ["دیدم و پیگیری می‌کنم", "Acknowledge"], ackBy: ["پیگیری", "Handled by"], note: ["چه کاری انجام شد؟", "What was done?"], save: ["ذخیره", "Save"], saved: ["ذخیره شد", "Saved"],
  "type.high": ["دمای بالا", "High temperature"], "type.low": ["دمای پایین", "Low temperature"], "type.offline": ["توقف ارسال دستگاه", "Device stopped sending"],
  "type.api": ["قطع سرور داده", "Data server unreachable"], "type.sensor": ["خطای حسگر", "Sensor fault"], "type.stuck": ["حسگر ثابت مانده", "Sensor value stuck"],
  csv: ["دانلود CSV", "Download CSV"], print: ["چاپ یا PDF", "Print or PDF"], date: ["تاریخ", "Date"], readings: ["خوانش", "Readings"],
  username: ["نام کاربری", "Username"], password: ["رمز عبور", "Password"], signIn: ["ورود", "Sign in"], signOut: ["خروج", "Sign out"],
  firstRun: ["راه‌اندازی اولین مدیر", "Create the first admin"], setupKey: ["کلید راه‌اندازی", "Setup key"], create: ["ساختن حساب", "Create account"],
  bad_login: ["نام کاربری یا رمز درست نیست.", "Wrong username or password."], too_many_attempts: ["تلاش زیاد بود. ۱۵ دقیقه بعد دوباره امتحان کنید.", "Too many attempts. Try again in 15 minutes."],
  network: ["اتصال برقرار نشد. اینترنت را بررسی کنید.", "Could not connect. Check your network."], server: ["سرور پاسخ درست نداد.", "The server did not respond correctly."],
  bad_key: ["کلید راه‌اندازی درست نیست.", "The setup key is wrong."], already_set_up: ["مدیر قبلاً ساخته شده است. وارد شوید.", "An admin already exists. Sign in."],
  "password.invalid": ["رمز باید حداقل ۱۰ نویسه باشد.", "Password needs at least 10 characters."], invalid: ["مقدار واردشده پذیرفته نشد.", "That value was not accepted."], last_admin: ["آخرین مدیر حذف نمی‌شود.", "The last admin cannot be deleted."],
  general: ["دستگاه و هشدار", "Device and alerts"], name: ["نام", "Name"], place: ["محل", "Location"], lowLimit: ["حد پایین (°C)", "Low limit (°C)"], highLimit: ["حد بالا (°C)", "High limit (°C)"],
  critical_margin: ["فاصله‌ی بحرانی از حد (درجه)", "Critical margin (degrees)"], alert_delay: ["تأخیر هشدار دما (ثانیه)", "Temperature alert delay (s)"], reminder: ["فاصله‌ی یادآوری (ثانیه)", "Reminder interval (s)"],
  sensor: ["حسگر و برق", "Sensor and power"], channel: ["کانال دما", "Temperature channel"], divisor: ["ضریب تقسیم دما", "Temperature divisor"],
  useHumidity: ["نمایش رطوبت (کانال E)", "Show humidity (channel E)"], running_w: ["توان هنگام کار (وات)", "Running power (W)"], idle_w: ["توان استراحت (وات)", "Idle power (W)"],
  periodic_report: ["گزارش ۲۰ دقیقه‌ای در ربات", "20-minute report in the bot"], users: ["کاربران", "Users"], role: ["نقش", "Role"], admin: ["مدیر", "Admin"], viewer: ["بیننده", "Viewer"], addUser: ["افزودن کاربر", "Add user"], remove: ["حذف", "Remove"],
  system: ["وضعیت سامانه", "System status"], cron: ["بررسی‌های موفق ۲۴ ساعت", "Successful checks, 24 h"], stored: ["نمونه‌ی ذخیره‌شده", "Stored readings"], subscribers: ["مشترکان ربات", "Bot subscribers"], lastError: ["آخرین خطا", "Last error"],
  theme: ["تغییر پوسته", "Switch theme"], language: ["English", "فارسی"], loading: ["در حال دریافت…", "Loading…"], viewerOnly: ["فقط مدیر می‌تواند تنظیمات را تغییر دهد.", "Only an admin can change settings."],
} satisfies Record<string, [string, string]>;

export type Key = keyof typeof dict;
export type Lang = "fa" | "en";

export function makeText(lang: Lang) {
  const locale = lang === "fa" ? "fa-IR" : "en-GB";
  const t = (key: string) => dict[key as Key]?.[lang === "fa" ? 0 : 1] ?? key;
  const num = (v: number | null | undefined, digits = 1) =>
    v == null ? "—" : v.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });
  const time = (ts: number, options: Intl.DateTimeFormatOptions) =>
    new Date(ts * 1000).toLocaleString(locale, { timeZone: "Asia/Tehran", ...options });
  return {
    lang, t, num, time,
    sep: lang === "fa" ? "، " : ", ",
    clock: (ts: number) => time(ts, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
    stamp: (ts: number) => time(ts, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
    dayName: (ts: number) => time(ts, { weekday: "short", month: "short", day: "numeric" }),
    error: (code: string) => dict[code as Key]?.[lang === "fa" ? 0 : 1]
      ?? (code === "password" ? t("password.invalid") : code.startsWith("invalid") || ["range", "power", "username", "exists", "role"].includes(code) ? t("invalid") : t("server")),
  };
}
export const TextContext = createContext(makeText("fa"));
export const useText = () => useContext(TextContext);
