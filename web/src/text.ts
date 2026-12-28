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
  excelAll: ["اکسل همهٔ دستگاه‌ها", "Excel, all devices"], excelFrom: ["دانلود از", "Download from"], excelTo: ["تا", "to"], csv: ["دانلود CSV", "Download CSV"], print: ["چاپ یا PDF", "Print or PDF"], date: ["تاریخ", "Date"], readings: ["خوانش", "Readings"],
  account: ["حساب من", "My account"], changePassword: ["تغییر رمز", "Change password"],
  currentPassword: ["رمز فعلی", "Current password"], newPassword: ["رمز جدید (حداقل ۱۰ نویسه)", "New password (10 characters or more)"],
  repeatPassword: ["تکرار رمز جدید", "Repeat the new password"],
  passwordChanged: ["رمز عوض شد. دستگاه‌های دیگر باید دوباره وارد شوند.", "Password changed. Other devices have to sign in again."],
  bad_current: ["رمز فعلی درست نیست.", "The current password is wrong."], short_password: ["رمز جدید باید ۱۰ تا ۲۰۰ نویسه باشد.", "The new password must be 10 to 200 characters."],
  mismatch: ["تکرار رمز با رمز جدید یکی نیست.", "The two new passwords differ."], hiva_password: ["رمز این حساب در هیوا عوض می‌شود.", "This password is changed at Hiva."],
  username: ["نام کاربری", "Username"], password: ["رمز عبور", "Password"], signIn: ["ورود", "Sign in"], signOut: ["خروج", "Sign out"],
  firstRun: ["راه‌اندازی اولین مدیر", "Create the first admin"], setupKey: ["کلید راه‌اندازی", "Setup key"], create: ["ساختن حساب", "Create account"],
  hiva_locked: ["هیوا این کاربر را به‌خاطر ۵ تلاش ناموفق برای ۱۵ دقیقه مسدود کرده است.", "Hiva has blocked this user for 15 minutes after 5 failed attempts."],
  historyImport: ["تاریخچه از هیوا", "History from Hiva"], historyHint: ["دماهای ثبت‌شده در هیوا را برای همین دستگاه می‌آورد تا در گزارش و اکسل دیده شوند. هر سال حدود ۱۰ مگابایت از فضای هاست می‌گیرد.", "Brings the readings Hiva holds for this device into reports and Excel. A year takes about 10 MB of host space."],
  historyRange: ["بازه", "Period"], month1: ["۱ ماه گذشته", "Last month"], month3: ["۳ ماه گذشته", "Last 3 months"], month6: ["۶ ماه گذشته", "Last 6 months"], year1: ["۱ سال گذشته", "Last year"],
  historyStart: ["دریافت تاریخچه", "Import history"], importing: ["در حال دریافت…", "Importing…"], imported: ["خوانش دریافت‌شده", "Readings received"],
  skippedDays: ["روزهای خیلی پرتراکمی که هیوا نفرستاد", "Very dense days Hiva would not send"],
  hiva_unreachable: ["سرور هیوا در دسترس نیست. کمی بعد دوباره امتحان کنید.", "The Hiva server cannot be reached. Try again shortly."],
  bad_login: ["نام کاربری یا رمز درست نیست.", "Wrong username or password."], too_many_attempts: ["تلاش زیاد بود. ۱۵ دقیقه بعد دوباره امتحان کنید.", "Too many attempts. Try again in 15 minutes."],
  network: ["اتصال برقرار نشد. اینترنت را بررسی کنید.", "Could not connect. Check your network."], server: ["سرور پاسخ درست نداد.", "The server did not respond correctly."],
  bad_key: ["کلید راه‌اندازی درست نیست.", "The setup key is wrong."], already_set_up: ["مدیر قبلاً ساخته شده است. وارد شوید.", "An admin already exists. Sign in."],
  "password.invalid": ["رمز باید حداقل ۱۰ نویسه باشد.", "Password needs at least 10 characters."], invalid: ["مقدار واردشده پذیرفته نشد.", "That value was not accepted."], last_admin: ["آخرین مدیر حذف نمی‌شود.", "The last admin cannot be deleted."],
  general: ["دستگاه و هشدار", "Device and alerts"], name: ["نام", "Name"], place: ["محل", "Location"], lowLimit: ["حد پایین (°C)", "Low limit (°C)"], highLimit: ["حد بالا (°C)", "High limit (°C)"],
  critical_margin: ["فاصله‌ی بحرانی از حد (درجه)", "Critical margin (degrees)"], alert_delay: ["تأخیر هشدار دما (ثانیه)", "Temperature alert delay (s)"], reminder: ["فاصله‌ی یادآوری (ثانیه)", "Reminder interval (s)"],
  sensor: ["حسگر و برق", "Sensor and power"], channel: ["کانال دما", "Temperature channel"], divisor: ["ضریب تقسیم دما", "Temperature divisor"],
  useHumidity: ["نمایش رطوبت (کانال E)", "Show humidity (channel E)"], running_w: ["توان هنگام کار (وات)", "Running power (W)"], idle_w: ["توان استراحت (وات)", "Idle power (W)"],
  bale: ["هشدار و گزارش این دستگاه در ربات بله", "Send this device to the Bale bot"], periodic_report: ["گزارش ۲۰ دقیقه‌ای در ربات", "20-minute report in the bot"], users: ["کاربران", "Users"], role: ["نقش", "Role"], admin: ["مدیر", "Admin"], viewer: ["بیننده", "Viewer"], addUser: ["افزودن کاربر", "Add user"], remove: ["حذف", "Remove"],
  system: ["وضعیت سامانه", "System status"], cron: ["بررسی‌های موفق ۲۴ ساعت", "Successful checks, 24 h"], stored: ["نمونه‌ی ذخیره‌شده", "Stored readings"], subscribers: ["مشترکان ربات", "Bot subscribers"], lastError: ["آخرین خطا", "Last error"],
  doors: ["باز شدن در", "Door openings"], doorCount: ["دفعات باز شدن", "Openings"], doorMinutes: ["مجموع مدت", "Total time"], defrostCount: ["دیفراست", "Defrosts"],
  doorOpened: ["باز شدن", "Opened"], doorClosedAt: ["بسته شدن", "Closed"], doorLength: ["مدت", "Length"], doorKind: ["تشخیص", "Reading"],
  "door.door": ["در باز شده", "Door opened"], "door.defrost": ["دیفراست", "Defrost"], noDoors: ["در این بازه جهشی که نشانهٔ باز شدن در باشد دیده نشد.", "No rise that looks like an opening in this period."],
  doorHint: ["تخمین از روی دماست، نه سنسور در. زمان‌ها تقریبی‌اند و باز شدن‌های کوتاه دیده نمی‌شوند. جهشی که هر روز سر همان ساعت تکرار شود دیفراست حساب می‌شود.", "Estimated from temperature, not a door sensor. Times are approximate and short openings are not seen. A rise repeating at the same hour daily counts as defrost."],
  sawtooth: ["تحلیل دندان‌اره‌ای", "Sawtooth analysis"], model: ["مدل", "Model"], noCycles: ["برای برازش مدل هنوز چرخه‌ی کافی دیده نشده است.", "Not enough cycles to fit a model yet."],
  period: ["دوره‌ی هر چرخه", "Cycle period"], fallTime: ["زمان سرد شدن", "Cooling time"], riseTime: ["زمان گرم شدن", "Warming time"], fitQuality: ["انطباق مدل", "Fit quality"], percent: ["٪", "%"],
  modelPoor: ["مدل دندان‌اره‌ای الان با داده نمی‌خواند، برای همین خط آن نشان داده نمی‌شود.", "The sawtooth model does not match the data right now, so its line is hidden."],
  hourly: ["جدول ساعتی", "Hour by hour"], flat: ["نمای دوبعدی", "2D view"], excel: ["دانلود Excel", "Download Excel"],
  behaviour: ["تشخیص رفتار غیرعادی", "Unusual behaviour"], duty_limit: ["حد کارکرد کمپرسور در ۶ ساعت (٪)", "Compressor running limit over 6 h (%)"], no_cycle_minutes: ["هشدار نبود سرمایش بعد از (دقیقه)", "Alert when no cooling for (minutes)"], jump_rise: ["تشخیص باز شدن در از (درجه در ۶ دقیقه)", "Door detected from (degrees in 6 min)"],
  "type.overwork": ["کمپرسور پرکار", "Compressor overworking"], "type.nocycle": ["سرمایش دیده نمی‌شود", "No cooling seen"], "type.jump": ["جهش سریع دما (دیفراست یا در)", "Fast rise (defrost or door)"],
  notifications: ["اعلان روی این گوشی یا کامپیوتر", "Notifications on this device"], pushOn: ["روشن کردن اعلان", "Turn notifications on"], pushOff: ["خاموش کردن اعلان", "Turn notifications off"],
  pushUnsupported: ["این مرورگر اعلان را پشتیبانی نمی‌کند. در آیفون اول سایت را به صفحه‌ی اصلی اضافه کنید.", "This browser does not support notifications. On iPhone, add the site to the Home Screen first."],
  pushNote: ["به HTTPS و دسترسی سرور به سرویس اعلان مرورگر (گوگل، اپل یا موزیلا) نیاز دارد. ربات بله مسیر اصلی هشدار بماند.", "Needs HTTPS and the server must reach the browser's push service (Google, Apple or Mozilla). Keep the Bale bot as the main alert path."],
  denied: ["اجازه‌ی اعلان داده نشد. از تنظیمات مرورگر فعالش کنید.", "Permission was not granted. Enable it in the browser settings."], pushFailed: ["اعلان فعال نشد. دوباره امتحان کنید.", "Could not enable notifications. Try again."],
  devices: ["دستگاه‌ها", "Devices"], deviceId: ["شماره‌ی دستگاه در Hiva", "Device number in Hiva"], addDevice: ["افزودن دستگاه", "Add device"],
  device: ["شماره‌ی دستگاه نامعتبر یا تکراری است.", "Invalid or duplicate device number."], unreachable: ["از این شماره داده‌ای دریافت نشد.", "No data received for that number."],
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
