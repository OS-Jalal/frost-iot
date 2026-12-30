// Where a temperature line cannot be drawn solid: the sensor sent an error value
// (red) or nothing arrived at all (white).

/** Raw values the sensor sends instead of a reading; larger ones fail the range check. */
export const faultCodes = [-153, -99, 99];

export type Break = {
  from: number;
  to: number;
  /** Temperatures the dashed line starts and ends at; null when there is no reading at all. */
  a: number | null;
  b: number | null;
  fault: boolean;
};

export function breaks(
  points: { ts: number; t: number }[],
  faults: number[],
  start: number,
  end: number,
  gap: number,
): Break[] {
  const inside = points.filter((p) => p.ts >= start && p.ts <= end);
  const bad = new Set(faults.filter((ts) => ts >= start && ts <= end));
  const times = [...inside.map((p) => p.ts), ...bad].sort((x, y) => x - y);
  const marks = [start, ...times, end];
  const valid = new Set(inside.map((p) => p.ts));
  let next = 0;
  // Temperature on the straight line between the neighbouring valid readings.
  const at = (ts: number) => {
    while (next < inside.length && inside[next].ts < ts) next++;
    const p = inside[next - 1],
      q = inside[next];
    if (!p || !q) return (q ?? p)?.t ?? null;
    return p.t + ((q.t - p.t) * (ts - p.ts)) / (q.ts - p.ts);
  };
  const out: Break[] = [];
  for (let i = 1; i < marks.length; i++) {
    const from = marks[i - 1],
      to = marks[i];
    const silent = to - from > gap,
      fault = !silent && (bad.has(from) || bad.has(to));
    if (to <= from || (!silent && !fault)) continue;
    const a = at(from),
      b = at(to),
      last = out.at(-1);
    // Pieces between the same two readings lie on one line: draw them as one, so the dashes show.
    if (last && last.to === from && last.fault === fault && !valid.has(from)) {
      last.to = to;
      last.b = b;
    }
    else out.push({ from, to, a, b, fault });
  }
  return out;
}

/** Whether two neighbouring readings may be joined with a solid line. */
export const joined = (a: number, b: number, faults: number[], gap: number) =>
  b - a <= gap && !faults.some((ts) => ts > a && ts < b);
