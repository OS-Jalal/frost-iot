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
  quota?: number;
};
type Graph = {
  meta: {
    now: number;
    fridge: string;
    min: number;
    max: number;
    names: Record<string, string>;
  };
  readings: (number | null)[][];
  status: { last_at: number; incidents: string[]; quota?: number };
  analysis: {
    segments: [number, number, string, number, number][];
    fit: Fit | null;
    cycles: number;
    duty: number | null;
    extremes: [number, number, string][];
    hysteresis: number | null;
    compressor: string | null;
  };
  windows: WindowStat[];
};
type Track = {
  meta: { now: number };
  runs: {
    start: number;
    ms: number;
    job: string;
    via: string;
    status: string;
    sum?: { ts: number; temp: number };
    steps: { n: string; s: string; ms: number }[];
    events: string[];
  }[];
  stats: {
    expected: number;
    coverage: number;
    avg_ms: number;
    p95_ms: number;
    reports: number;
    max_ms: number;
  };
};
const valid = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);
const timestamp = (t?: number | null) =>
  valid(t) && t > 1e9 && t < 1e10 ? t * 1000 : undefined;
export function normalize(raw: unknown, tracker: unknown) {
  const d = raw as Graph,
    tr = tracker as Track | null;
  if (
    !Array.isArray(d?.readings) ||
    !timestamp(d.meta?.now) ||
    !d.status ||
    !d.analysis
  )
    throw Error("Invalid graph");
  const keys = ["a", "b", "c"],
    k = keys.indexOf(d.meta.fridge);
  if (k < 0) throw Error("Unknown channel");
  const rows = d.readings
    .filter(
      (r) => Array.isArray(r) && timestamp(r[0]) && r[0]! <= d.meta.now + 60,
    )
    .sort((a, b) => a[0]! - b[0]!);
  const latest = rows.at(-1),
    issues = d.status.incidents ?? [];
  const probes = keys.map((key, i) => {
    const fault = (row: (number | null)[]) =>
      !!((row[4] ?? 0) & (1 << i)) || !valid(row[i + 1]);
    return {
      key,
      name: d.meta.names[key] || key,
      t: latest && !fault(latest) ? latest[i + 1]! : undefined,
      fault: (!!latest && fault(latest)) || issues.includes("sensor_" + key),
      fixed: issues.includes("stuck_" + key),
      errors: rows.filter(fault).length,
    };
  });
  const check = tr?.runs
    ?.filter(
      (a) => a.job === "check" && valid(a.sum?.temp) && timestamp(a.sum?.ts),
    )
    .sort((a, b) => a.start - b.start)
    .at(-1);
  const deviceTime = timestamp(check?.sum?.ts);
  const segs = d.analysis.segments ?? [];
  const samples: Point[] = [];
  for (const row of rows) {
    const ts = timestamp(row[0])!,
      t = row[k + 1];
    if (!valid(t) || (row[4] ?? 0) & (1 << k)) continue;
    const seg = segs.find((s) => s[0] <= row[0]! && row[0]! < s[1]);
    const on =
      seg?.[2] === "fall" ? true : seg?.[2] === "rise" ? false : undefined;
    samples.push({ ts, t, on });
  }
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i],
      next = samples[i + 1],
      prev = samples[i - 1];
    if (next && next.ts - a.ts > 900000) a.on = undefined;
    if (!next && prev && a.ts - prev.ts <= 900000) {
      const comp = d.analysis.compressor;
      a.on = comp === "on" ? true : comp === "off" ? false : undefined;
    }
  }
  // The tracker can read the module before the chart is written. Never re-date an unchanged sensor clock.
  const newest = samples.at(-1);
  // Keep the last measurement explicitly stale if it has dropped out of the 24-hour chart.
  if (
    !newest &&
    deviceTime &&
    check?.sum &&
    d.meta.now * 1000 - deviceTime > 900000 &&
    issues.includes("device") &&
    d.meta.now * 1000 - deviceTime > 86400000
  ) {
    samples.push({ ts: deviceTime, t: check.sum.temp });
  }
  if (
    deviceTime &&
    check?.sum &&
    d.meta.now * 1000 - deviceTime <= 900000 &&
    deviceTime > (newest?.ts ?? 0) &&
    deviceTime <= d.meta.now * 1000 + 60000 &&
    check.status === "ok" &&
    !issues.includes("device") &&
    !probes[k].fault &&
    !probes[k].fixed
  ) {
    const t = check.sum.temp;
    if (!newest || newest.t !== t || deviceTime - newest.ts > 60000)
      samples.push({ ts: deviceTime, t });
    probes[k].t = t;
  }
  const fit = d.analysis.fit;
  const guard: Guard = {
    channel: d.meta.fridge,
    min: d.meta.min,
    max: d.meta.max,
    received: Date.now(),
    serverTime: d.meta.now * 1000,
    deviceTime,
    checked: timestamp(d.status.last_at),
    issues,
    probes,
    fit:
      fit &&
      [fit.T, fit.A, fit.c, fit.t0, fit.r, fit.r2].every(valid) &&
      fit.T > 0
        ? {
            T: fit.T,
            A: fit.A,
            c: fit.c,
            t0: fit.t0,
            r: fit.r,
            r2: fit.r2,
            period_min: fit.period_min,
            rise_min: fit.rise_min,
            fall_min: fit.fall_min,
          }
        : null,
    extremes: d.analysis.extremes ?? [],
    windows: d.windows ?? [],
    cycles: d.analysis.cycles,
    duty: d.analysis.duty,
    hysteresis: d.analysis.hysteresis,
    quota: valid(d.status.quota) ? d.status.quota : undefined,
  };
  return { samples, estimated: true, guard };
}
export function normalizeRuns(raw: unknown) {
  const t = raw as Track;
  if (!Array.isArray(t?.runs) || !t.stats) throw Error("Invalid tracker");
  const { expected, coverage, avg_ms, p95_ms, reports, max_ms } = t.stats;
  return {
    expected,
    coverage,
    avg_ms,
    p95_ms,
    reports,
    max_ms,
    now: t.meta.now * 1000,
    runs: t.runs.map((r) => ({
      ts: r.start * 1000,
      ms: r.ms,
      job: r.job,
      via: r.via,
      status: r.status,
      temp: r.sum?.temp,
      deviceTime: timestamp(r.sum?.ts),
      events: (r.events ?? []).filter((v) => /^[a-z_:]+$/.test(v)),
      steps: (r.steps ?? []).map(({ n, ms, s }) => ({ n, ms, s })),
    })),
  };
}
export type Runs = ReturnType<typeof normalizeRuns>;
export const labDevice = {
  id: "LAB",
  name: "یخچال آزمایشگاه",
  place: "FridgeGuard",
  low: 2,
  high: 8,
  url: "/api/fridge",
};
export function waveform(f: Fit, seconds: number) {
  const phase = (seconds - f.t0) / f.T,
    u = phase - Math.floor(phase),
    r = Math.min(0.98, Math.max(0.02, f.r));
  return f.c + f.A * (u < r ? (2 * u) / r - 1 : 1 - (2 * (u - r)) / (1 - r));
}
