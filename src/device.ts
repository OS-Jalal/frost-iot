// The module's naive wall clock is Iran local time. No implicit browser timezone.
export const channels = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;
export type Channel = (typeof channels)[number];
export type Raw = { ts: number; inputs: Partial<Record<Channel, number>> };
export type Packet = {
  rows: Raw[];
  checked: number;
  delay?: number;
  missing?: string[];
};
export const validChannel = (v: string): v is Channel =>
  channels.some((k) => k === v);
export function tehran(raw: unknown) {
  if (
    typeof raw !== "string" ||
    !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw)
  )
    return NaN;
  const n = Date.parse(raw.replace(" ", "T") + "+03:30");
  if (
    !Number.isFinite(n) ||
    new Date(n + 12600000).toISOString().slice(0, 19).replace("T", " ") !== raw
  )
    return NaN;
  return n;
}
function numeric(raw: unknown) {
  if (
    typeof raw !== "number" &&
    (typeof raw !== "string" || !/^[-+]?\d+(?:\.\d+)?$/.test(raw.trim()))
  )
    return;
  const v = Number(raw);
  if (Number.isFinite(v)) return v;
}
export function latest(
  d: Record<string, unknown>,
  now: number,
  id: string,
): Packet {
  if (String(d?.clientID) !== id) throw Error("Device mismatch");
  const ts = tehran(d.time_date);
  if (!Number.isFinite(ts)) throw Error("Invalid device timestamp");
  const inputs: Raw["inputs"] = {};
  for (const k of channels) inputs[k] = numeric(d["input" + k]);
  return { rows: [{ ts, inputs }], checked: now, delay: numeric(d.delay) };
}
export function unpack(
  time: string[],
  columns: Partial<Record<Channel, string[]>>,
  now: number,
): Packet {
  const rows = new Map<number, Raw>();
  const missing = new Set<string>();
  time.forEach((s, i) => {
    const m = /^H:(\d{4}-\d{2}-\d{2}) (.*)$/.exec(s);
    if (!m) return;
    const stamps = m[2].split(",").map((t) => tehran(m[1] + " " + t));
    const data: Partial<Record<Channel, string[]>> = {};
    for (const key of Object.keys(columns) as Channel[]) {
      const col = columns[key],
        list = col?.[i]?.split(",");
      if (col?.length !== time.length || list?.length !== stamps.length) {
        missing.add(key);
        continue;
      }
      data[key] = list;
    }
    stamps.forEach((ts, j) => {
      if (!Number.isFinite(ts) || ts > now + 60000) return;
      const inputs: Raw["inputs"] = {};
      for (const k of channels) if (data[k]) inputs[k] = numeric(data[k]![j]);
      if (!rows.has(ts)) rows.set(ts, { ts, inputs });
    });
  });
  return {
    rows: [...rows.values()].sort((a, b) => a.ts - b.ts),
    checked: now,
    missing: [...missing],
  };
}
