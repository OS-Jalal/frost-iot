"use client";
import type { MachineState } from "./scene";
import { useEffect, useRef, useState, useId } from "react";
import {
  ChartNoAxesCombined,
  Maximize2,
  Thermometer,
  Droplets,
  Fan,
  DoorClosed,
  DoorOpen,
  Box,
  ChartSpline,
} from "lucide-react";
import {
  type Device,
  type Point,
  fa,
  num,
  clock,
  hour,
  gap,
  stats,
} from "./data";
import { breaks, joined } from "./gaps";
import { Dashes, BreakKey } from "./dashes";
function path(pts: number[][]) {
  return pts
    .map(([x, y], i) => {
      if (!i) return `M${x},${y}`;
      const [px, py] = pts[i - 1],
        prev = pts[i - 2] || pts[i - 1],
        next = pts[i + 1] || pts[i];
      const d = (x - px) / 3;
      return `C${px + d} ${py + (y - prev[1]) / 6} ${x - d} ${y - (next[1] - py) / 6} ${x} ${y}`;
    })
    .join(" ");
}
export function Spark({
  values,
  step = false,
}: {
  values: number[];
  step?: boolean;
}) {
  const id = useId().replace(/:/g, "");
  if (values.length < 2) return null;
  const lo = Math.min(...values),
    range = Math.max(...values) - lo || 1;
  const pts = values.map((y, i) => [
    (100 * i) / (values.length - 1),
    33 - ((y - lo) * 27) / range,
  ]);
  const line = step
    ? pts.map(([x, y], i) => (i ? `H${x} V${y}` : `M${x},${y}`)).join(" ")
    : path(pts);
  return (
    <svg
      className="spark"
      viewBox="0 0 100 44"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".24" />
          <stop offset="1" stopColor="currentColor" stopOpacity=".008" />
        </linearGradient>
      </defs>
      <path d={line + " L100 44 L0 44Z"} fill={`url(#${id})`} />
      <path
        d={line}
        fill="none"
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="1.8"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
export function Period({
  range,
  set,
  english,
}: {
  english?: boolean;
  range: number;
  set: (n: number) => void;
}) {
  return (
    <div className="period">
      {[1, 6, 12, 24].map((h) => (
        <button key={h} aria-pressed={h === range} onClick={() => set(h)}>
          {english ? h : fa(h)} ساعت
        </button>
      ))}
    </div>
  );
}
type Props = {
  points: Point[];
  dev: Device;
  end: number;
  range: number;
  set: (n: number) => void;
  /** Undefined until the first data arrives. */
  faults?: number[];
};
export function Chart({ points, dev, end, range, set, faults }: Props) {
  const [hover, mark] = useState<number | null>(null);
  const [limit, showLimit] = useState(true);
  const id = useId().replace(/:/g, ""),
    start = end - range * hour;
  const { avg, min, max } = stats(points, end);
  const lo = Math.min(min ?? 0, limit ? (dev.low ?? dev.high) : Infinity),
    hi = Math.max(max ?? 10, limit ? dev.high : -Infinity);
  const step =
    [0.2, 0.5, 1, 2, 3, 4, 5, 10, 20, 50, 100].find(
      (s) => Math.ceil((hi + 0.01) / s) - Math.floor((lo - 0.01) / s) <= 5,
    ) ?? Math.ceil((hi - lo + 1) / 4);
  const high = Math.ceil((hi + 0.01) / step) * step,
    low = high - 5 * step;
  const y = (n: number) => (100 * (high - n)) / (high - low),
    x = (n: number) => (100 * (n - start)) / (end - start);
  const groups: Point[][] = [];
  for (const p of points) {
    const group = groups.at(-1);
    if (!group || !joined(group.at(-1)!.ts, p.ts, faults ?? [], gap))
      groups.push([p]);
    else group.push(p);
  }
  const nearest =
    hover == null
      ? null
      : points.reduce<Point | null>(
          (a, p) =>
            !a || Math.abs(x(p.ts) - hover) < Math.abs(x(a.ts) - hover) ? p : a,
          null,
        );
  const latest = points.at(-1);
  return (
    <section className="panel graph">
      <div className="panelTitle">
        <h2>
          <ChartSpline />
          روند تغییرات دما
        </h2>
        <Period range={range} set={set} />
      </div>
      {faults || points.length ? (
        <>
          <div className="legend">
            <span>
              <i />
              دمای سنسور (°C)
            </span>
            <button aria-pressed={limit} onClick={() => showLimit(!limit)}>
              <i />
              حد هشدار ({dev.low != null ? num(dev.low, 1) + " تا " : ""}
              {num(dev.high, 1)}°)
            </button>
            <BreakKey />
          </div>
          <div
            className="plot"
            dir="ltr"
            onPointerMove={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              mark((100 * (e.clientX - r.left)) / r.width);
            }}
            onPointerLeave={() => mark(null)}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              mark((100 * (e.clientX - r.left)) / r.width);
            }}
            role="img"
            aria-label="نمودار دمای ثبت‌شده بر حسب درجه سلسیوس"
          >
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} style={{ top: i * 20 + "%" }} className="gridline">
                <b>{num(high - i * step, step < 1 ? 1 : 0)}°</b>
              </div>
            ))}
            {Array.from({ length: 7 }, (_, i) => (
              <div
                key={i}
                style={{ left: (i / 6) * 100 + "%" }}
                className="tick"
              >
                {clock(start + ((end - start) * i) / 6)}
              </div>
            ))}
            {limit && dev.low != null && (
              <div className="limit lower" style={{ top: y(dev.low) + "%" }} />
            )}
            {limit && (
              <div className="limit" style={{ top: y(dev.high) + "%" }} />
            )}
            <svg viewBox="0 0 800 200" preserveAspectRatio="none">
              <defs>
                <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
                  <stop stopColor="#297bff" stopOpacity=".28" />
                  <stop offset="1" stopColor="#297bff" stopOpacity=".015" />
                </linearGradient>
              </defs>
              <Dashes
                list={breaks(points, faults ?? [], start, end, gap)}
                x={(ts) => 8 * x(ts)}
                y={(t) => 2 * y(t)}
                mid={100}
              />
              {groups.map((g) => {
                const line = path(g.map((p) => [8 * x(p.ts), 2 * y(p.t)]));
                return (
                  <g key={g[0].ts}>
                    <path
                      d={line + ` V200 H${8 * x(g[0].ts)} Z`}
                      fill={`url(#${id})`}
                    />
                    <path
                      d={line}
                      fill="none"
                      stroke="var(--blue)"
                      vectorEffect="non-scaling-stroke"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                    />
                  </g>
                );
              })}
            </svg>
            {groups
              .filter((g) => g.length === 1)
              .map(([p]) => (
                <i
                  key={p.ts}
                  className="node"
                  style={{ left: x(p.ts) + "%", top: y(p.t) + "%" }}
                />
              ))}
            {latest && (
              <i
                className="node"
                style={{ left: x(latest.ts) + "%", top: y(latest.t) + "%" }}
              />
            )}
            {nearest && (
              <>
                <i className="guide" style={{ left: x(nearest.ts) + "%" }} />
                <i
                  className="node"
                  style={{ left: x(nearest.ts) + "%", top: y(nearest.t) + "%" }}
                />
                <div
                  className="tip"
                  style={{
                    left: Math.max(14, Math.min(86, x(nearest.ts))) + "%",
                    top: y(nearest.t) + "%",
                  }}
                >
                  {clock(nearest.ts)} &nbsp; <b>{num(nearest.t, 2)}°C</b>
                </div>
              </>
            )}
          </div>
          <div className="chartStats">
            {[
              ["کمینه", min],
              ["میانگین", avg],
              ["بیشینه", max],
            ].map(([label, v]) => (
              <span key={label as string}>
                {label}
                <b dir="ltr">{num(v as number)}°C</b>
              </span>
            ))}
          </div>
        </>
      ) : (
        <div className="blank">
          <ChartNoAxesCombined />
          در این بازه نمونه‌ای ثبت نشده است.
        </div>
      )}
    </section>
  );
}
function CabinetPreview({p}: {p?: Point}) {
  const host = useRef<HTMLSpanElement>(null);
  const [failed, setFailed] = useState(false);
  const live = useRef<MachineState>({
    open:false, flat:false, hot:false, parts:false, scan:false, tone:"#20caff"
  });
  useEffect(() => {
    live.current = {...live.current, reading:p, open:!!p?.door, stale:!p};
  }, [p]);
  useEffect(() => {
    let disposed = false;
    let scene: {dispose():void} | undefined;
    import("./scene").then(({createScene}) => {
      if (!disposed && host.current) scene = createScene(host.current,live,true);
    }).catch(() => { if (!disposed) setFailed(true); });
    return () => { disposed = true; scene?.dispose(); };
  }, []);
  return failed ? <img src="/fridge.png" alt="" /> :
    <span ref={host} className="cabinetPreview" aria-hidden="true" />;
}

