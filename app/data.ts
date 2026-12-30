import { freshness, continuity, type Guard, type PowerRow } from "./fridge";
export const hour = 3600000,
  gap = continuity;
export type Point = {
  ts: number;
  t: number;
  rh?: number;
  on?: boolean;
  kw?: number;
  door?: boolean;
};
export type Device = {
  id: string;
  name: string;
  place: string;
  low: number | null;
  high: number;
  url?: string;
};
export type Feed = {
  samples: Point[];
  /** Times at which the cabin probe sent an error value. */
  faults?: number[];
  error?: boolean;
  estimated?: boolean;
  guard?: Guard;
  power?: PowerRow[];
};
export function fa(n: number | string) {
  return String(n)
    .replace(/[0-9]/g, (x) => "۰۱۲۳۴۵۶۷۸۹"[+x])
    .replace(".", "٫");
}
export const num = (n: number | undefined | null, d = 1) =>
  n == null ? "—" : fa(n.toFixed(d));
export const fmt = (ts: number, op: Intl.DateTimeFormatOptions) =>
  new Date(ts).toLocaleString("fa-IR", { timeZone: "Asia/Tehran", ...op });
export const clock = (ts: number) =>
  fmt(ts, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const stamp = (ts: number) =>
  fmt(ts, { month: "long", day: "numeric" }) + "، " + clock(ts);
export const date = (ts: number) =>
  fmt(ts, { weekday: "long" }) +
  "، " +
  fmt(ts, { day: "numeric" }) +
  " " +
  fmt(ts, { month: "long" }) +
  " " +
  fmt(ts, { year: "numeric" });
export function status(dev: Device, feed: Feed | undefined, now: number) {
  const last = feed?.samples.at(-1);
  const g = feed?.guard,
    probe = g?.probes.find((p) => p.key === g.channel);
  const clockTime = g?.deviceTime;
  const issue = g?.issues.includes("clock")
    ? "خطای ساعت دستگاه"
    : g?.issues.includes("device")
      ? "داده تازه نرسیده"
      : probe?.fault
        ? "خطای حسگر"
        : probe?.fixed
          ? "حسگر ثابت مانده"
          : clockTime &&
              (clockTime > now + 60000 || now - clockTime > freshness)
            ? "زمان سنسور قدیمی است"
            : "";
  const current =
    last &&
    !issue &&
    !feed?.error &&
    now - last.ts <= freshness &&
    last.ts <= now + 60000
      ? last
      : undefined;
  const hot = current && current.t > dev.high,
    cold = current && dev.low != null && current.t < dev.low;
  const code: "offline" | "warning" | "ok" | "loading" = !feed
    ? "loading"
    : !current
      ? "offline"
      : hot || cold
        ? "warning"
        : "ok";
  const reason = !feed
    ? "در حال دریافت"
    : feed.error
      ? "خطای اتصال"
      : issue
        ? issue
        : !last
          ? "بدون داده"
          : !current
            ? "داده قدیمی"
            : hot
              ? "دمای بالا"
              : cold
                ? "دمای پایین"
                : "عادی";
  return { last, current, code, reason };
}
export function stats(points: Point[], end: number) {
  let running = 0,
    known = 0,
    starts = 0;
  let min = Infinity,
    max = -Infinity,
    sum = 0;
  points.forEach((p, i) => {
    const next = points[i + 1],
      elapsed = (next?.ts ?? p.ts) - p.ts;
    const duration = Math.max(0, elapsed > gap ? 0 : elapsed);
    if (p.on != null) {
      known += duration;
      if (p.on) running += duration;
      if (elapsed <= gap && !p.on && next?.on) starts++;
    }

    min = Math.min(min, p.t);
    max = Math.max(max, p.t);
    sum += p.t;
  });
  return {
    min: points.length ? min : null,
    max: points.length ? max : null,
    avg: points.length ? sum / points.length : null,

    known,
    running,
    starts,
    duty: known ? (running * 100) / known : null,
  };
}
import { consumption, type Setup } from "./fridge";
export function download(
  points: Point[],
  dev: Device,
  power: PowerRow[],
  cfg: Setup,
  end: number,
  range: number,
) {
  const rows = points.map((p) =>
    [
      new Date(p.ts).toISOString(),
      stamp(p.ts).replaceAll(",", " "),
      p.t,
      p.rh,
      p.on == null ? "" : Number(p.on),
      p.kw ?? power.find((v) => v.ts === p.ts)?.kw,
      cfg.mode,
      consumption(power, end - hour * range, p.ts).kwh?.toFixed(6),
      p.door == null ? "" : Number(p.door),
      "estimated",
    ].join(","),
  );
  const url = URL.createObjectURL(
    new Blob(
      [
        "\uFEFFtimestamp_utc,tehran,temp_C,rh_percent,compressor_on,power_kW,power_mode,cumulative_kWh,door_open,compressor_source\r\n" +
          rows.join("\r\n"),
      ],
      { type: "text/csv;charset=utf-8" },
    ),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "frost-" + dev.id + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
