"use client";
import { useEffect, useRef, useState } from "react";
import {
  ChartSpline,
  Download,
  RadioTower,
  Activity,
  Clock3,
  Layers3,
  Timer,
  CalendarDays,
  TriangleAlert,
} from "lucide-react";
import {
  type Device,
  type Feed,
  type Point,
  hour,
  gap,
  stats,
  status,
} from "./data";
import { breaks, joined } from "./gaps";
import { BreakKey, faultColor } from "./dashes";
import { analyze, waveform } from "./fridge";
import { fa, num, clock, stamp, sec, text } from "./latin";

function Span({
  set,
  value,
  options,
}: {
  set: (v: number) => void;
  value: number;
  options: number[];
}) {
  return (
    <div className="modeSwitch">
      {options.map((h) => (
        <button key={h} aria-pressed={h === value} onClick={() => set(h)}>
          {fa(h)} ساعت
        </button>
      ))}
    </div>
  );
}
function Summary({ items }: { items: (string | number)[][] }) {
  return (
    <div className="summaryBox">
      {items.map(([a, b, c]) => (
        <div key={a}>
          <span>{a}</span>
          <b>
            <bdi>{b}</bdi>
          </b>
          <small>{c}</small>
        </div>
      ))}
    </div>
  );
}
const series = [
  "دمای واقعی",
  "مدل دندان‌اره‌ای",
  "کمپرسور روشن",
  text("میانگین ۲۰ دقیقه"),
  "اوج و فرود",
  "محدوده مجاز",
];
const colors = [
  "#1daaff",
  "#ff964b",
  "#22b3cc",
  "#b38bff",
  "#fa7789",
  "#26c99c",
];
export function Analysis({
  feed,
  end,
  dev,
}: {
  feed?: Feed;

  end: number;
  dev: Device;
}) {
  const [hours, set] = useState(24);
  const [visible, toggle] = useState(series.map(() => true)),
    [highlight, pick] = useState<number>(),
    [hover, mark] = useState<number>(),
    [size, resize] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const data = feed,
    to = end,
    from = to - hours * hour,
    rows = (data?.samples ?? []).filter((v) => v.ts >= from && v.ts <= to);
  const g = data?.guard ? analyze(rows, dev, data.guard) : undefined,
    fit = g?.fit;
  const s = stats(rows, to),
    recent = rows.filter((v) => v.ts > to - 1200000),
    mean = stats(recent, to).avg;
  const current = status(dev, data, Date.now()).current;
  const [focus, change] = useState<number>();
  const chosen = g?.windows.find((w) => w.start === highlight);
  useEffect(() => {
    if (!canvas.current) return;
    const observe = new ResizeObserver(() => resize((n) => n + 1));
    observe.observe(canvas.current);
    const watch = new MutationObserver(() => resize((n) => n + 1));
    const el = document.querySelector(".app");
    if (el) watch.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => {
      observe.disconnect();
      watch.disconnect();
    };
  }, [!!g]);
  useEffect(() => {
    const cv = canvas.current;
    if (!cv || !g) return;
    const ctx = cv.getContext("2d")!,
      w = cv.clientWidth,
      h = cv.clientHeight;
    if (!w || !h) return;
    cv.width = w * 2;
    cv.height = h * 2;
    ctx.scale(2, 2);
    const css = getComputedStyle(cv),
      col = (n: string) => css.getPropertyValue("--" + n).trim();
    const x = (t: number) => 48 + ((t - from) / (to - from)) * (w - 72);
    const lo =
      Math.floor(
        Math.min(
          s.min ?? dev.low ?? 0,
          dev.low ?? Infinity,
          fit ? fit.c - fit.A : Infinity,
        ),
      ) - 1;
    const hi =
      Math.ceil(
        Math.max(s.max ?? dev.high, dev.high, fit ? fit.c + fit.A : -Infinity),
      ) + 1;
    const y = (v: number) => h - 42 - ((v - lo) / (hi - lo)) * (h - 70);
    ctx.fillStyle = col("white");
    ctx.fillRect(0, 0, w, h);
    ctx.font = "13px Vazir, Tahoma";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const line = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      color: string,
      width = 1,
    ) => {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };
    for (let i = 0; i < 6; i++) {
      const val = lo + ((hi - lo) * i) / 5;
      line(48, y(val), w - 24, y(val), col("line"));
      ctx.fillStyle = col("muted");
      ctx.fillText(num(val, 1) + "°", 21, y(val));
    }
    const divisions = w > 660 ? 8 : 4;
    for (let i = 0; i <= divisions; i++) {
      const at = from + ((to - from) * i) / divisions;
      ctx.fillStyle = col("muted");
      ctx.fillText(clock(at), x(at), h - 18);
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(46, 12, w - 67, h - 51);
    ctx.clip();
    if (visible[5]) {
      ctx.fillStyle = "#17bc8d18";
      ctx.fillRect(48, y(dev.high), w - 72, y(dev.low ?? lo) - y(dev.high));
      ctx.setLineDash([6, 5]);
      for (const n of [dev.low, dev.high])
        if (n != null) line(48, y(n), w - 24, y(n), colors[5]);
      ctx.setLineDash([]);
    }
    if (chosen) {
      ctx.fillStyle = "#ab89ff2e";
      ctx.fillRect(
        x(chosen.start * 1000),
        20,
        x(chosen.end * 1000) - x(chosen.start * 1000),
        h - 62,
      );
    }
    if (visible[2])
      rows.forEach((v, i) => {
        const b = rows[i + 1];
        if (v.on && b && b.ts - v.ts <= gap) {
          ctx.fillStyle = "#28bdf325";
          ctx.fillRect(x(v.ts), 25, x(b.ts) - x(v.ts), h - 67);
        }
      });
    if (visible[1] && fit) {
      ctx.strokeStyle = colors[1];
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let j = 0; j <= 1500; j++) {
        const at = from + ((to - from) * j) / 1500;
        ctx.lineTo(x(at), y(waveform(fit, at / 1000)));
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (visible[0] && data) {
      ctx.setLineDash([6, 5]);
      for (const v of breaks(rows, data.faults ?? [], from, to, gap)) {
        const middle = (h - 42 + 28) / 2;
        line(
          x(v.from),
          v.a == null ? middle : y(v.a),
          x(v.to),
          v.b == null ? middle : y(v.b),
          v.fault ? faultColor : col("ink"),
          2.25,
        );
      }
      ctx.setLineDash([]);
    }
    if (visible[0])
      rows.forEach((v, i) => {
        const b = rows[i + 1];
        if (b && joined(v.ts, b.ts, data?.faults ?? [], gap))
          line(x(v.ts), y(v.t), x(b.ts), y(b.t), colors[0], 2.25);
        if (!b || !joined(v.ts, b.ts, data?.faults ?? [], gap) || rows.length < 70) {
          ctx.fillStyle = colors[0];
          ctx.beginPath();
          ctx.arc(x(v.ts), y(v.t), 3, 0, Math.PI * 2);
          ctx.fill();
        }
      });
    if (visible[3])
      for (const win of g.windows)
        if (win.n)
          line(
            x(win.start * 1000),
            y(win.avg),
            x(win.end * 1000),
            y(win.avg),
            colors[3],
            2,
          );
    if (visible[4])
      for (const [at, n, kind] of g.extremes) {
        ctx.beginPath();
        ctx.fillStyle = kind === "peak" ? colors[4] : "#1acdbb";
        ctx.arc(x(at * 1000), y(n), 3.7, 0, 2 * Math.PI);
        ctx.fill();
      }
    ctx.restore();
    if (hover != null && rows[hover]) {
      const v = rows[hover];
      line(x(v.ts), 19, x(v.ts), h - 42, col("muted"));
      ctx.fillStyle = col("ink");
      ctx.beginPath();
      ctx.arc(x(v.ts), y(v.t), 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [size, visible, data, hover, highlight, dev]);
  function save() {
    const plot = canvas.current;
    if (!plot) return;
    const cv = document.createElement("canvas");
    cv.width = plot.width;
    cv.height = plot.height + 240;
    const ctx = cv.getContext("2d")!,
      css = getComputedStyle(plot);
    ctx.fillStyle = css.getPropertyValue("--white");
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(plot, 0, 76);
    ctx.fillStyle = css.getPropertyValue("--ink");
    ctx.textAlign = "right";
    ctx.font = "bold 29px Vazir, Tahoma";
    ctx.fillText(
      dev.name + " · " + fa(hours) + " ساعت · " + stamp(to),
      cv.width - 26,
      48,
      cv.width - 52,
    );
    series.forEach((title, i) => {
      if (!visible[i]) return;
      const x = cv.width - ((i % 2) * cv.width) / 2 - 30,
        y = cv.height - 121 + Math.floor(i / 2) * 43;
      ctx.fillStyle = colors[i];
      ctx.font = "25px Vazir, Tahoma";
      ctx.fillText(title, x, y, cv.width / 2 - 42);
    });
    const link = document.createElement("a");
    link.download = "Hiva1112-" + hours + "h.png";
    link.href = cv.toDataURL();
    link.click();
  }
  const deltas = rows.slice(1).map((b, i) => ({
    ts: b.ts,
    n: b.ts - rows[i].ts > gap ? null : b.t - rows[i].t,
  }));
  const maxD = Math.max(1, ...deltas.map((v) => Math.abs(v.n ?? 0)));
  const selected = hover != null ? rows[hover] : undefined;
  return (
    <>
      <section className="panel deck detailChart">
        <div className="panelTitle">
          <h2>
            <ChartSpline />
            تحلیل دندان‌اره‌ای
          </h2>
          <Span
            options={[2, 6, 24]}
            value={hours}
            set={(h) => {
              if (h !== hours) {
                pick(undefined);
                mark(undefined);
                change(undefined);
                set(h);
              }
            }}
          />
          <button className="secondary" disabled={!rows.length} onClick={save}>
            <Download />
            PNG
          </button>
        </div>
        {data?.error ? <p role="alert">دریافت اطلاعات تازه ممکن نشد.</p> : null}
        {g ? (
          <>
            <Summary
              items={[
                [
                  "دمای فعلی",
                  num(current?.t, 2) + " °C",
                  rows.length ? stamp(rows.at(-1)!.ts) : "بدون داده",
                ],
                [
                  text("میانگین ۲۰ دقیقه"),
                  num(mean, 2) + " °C",
                  fa(recent.length) + " نمونه",
                ],
                [
                  "کمپرسور تخمینی",
                  current?.on == null
                    ? "نامشخص"
                    : current.on
                      ? "روشن"
                      : "خاموش",
                  "از روی تغییرات دما",
                ],
                [
                  "دوره تناوب",
                  fit ? num(fit.period_min) + " دقیقه" : "—",
                  fit
                    ? "سرد شدن " + num(fit.fall_min) + " دقیقه"
                    : "داده ناکافی",
                ],
                [
                  "چرخه‌ها",
                  fa(g.cycles) + " بار",
                  g.duty == null
                    ? "بدون برآورد"
                    : "کارکرد تخمینی " + num(g.duty * 100) + "٪",
                ],
                [
                  "ضریب تعیین R²",
                  num(fit?.r2, 3),
                  fit
                    ? fit.r2 < 0.5
                      ? "برازش ضعیف"
                      : "برازش دما"
                    : "بدون مدل",
                ],
              ]}
            />
            <div className="toggles">
              {series.map((name, i) => (
                <button
                  key={i}
                  aria-pressed={visible[i]}
                  disabled={i === 1 && !fit}
                  onClick={() =>
                    toggle(visible.map((v, j) => (i === j ? !v : v)))
                  }
                >
                  <i style={{ background: colors[i] }} />
                  {name}
                </button>
              ))}
            </div>
            <canvas
              ref={canvas}
              className="sawPlot"
              dir="ltr"
              aria-label="نمودار دما و مدل"
              onPointerLeave={(e) => {
                if (e.pointerType === "mouse") mark(undefined);
              }}
              onPointerMove={(e) => {
                const r = e.currentTarget.getBoundingClientRect(),
                  at =
                    from +
                    ((e.clientX - r.left - 48) / (r.width - 72)) * (to - from);
                const idx = rows.reduce(
                  (best, p, i) =>
                    Math.abs(at - p.ts) < Math.abs(at - rows[best].ts)
                      ? i
                      : best,
                  0,
                );
                mark(
                  rows[idx] &&
                    Math.abs(rows[idx].ts - at) <
                      Math.max(gap / 2, (to - from) * 0.014)
                    ? idx
                    : undefined,
                );
              }}
              onPointerDown={(e) => {
                const r = e.currentTarget.getBoundingClientRect(),
                  at =
                    from +
                    ((e.clientX - r.left - 48) / (r.width - 72)) * (to - from);
                mark(
                  rows.reduce(
                    (best, p, i) =>
                      Math.abs(at - p.ts) < Math.abs(at - rows[best].ts)
                        ? i
                        : best,
                    0,
                  ),
                );
              }}
            />
            {chosen && (
              <p>
                {clock(chosen.start * 1000)} تا {clock(chosen.end * 1000)} ·
                میانگین {num(chosen.avg, 2)}° · کمینه {num(chosen.min)}° ·
                بیشینه {num(chosen.max)}° · {fa(chosen.n)} ثبت
              </p>
            )}
            <div className="footnote">
              {selected ? (
                <b>
                  {sec(selected.ts)} · واقعی {num(selected.t, 2)}°{" "}
                  {fit &&
                    " · مدل " +
                      num(waveform(fit, selected.ts / 1000), 2) +
                      "°"}{" "}
                  · کمپرسور{" "}
                  {selected.on == null
                    ? "نامشخص"
                    : selected.on
                      ? "روشن"
                      : "خاموش"}
                </b>
              ) : (
                <span>
                  <BreakKey /> {fa(rows.length)} خوانش · خط‌چین، مدل ریاضی است. وقفه‌های ثبت
                  در خط واقعی خالی می‌مانند.
                </span>
              )}
            </div>
          </>
        ) : (
          <p className="blank">
            {feed?.error ? "داده در دسترس نیست" : "در حال دریافت داده…"}
          </p>
        )}
      </section>
      
      {g && (
        <details className="extraAnalysis"><summary>جزئیات تحلیل</summary>
          <div className="analysisPair">
            <section className="panel deck">
              <h2>
                <Activity />
                مدل برازش‌شده
              </h2>
              {fit ? (
                <>
                  <div className="formula" dir="ltr">
                    T(t) = {fit.c} + {fit.A} × saw((t − {fit.t0}) / {fit.T})
                  </div>
                  <svg
                    className="waveform"
                    viewBox="0 0 400 55"
                    preserveAspectRatio="none"
                  >
                    <polyline
                      fill="none"
                      stroke="#fd9c57"
                      strokeWidth="2"
                      points={Array.from(
                        { length: 401 },
                        (_, i) =>
                          i +
                          "," +
                          (27 -
                            (22 *
                              (waveform(fit, fit.t0 + (i / 200) * fit.T) -
                                fit.c)) /
                              (fit.A || 1)),
                      ).join(" ")}
                    />
                  </svg>
                  <p>
                    دامنه {num(fit.A, 2)}° · مرکز {num(fit.c, 2)}° · سهم افزایش{" "}
                    {num(fit.r * 100)}٪ · هیسترزیس {num(g.hysteresis, 2)}°
                  </p>
                  <p>
                    گرم شدن {num(fit.rise_min)} و سرد شدن {num(fit.fall_min)}{" "}
                    دقیقه. ضریب تعیین سهم تغییرات توضیح‌داده‌شده توسط مدل را
                    نشان می‌دهد.
                  </p>
                </>
              ) : (
                <p>خوانش کافی برای برازش در این بازه وجود ندارد.</p>
              )}
            </section>
            <section className="panel deck">
              <h2>
                <ChartSpline />
                تغییر بین دو خوانش متوالی
              </h2>
              <div className="deltas" dir="ltr">
                {deltas.map(({ ts, n }, i) => (
                  <button
                    key={ts}
                    title={sec(ts) + " · " + num(n, 2)}
                    onPointerEnter={() => change(i)}
                    onClick={() => change(i)}
                  >
                    <i
                      style={{
                        height: (Math.abs(n ?? 0) / maxD) * 49 + "%",
                        ...(n != null && n > 0
                          ? { bottom: "50%", background: "#ffa16a" }
                          : { top: "50%" }),
                      }}
                    />
                  </button>
                ))}
              </div>
              <p>
                {focus != null && deltas[focus]
                  ? sec(deltas[focus].ts) +
                    " · تغییر دما " +
                    num(deltas[focus].n, 2) +
                    "°"
                  : "نارنجی افزایش و آبی کاهش دما را نشان می‌دهد."}
              </p>
            </section>
          </div>
          <section className="panel deck">
            <h2>
              <Clock3 />
              {text("بازه‌های ۲۰ دقیقه‌ای")}
            </h2>
            <div className="windows">
              {g.windows.map((w) => (
                <button
                  className={
                    w.state === "high"
                      ? "outside"
                      : w.state === "low"
                        ? "below"
                        : "inside"
                  }
                  key={w.start}
                  aria-pressed={w === chosen}
                  onClick={() => {
                    pick(w.start);
                    document
                      .querySelector(".detailChart")
                      ?.scrollIntoView({ block: "start", behavior: "smooth" });
                  }}
                >
                  <small>{clock(w.start * 1000)}</small>
                  <bdi>{num(w.avg)}°</bdi>
                </button>
              ))}
            </div>
            {!g.windows.length && <p>بازه ثبت‌شده‌ای موجود نیست.</p>}
          </section>
        </details>
      )}
    </>
  );
}
