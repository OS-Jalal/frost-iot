import type { Point } from "./data";
export type Fit = {
  T: number;
  A: number;
  c: number;
  r: number;
  t0: number;
  r2: number;
  period_min: number;
  rise_min: number;
  fall_min: number;
};
export type WindowStat = {
  start: number;
  end: number;
  avg: number;
  min: number;
  max: number;
  n: number;
  state: string;
};
export type Guard = {
  channel: string;
  min: number;
  max: number;
  received: number;
  serverTime: number;
  deviceTime?: number;
  checked?: number;
  issues: string[];
  probes: {
    key: string;
    name: string;
    t?: number;
    fault: boolean;
    fixed: boolean;
    errors: number;
  }[];
  fit: Fit | null;
  extremes: [number, number, string][];
  windows: WindowStat[];
  cycles: number;
  duty: number | null;
  hysteresis: number | null;
  delay?: number;
  archiveError?: boolean;
  partial?: string[];
  archiveTime?: number;
  latestError?: boolean;
};
export const labDevice = {
  id: "1112",
  name: "یخچال آزمایشگاه",
  place: "Hiva · 1112",
  low: 2,
  high: 8,
  url: "/api/fridge",
};
/** The device this page shows: the embedding shell passes it in the query string. */
export const deviceId = () => {
  if (typeof window === "undefined") return labDevice.id;
  const id = new URLSearchParams(location.search).get("device") ?? "";
  return /^\d{1,8}$/.test(id) ? id : labDevice.id;
};
export const deviceFor = (id: string) => ({ ...labDevice, id, place: "Hiva · " + id });
export function waveform(f: Fit, seconds: number) {
  const phase = (seconds - f.t0) / f.T,
    u = phase - Math.floor(phase),
    r = Math.min(0.98, Math.max(0.02, f.r));
  return f.c + f.A * (u < r ? (2 * u) / r - 1 : 1 - (2 * (u - r)) / (1 - r));
}
import type { Device, Feed } from "./data";
import { faultCodes } from "./gaps";
import type { Packet, Channel, Raw } from "./hiva";
export const freshness = 300000,
  continuity = 180000;
export type Probe = "A" | "B" | "C" | "D" | "E";
export type Setup = {
  probe: Probe;
  divisor: number;
  mode: "auto" | "none" | "meter" | "estimate" | "counter";
  humidity?: boolean;
  meter: Channel;
  scale: number;
  running: number;
  idle: number;
};
export const defaults: Setup = {
  probe: "C",
  divisor: 100,
  mode: "auto",
  meter: "F",
  scale: 1,
  running: 180,
  idle: 8,
};
const median = (list: number[]) =>
  list.sort((a, b) => a - b)[Math.floor(list.length / 2)];
