import { labDevice, type Guard } from "./fridge";
export const hour = 3600000,
  gap = hour / 4;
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
  error?: boolean;
  estimated?: boolean;
  guard?: Guard;
};
export const devices: Device[] = [
  {
    id: "FR-001",
    name: "یخچال صنعتی ۰۱",
    place: "سردخانه مرکزی",
    low: 2,
    high: 8,
  },
  {
    id: "FR-002",
    name: "یخچال صنعتی ۰۲",
    place: "انبار مواد اولیه",
    low: 2,
    high: 8,
  },
  {
    id: "FZ-003",
    name: "فریزر صنعتی ۰۳",
    place: "سالن تولید",
    low: -24,
    high: -16,
  },
  {
    id: "FR-004",
    name: "یخچال صنعتی ۰۴",
    place: "انبار بسته‌بندی",
    low: 2,
    high: 8,
  },
  { id: "FR-005", name: "یخچال صنعتی ۰۵", place: "آزمایشگاه", low: 2, high: 8 },
  {
    id: "C",
    name: "یخچال ورودی C",
    place: "alirahimpour.ir",
    low: null,
    high: 10,
    url: "/api/telemetry",
  },
];
devices.push(labDevice);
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
export function demo(index: number, now: number): Feed {
  const base = [4.2, 5.1, -18.7, 9.3, 3.8][index];
  const ts = Math.floor(now / 60000) * 60000 - (index === 4 ? hour * 2 : 0);
  const wave = (i: number) =>
    Math.sin(i * 0.154 + index) * 1.12 +
    Math.sin(i * 0.38) * 0.36 +
    Math.sin(i * 0.081) * 0.39 +
    Math.cos(i * 0.77) * 0.17 +
    Math.sin(i * 1.35) * 0.13;
  const samples = Array.from({ length: 289 }, (_, i) => {
    const j = i - 288,
      on = Math.cos(j * 0.154 + index + 2.24) < 0;
    return {
      ts: ts + j * 300000,
      t: +(base + wave(j + 14) - wave(14)).toFixed(2),
      on,
      rh: Math.round(
        68 +
          index +
          4 * Math.sin(j / 6) -
          2 * Math.sin(j / 3.5) +
          Math.sin(j * 0.73),
      ),
      kw: +(
        (on ? 1.32 : 0.17) +
        0.07 * Math.sin(j * 0.41) +
        0.04 * Math.sin(j)
      ).toFixed(3),
      door: i === 80 || i === 171,
    };
  });
  return { samples };
}
export async function loadFeed(url: string): Promise<Feed> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(14500),
    cache: "no-store",
    credentials: url.startsWith("/") ? "same-origin" : "omit",
  });
  if (!response.ok) throw Error();
  const json = (await response.json()) as Feed;
  if (!Array.isArray(json.samples) || json.samples.length > 50000)
    throw Error();
  const unique = new Map<number, Point>();
  for (const p of json.samples) {
    if (
      !p ||
      !Number.isSafeInteger(p.ts) ||
      p.ts < 1e12 ||
      p.ts > Date.now() + 60000 ||
      !Number.isFinite(p.t)
    )
      continue;
    unique.set(p.ts, {
      ts: p.ts,
      t: p.t,
      on: typeof p.on === "boolean" ? p.on : undefined,
      door: typeof p.door === "boolean" ? p.door : undefined,
      rh:
        p.rh != null && p.rh >= 0 && p.rh <= 100 && Number.isFinite(p.rh)
          ? p.rh
          : undefined,
      kw: p.kw != null && p.kw >= 0 && Number.isFinite(p.kw) ? p.kw : undefined,
    });
  }
  if (json.samples.length && !unique.size) throw Error();
  return {
    samples: [...unique.values()].sort((a, b) => a.ts - b.ts),
    estimated: json.estimated === true,
    guard: url.startsWith("/api/fridge") ? json.guard : undefined,
  };
}
export function status(dev: Device, feed: Feed | undefined, now: number) {
  const last = feed?.samples.at(-1);
  const g = feed?.guard,
    probe = g?.probes.find((p) => p.key === g.channel);
  const clockTime = g?.deviceTime;
  const issue = g?.issues.includes("device")
    ? "ارتباط دستگاه قطع است"
    : probe?.fault
      ? "خطای حسگر"
      : probe?.fixed
        ? "حسگر ثابت مانده"
        : clockTime && (clockTime > now + 60000 || now - clockTime > gap)
          ? "زمان سنسور قدیمی است"
          : "";
  const current =
    last &&
    !issue &&
    !feed?.error &&
    now - last.ts <= gap &&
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
    energy = 0,
    energyTime = 0,
    starts = 0;
  let min = Infinity,
    max = -Infinity,
    sum = 0;
  points.forEach((p, i) => {
    const next = points[i + 1],
      elapsed = (next?.ts ?? end) - p.ts;
    const duration = Math.max(0, elapsed > gap ? 0 : elapsed);
    if (p.on != null) {
      known += duration;
      if (p.on) running += duration;
      if (elapsed <= gap && !p.on && next?.on) starts++;
    }
    if (p.kw != null) {
      energy += (p.kw * duration) / hour;
      energyTime += duration;
    }
    min = Math.min(min, p.t);
    max = Math.max(max, p.t);
    sum += p.t;
  });
  return {
    min: points.length ? min : null,
    max: points.length ? max : null,
    avg: points.length ? sum / points.length : null,
    energy: energyTime ? energy : null,
    known,
    running,
    starts,
    duty: known ? (running * 100) / known : null,
  };
}
export function download(points: Point[], dev: Device) {
  const rows = points.map((p) =>
    [
      new Date(p.ts).toISOString(),
      stamp(p.ts),
      p.t,
      p.rh,
      p.on == null ? "" : Number(p.on),
      p.kw,
      p.door == null ? "" : Number(p.door),
      dev.id === "LAB" ? "estimated" : !dev.url ? "demo" : "source",
    ].join(","),
  );
  const url = URL.createObjectURL(
    new Blob(
      [
        "\uFEFFtimestamp_utc,tehran,temp_C,rh_percent,compressor_on,power_kW,door_open,compressor_source\r\n" +
          rows.join("\r\n"),
      ],
      { type: "text/csv;charset=utf-8" },
    ),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = (dev.url ? "" : "demo-") + dev.id + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