export function Twin({
  p,
  open,
  large = false,
}: {
  p?: Point;
  open: () => void;
  large?: boolean;
}) {
  return (
    <section className={"panel twin " + (large ? "large" : "")}>
      <div className="panelTitle">
        <h2>
          <Box />
          دوقلوی دیجیتال
        </h2>
        <button
          className="square"
          onClick={open}
          aria-label="نمای سه‌بعدی"
          title="نمای سه‌بعدی"
        >
          <Maximize2 size={17} />
        </button>
      </div>
      <button onClick={open} className="render" aria-label="بررسی مدل دستگاه">
        <span className="floor" />
        <span className="halo" />
        <CabinetPreview p={p} />
        <span className="readout temp">
          <Thermometer size={17} />
          <b dir="ltr">{num(p?.t)}°C</b>
          <i />
        </span>
        <span className="readout rh">
          <Droplets size={16} />
          <b dir="ltr">{num(p?.rh, 0)}٪</b>
          <i />
        </span>
      </button>
      <div className="twinbar">
        <span>
          {p?.door ? <DoorOpen /> : <DoorClosed />}درب{" "}
          <b>{p?.door == null ? "—" : p.door ? "باز" : "بسته"}</b>
        </span>
        <span>
          <Fan />
          کمپرسور <b>{p?.on == null ? "—" : p.on ? "روشن" : "خاموش"}</b>
        </span>
      </div>
    </section>
  );
}