// A fitted sawtooth is descriptive only. Segment breaks never count as cooling cycles.
export function analyze(rows: Point[], dev: Device, guard: Guard): Guard {
  const extremes: Guard["extremes"] = [],
    windows: WindowStat[] = [];
  let known = 0,
    running = 0,
    cycles = 0,
    lastPeak = 0,
    fall = 0;
  const periods: number[] = [],
    falls: number[] = [],
    heights: number[] = [];
  const buckets = new Map<number, number[]>();
  for (let i = 0; i < rows.length; i++) {
    const a = rows[i],
      b = rows[i + 1],
      prev = rows[i - 1];
    const start = Math.floor(a.ts / 1200000) * 1200;
    if (!buckets.has(start)) buckets.set(start, []);
    buckets.get(start)!.push(a.t);
    if (!b || b.ts - a.ts > continuity || a.on == null) {
      lastPeak = fall = 0;
      continue;
    }
    known += b.ts - a.ts;
    if (a.on) running += b.ts - a.ts;
    if (
      !prev ||
      prev.on == null ||
      a.ts - prev.ts > continuity ||
      prev.on === a.on
    )
      continue;
    const ts = a.ts / 1000;
    extremes.push([ts, a.t, a.on ? "peak" : "trough"]);
    if (a.on) {
      if (lastPeak && fall > 0 && ts - lastPeak > fall) {
        periods.push(ts - lastPeak);
        falls.push(fall);
        cycles++;
      }
      lastPeak = ts;
      fall = 0;
    } else if (lastPeak) {
      fall = ts - lastPeak;
      heights.push(extremes.at(-2)![1] - a.t);
    }
  }
  for (const [start, values] of buckets) {
    const avg = values.reduce((a, b) => a + b, 0) / values.length;
    windows.push({
      start,
      end: start + 1200,
      avg,
      n: values.length,
      min: Math.min(...values),
      max: Math.max(...values),
      state:
        avg > dev.high
          ? "high"
          : dev.low != null && avg < dev.low
            ? "low"
            : "ok",
    });
  }
  let fit: Fit | null = null;
  if (periods.length >= 2) {
    const T = median(periods),
      fallTime = median(falls),
      rise = T - fallTime;
    const c = rows.reduce((s, v) => s + v.t, 0) / rows.length;
    const ss = rows.reduce((s, v) => s + (v.t - c) ** 2, 0);
    if (rise > 0 && ss > 0) {
      const f: Fit = {
        T,
        t0: extremes.find((v) => v[2] === "trough")![0],
        c,
        A: 0,
        r: rise / T,
        period_min: T / 60,
        fall_min: fallTime / 60,
        rise_min: rise / 60,
        r2: 0,
      };
      const shape = rows.map((v) =>
        waveform({ ...f, c: 0, A: 1 }, v.ts / 1000),
      );
      const mean = shape.reduce((a, b) => a + b, 0) / shape.length;
      const variance = shape.reduce((a, b) => a + (b - mean) ** 2, 0);
      if (variance > 0) {
        f.A =
          rows.reduce((a, b, i) => a + (b.t - c) * (shape[i] - mean), 0) /
          variance;
        if (f.A < 0) {
          f.A = median(heights) / 2;
        }
        f.c = +(c - f.A * mean).toFixed(3);
        f.A = +f.A.toFixed(3);
        f.r2 =
          1 -
          rows.reduce((a, v) => a + (v.t - waveform(f, v.ts / 1000)) ** 2, 0) /
            ss;
        fit = f;
      }
    }
  }
  return {
    ...guard,
    fit,
    cycles,
    extremes,
    windows,
    duty: known ? running / known : null,
    hysteresis: heights.length ? median(heights) : null,
  };
}
function degree(r: Raw, k: Probe, cfg: Setup) {
  const raw = r.inputs[k];
  if (raw == null || faultCodes.includes(raw) || !Number.isFinite(raw)) return;
  const t = raw / (k === cfg.probe ? cfg.divisor : 100);
  if (t >= -55 && t < 85) return t;
}
export function normalize(
  live: Packet | undefined,
  archive: Packet | undefined,
  cfg: Setup,
  dev: Device,
  liveError = false,
  archiveError = false,
): Feed | undefined {
  if (!live && !archive && !liveError) return;
  const now = Math.max(live?.checked ?? 0, archive?.checked ?? 0) || Date.now();
  const current = live?.rows[0];
  const all = new Map((archive?.rows ?? []).map((r) => [r.ts, r]));
  if (current && current.ts <= now + 60000) all.set(current.ts, current);
  const rows = Array.from(all.values()).sort((a, b) => a.ts - b.ts);
  const last = rows.at(-1),
    deviceTime = last?.ts;
  const badClock = !!current && current.ts > now + 60000;
  const age = Math.max(
    now - (deviceTime ?? 0),
    current && current.ts === deviceTime ? (live?.delay ?? 0) * 1000 : 0,
  );
  const issues = badClock ? ["clock"] : age > freshness ? ["device"] : [];
  const samples: Point[] = [];
  const power: PowerRow[] = [];
  const faults: number[] = [];
  let previous: Raw | undefined;
  let lastDrop = 0;
  for (const raw of rows) {
    const ts = raw.ts,
      t = degree(raw, cfg.probe, cfg);
    const meter = raw.inputs[cfg.meter];
    const count =
      cfg.mode === "counter" && meter != null && meter >= 0
        ? meter / cfg.scale
        : undefined;
    if (cfg.mode === "counter") power.push({ ts, count });
    const kw =
      cfg.mode === "meter" && meter != null && meter >= 0
        ? meter / cfg.scale / 1000
        : undefined;
    if (cfg.mode === "meter") power.push({ ts, kw });
    const before = previous;
    previous = raw;
    if (t == null) {
      // A value that is there but unusable is a sensor error; a missing one is silence.
      if (Number.isFinite(raw.inputs[cfg.probe])) faults.push(ts);
      continue;
    }
    const prev = samples.at(-1),
      hum = raw.inputs.E;
    const p: Point = {
      ts,
      t,
      kw,
      rh:
        cfg.humidity && hum != null && hum >= 0 && hum <= 10000
          ? hum / 100
          : undefined,
    };
    if (prev && prev.ts === before?.ts && ts - prev.ts <= continuity) {
      const diff = t - prev.t;
      if (diff <= -0.12) lastDrop = ts;
      const carried = prev.on && ts - lastDrop > 600000 ? undefined : prev.on;
      const cooling = diff <= -0.12 ? true : diff >= 0.05 ? false : carried;
      prev.on = cooling;
      p.on = cooling;
    } else if (prev) prev.on = undefined;
    samples.push(p);
  }
  if (cfg.mode === "counter") {
    for (let j = 1; j < power.length; j++) {
      const a = power[j - 1],
        b = power[j],
        dt = b.ts - a.ts;
      if (
        a.count != null &&
        b.count != null &&
        b.count >= a.count &&
        dt > 0 &&
        dt <= continuity
      ) {
        a.kw = ((b.count - a.count) * 3600000) / dt;
        a.flat = true;
      }
    }
  }
  if (cfg.mode === "estimate"||cfg.mode==="auto")
    for (const p of samples) {
      if (p.on != null) p.kw = (p.on ? cfg.running : cfg.idle) / 1000;
      power.push({ ts: p.ts, kw: p.kw, flat: true });
    }
  const shown: Probe[] = cfg.probe === "C" || cfg.probe === "D" ? ["C", "D"] : [cfg.probe];
  const probes = shown.map((key) => {
    const t = last && degree(last, key, cfg);
    return {
      key,
      name:
        key === cfg.probe
          ? "دمای کابین · " + key
          : "ورودی " + key + " · فرض ÷۱۰۰",
      t,
      fault: t == null,
      fixed: false,
      errors: rows.filter(
        (r) => r.ts >= now - 86400000 && degree(r, key, cfg) == null,
      ).length,
    };
  });
  const guard: Guard = {
    channel: cfg.probe,
    min: dev.low ?? -55,
    max: dev.high,
    serverTime: now,
    received: now,
    checked: live?.checked,
    deviceTime,
    delay: live?.delay,
    issues,
    probes,
    fit: null,
    extremes: [],
    windows: [],
    cycles: 0,
    duty: null,
    hysteresis: null,
    archiveError,
    partial: archive?.missing,
    archiveTime: archive?.rows.at(-1)?.ts,
    latestError: liveError,
  };
  return {
    samples,
    faults,
    power,
    guard,
    estimated: true,
    error:
      liveError &&
      (!archive ||
        archiveError ||
        now - archive.checked > freshness ||
        age > freshness),
  };
}
export type PowerRow = {
  ts: number;
  kw?: number;
  flat?: boolean;
  count?: number;
};
export function consumption(rows: PowerRow[], from: number, to: number) {
  let kwh = 0,
    ms = 0,
    peak = 0;
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1],
      b = rows[i],
      dt = b.ts - a.ts;
    if (dt <= 0 || dt > continuity || a.kw == null || (!a.flat && b.kw == null))
      continue;
    const l = Math.max(a.ts, from),
      r = Math.min(b.ts, to);
    if (l >= r) continue;
    const slope = a.flat ? 0 : (b.kw! - a.kw) / dt;
    const left = a.kw + slope * (l - a.ts),
      right = a.kw + slope * (r - a.ts);
    kwh += ((left + right) * 0.5 * (r - l)) / 3600000;
    ms += r - l;
    peak = Math.max(peak, left, right);
  }
  return {
    kwh: ms ? kwh : null,
    ms,
    peak: ms ? peak : null,
    avg: ms ? (kwh * 3600000) / ms : null,
  };
}