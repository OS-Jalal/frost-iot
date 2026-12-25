import { useEffect, useState } from "react";
import { useText } from "./text";

export type Datum = { ts: number; value: number | null; min?: number | null; max?: number | null; alt?: number | null };

/** Line with a min-max band. Missing buckets break the line instead of being interpolated. */
export function Chart({ data, limits = [], unit, label, altLabel, height = 240, floor }: {
  data: Datum[]; limits?: number[]; unit: string; label: string; altLabel?: string; height?: number; floor?: number;
}) {
  const { num, clock, stamp, dayName, t } = useText();
  const [node, box] = useState<HTMLDivElement | null>(null);
  const [width, resize] = useState(0);
  const [pick, select] = useState<number>();
  useEffect(() => {
    if (!node) return;
    const observer = new ResizeObserver(([e]) => resize(e.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);

  const values = data.flatMap((d) => [d.value, d.min, d.max, d.alt]).filter((v): v is number => v != null);
  const all = [...values, ...limits];
  const lo = floor ?? Math.floor(Math.min(...all) - 1);
  const hi = floor != null ? 100 : Math.ceil(Math.max(...all) + 1);
  const left = 38, right = 8, top = 10, bottom = 24;
  const first = data[0]?.ts ?? 0, last = data[data.length - 1]?.ts ?? 1;
  const x = (ts: number) => left + ((width - left - right) * (ts - first)) / Math.max(1, last - first);
  const y = (v: number) => top + ((height - top - bottom) * (hi - v)) / Math.max(1e-9, hi - lo);

  const runs: Datum[][] = [];
  let open = false;
  for (const d of data) {
    if (d.value == null) { open = false; continue; }
    if (!open) runs.push([]);
    open = true;
    runs[runs.length - 1].push(d);
  }
  const line = (run: Datum[]) => run.map((d, i) => `${i ? "L" : "M"}${x(d.ts)} ${y(d.value!)}`).join("");
  const band = (run: Datum[]) =>
    run.map((d, i) => `${i ? "L" : "M"}${x(d.ts)} ${y(d.max ?? d.value!)}`).join("") +
    [...run].reverse().map((d) => `L${x(d.ts)} ${y(d.min ?? d.value!)}`).join("") + "Z";

  const move = (clientX: number) => {
    const offset = clientX - node!.getBoundingClientRect().left;
    let best = 0;
    data.forEach((d, i) => { if (Math.abs(x(d.ts) - offset) < Math.abs(x(data[best].ts) - offset)) best = i; });
    select(best);
  };
  const chosen = pick != null ? data[pick] : undefined;
  const tick = last - first > 2 * 86400 ? dayName : clock;
  const ticks = width < 480 ? 3 : 5;

  if (!values.length) return <div className="chart" ref={box}><p className="empty">{t("noData")}</p></div>;
  return (
    <figure className="chart">
      <figcaption aria-live="polite">
        {chosen ? (
          <>
            <span>{stamp(chosen.ts)}</span>
            <b dir="ltr">{num(chosen.value)} {unit}</b>
            {chosen.min != null && <span dir="ltr">{num(chosen.min)} – {num(chosen.max)}</span>}
          </>
        ) : (
          <>
            <span className="key line">{label}</span>
            {data.some((d) => d.min != null) && <span className="key band">{t("spread")}</span>}
            {limits.length > 0 && <span className="key limit">{t("limit")}</span>}
            {altLabel && <span className="key alt">{altLabel}</span>}
          </>
        )}
      </figcaption>
      <div ref={box} dir="ltr">
        <svg
          width={width} height={height} role="img" aria-label={label} tabIndex={0}
          onPointerMove={(e) => move(e.clientX)} onPointerDown={(e) => move(e.clientX)} onPointerLeave={() => select(undefined)}
          onKeyDown={(e) => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            e.preventDefault();
            select((p) => Math.max(0, Math.min(data.length - 1, (p ?? data.length - 1) + (e.key === "ArrowLeft" ? -1 : 1))));
          }}
          onBlur={() => select(undefined)}
        >
          {[0, 1, 2, 3, 4].map((i) => {
            const v = lo + ((hi - lo) * i) / 4;
            return (
              <g key={i}>
                <line className="grid" x1={left} x2={width - right} y1={y(v)} y2={y(v)} />
                <text x={left - 6} y={y(v) + 4} textAnchor="end">{num(v, 0)}</text>
              </g>
            );
          })}
          {Array.from({ length: ticks }, (_, i) => {
            const ts = first + ((last - first) * i) / (ticks - 1);
            return (
              <text key={i} x={x(ts)} y={height - 6} textAnchor={i === 0 ? "start" : i === ticks - 1 ? "end" : "middle"}>{tick(ts)}</text>
            );
          })}
          {runs.map((run, i) => <path key={"b" + i} className="spread" d={band(run)} />)}
          {limits.map((v) => <line key={v} className="limit" x1={left} x2={width - right} y1={y(v)} y2={y(v)} />)}
          {runs.map((run, i) =>
            run.length === 1
              ? <circle key={i} className="dot" cx={x(run[0].ts)} cy={y(run[0].value!)} r="2" />
              : <path key={i} className="trace" d={line(run)} />,
          )}
          {altLabel && <path className="model" d={data.filter((d) => d.alt != null).map((d, i) => `${i ? "L" : "M"}${x(d.ts)} ${y(d.alt!)}`).join("")} />}
          {chosen && <line className="cursor" x1={x(chosen.ts)} x2={x(chosen.ts)} y1={top} y2={height - bottom} />}
          {chosen?.value != null && <circle className="dot" cx={x(chosen.ts)} cy={y(chosen.value)} r="4" />}
        </svg>
      </div>
    </figure>
  );
}
