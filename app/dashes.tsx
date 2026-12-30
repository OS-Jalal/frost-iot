import type { Break } from "./gaps";

export const faultColor = "#ff5d5d";

/** Dashed stretches of a temperature line inside an SVG plot. */
export function Dashes({
  list,
  x,
  y,
  mid,
}: {
  list: Break[];
  x: (ts: number) => number;
  y: (t: number) => number;
  /** Height used when there is no reading to anchor the line to. */
  mid: number;
}) {
  return (
    <>
      {list.map((v) => (
        <line
          key={v.from}
          x1={x(v.from)}
          x2={x(v.to)}
          y1={v.a == null ? mid : y(v.a)}
          y2={v.b == null ? mid : y(v.b)}
          stroke={v.fault ? faultColor : "var(--ink)"}
          strokeWidth="2.4"
          strokeDasharray="6 5"
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </>
  );
}

export function BreakKey() {
  return (
    <em className="breakKey">
      <i />
      قطع ارتباط
      <i className="fault" />
      خطای حسگر
    </em>
  );
}
