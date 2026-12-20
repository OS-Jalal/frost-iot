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
  fa,
  clock,
  hour,
  gap,
  num,
  stamp,
  loadFeed,
  stats,
  status,
} from "./data";
import { type Guard, type Runs, waveform } from "./fridge";
import { sec } from "./monitor";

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
  "میانگین ۲۰ دقیقه",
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
  const [hours, set] = useState(24),
    [subset, store] = useState<Feed>(),
    [bad, fail] = useState(false);
  const [visible, toggle] = useState(series.map(() => true)),
    [highlight, pick] = useState<number>(),
    [hover, mark] = useState<number>(),
    [size, resize] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let dead = false;
    if (hours !== 24) {
      loadFeed("/api/fridge?hours=" + hours)
        .then((r) => {
          if (!dead) {
            store(r);
            fail(false);
          }
        })
        .catch(() => {
          if (!dead) fail(true);
        });
    }
    return () => {
      dead = true;
    };
  }, [hours, end]);
  const data = hours === 24 ? feed : subset,
    g = data?.guard,
    fit = g?.fit;
  const to = g?.serverTime ?? end,
    from = to - hours * hour,
    rows = (data?.samples ?? []).filter((v) => v.ts >= from && v.ts <= to);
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
    if (visible[0])
      rows.forEach((v, i) => {
        const b = rows[i + 1];
        if (b && b.ts - v.ts <= gap)
          line(x(v.ts), y(v.t), x(b.ts), y(b.t), colors[0], 2.25);
        if (!b || b.ts - v.ts > gap || rows.length < 70) {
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
    link.download = "FridgeGuard-" + hours + "h.png";
    link.href = cv.toDataURL();
    link.click();
  }
  const deltas = rows
    .slice(1)
    .map((b, i) => ({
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
                store(undefined);
                fail(false);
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
        {(bad && hours !== 24) || data?.error ? (
          <p role="alert">دریافت اطلاعات تازه ممکن نشد.</p>
        ) : null}
        {g ? (
          <>
            <Summary
              items={[
                [
                  current ? "دمای فعلی" : "آخرین ثبت",
                  num(rows.at(-1)?.t) + " °C",
                  rows.length ? stamp(rows.at(-1)!.ts) : "بدون داده",
                ],
                [
                  "میانگین ۲۰ دقیقه",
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
                    : "کارکرد مبدأ " + num(g.duty * 100) + "٪",
                ],
                [
                  "ضریب تعیین R²",
                  num(fit?.r2, 3),
                  fit
                    ? fit.r2 < 0.5
                      ? "برازش ضعیف"
                      : "برازش مبدأ"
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
                  {fa(rows.length)} خوانش · خط‌چین، مدل ریاضی است. وقفه‌های ثبت
                  در خط واقعی خالی می‌مانند.
                </span>
              )}
            </div>
          </>
        ) : (
          <p className="blank">
            {bad || feed?.error ? "داده در دسترس نیست" : "در حال دریافت داده…"}
          </p>
        )}
      </section>
      {g && (
        <>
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
              بازه‌های ۲۰ دقیقه‌ای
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
        </>
      )}
    </>
  );
}
const labels: Record<string, string> = {
  ok: "موفق",
  error: "خطا",
  warn: "هشدار",
  alert: "هشدار",
  crash: "توقف",
  skipped: "رد شده",
  check: "پایش",
  report: "گزارش",
  boot: "شروع",
  poll: "پیام‌ها",
  fetch: "دریافت حسگر",
  db: "بررسی سابقه",
  device: "اتصال دستگاه",
  store: "ثبت دما",
  sensors: "سلامت حسگر",
  temp: "بررسی دما",
  save: "ذخیره",
  build: "ساخت گزارش",
  send: "ارسال",
  chart: "نمودار",
  photo: "تصویر",
  command: "فرمان",
};
const tr = (s: string) => labels[s] ?? s;
export function Tracker({ refresh }: { refresh: number }) {
  const [hours, set] = useState(24),
    [d, save] = useState<Runs>(),
    [error, fail] = useState(false),
    [focus, select] = useState<number>();
  useEffect(() => {
    let dead = false;
    async function sync() {
      try {
        const res = await fetch("/api/fridge?view=runs&hours=" + hours, {
          cache: "no-store",
        });
        if (!res.ok) throw Error();
        const json = (await res.json()) as Runs;
        if (!dead) {
          save(json);
          fail(false);
        }
      } catch {
        if (!dead) fail(true);
      }
    }
    sync();
    const id = setInterval(sync, 60000);
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, [hours, refresh]);
  const runs = d?.runs ?? [],
    checks = runs.filter((a) => a.job === "check"),
    i = focus == null ? runs.length - 1 : runs.findIndex((v) => v.ts === focus),
    r = runs[i] ?? runs.at(-1),
    last = checks.at(-1);
  const steps = checks.flatMap((a) => a.steps);
  const begin = d
    ? Math.floor((d.now + 1800000) / hour) * hour - 1800000 - (hours - 1) * hour
    : 0;
  return (
    <>
      <section className="panel deck detailChart">
        <div className="panelTitle">
          <h2>
            <RadioTower />
            وضعیت دریافت از دستگاه
          </h2>
          <Span
            value={hours}
            options={[6, 24, 48]}
            set={(h) => {
              if (h !== hours) {
                save(undefined);
                select(undefined);
                set(h);
              }
            }}
          />
          <a
            target="_blank"
            rel="noreferrer"
            href="https://fridge.aliasgharjalalieh.ir/tracker.html"
          >
            ردیاب مبدأ
          </a>
        </div>
        {error && <p role="alert">دریافت وضعیت تازه ممکن نشد.</p>}
        {d ? (
          <>
            <Summary
              items={[
                ["آخرین اجرا", sec(last?.ts), last ? tr(last.status) : "—"],
                [
                  "پوشش پایش",
                  num(d.coverage) + "٪",
                  fa(checks.length) + " از " + fa(d.expected),
                ],
                [
                  "خطا",
                  fa(
                    checks.filter((c) => ["error", "crash"].includes(c.status))
                      .length,
                  ),
                  "در اجرای پایش",
                ],
                [
                  "میانگین زمان",
                  num(d.avg_ms, 0) + " ms",
                  "صدک ۹۵ · " + num(d.p95_ms, 0),
                ],
                ["گزارش‌ها", fa(d.reports), "در بازه انتخابی"],
                [
                  "آخرین زمان سنسور",
                  sec(checks.filter((a) => a.deviceTime).at(-1)?.deviceTime),
                  "به وقت تهران",
                ],
              ]}
            />
            <div className="scroll">
              <div
                className="heat"
                dir="ltr"
                style={{
                  gridTemplateColumns: "repeat(" + hours + ",minmax(28px,1fr))",
                }}
              >
                {Array.from({ length: hours }, (_, k) => {
                  const t = begin + k * hour;
                  return (
                    <div key={k}>
                      <small>{clock(t).slice(0, 2)}</small>
                      {Array.from({ length: 12 }, (_, q) => {
                        const a = checks.find(
                          (c) =>
                            c.ts >= t + q * 300000 &&
                            c.ts < t + (q + 1) * 300000,
                        );
                        return (
                          <button
                            key={q}
                            aria-pressed={a != null && a.ts === r?.ts}
                            disabled={!a}
                            className={a?.status}
                            title={
                              stamp(t + q * 300000) +
                              " · " +
                              (a ? tr(a.status) : "ثبت نشده")
                            }
                            onClick={() => a && select(a.ts)}
                          />
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
            <p>
              هر خانه یک نوبت پنج دقیقه‌ای است. سبز اجرای موفق، نارنجی هشدار و
              قرمز خطاست. اجرای موفق سرور لزوماً به معنی ثبت دمای تازه نیست.
            </p>
          </>
        ) : (
          !error && <p className="blank">دریافت تاریخچه اجرا…</p>
        )}
      </section>
      {r && (
        <>
          <div className="analysisPair">
            <section className="panel deck">
              <div className="panelTitle">
                <h2>
                  <Layers3 />
                  {tr(r.job)} · {sec(r.ts)}
                </h2>
                <div className="inlineControls">
                  <button
                    className="secondary"
                    disabled={i <= 0}
                    onClick={() => select(runs[i - 1].ts)}
                  >
                    قبلی
                  </button>
                  <button
                    className="secondary"
                    disabled={i < 0 || i === runs.length - 1}
                    onClick={() => select(runs[i + 1].ts)}
                  >
                    بعدی
                  </button>
                </div>
              </div>
              <p>
                {stamp(r.ts)} · {tr(r.status)} · {fa(r.ms)} میلی‌ثانیه · {r.via}
              </p>
              {r.steps.map((a, j) => (
                <div className="execRow" key={j}>
                  <b>{tr(a.n)}</b>
                  <small>{tr(a.s)}</small>
                  <bdi>{num(a.ms, 0)} ms</bdi>
                </div>
              ))}
              {!!r.events.length && <p>رویدادها · {r.events.join(" ، ")}</p>}
            </section>
            <section className="panel deck">
              <h2>
                <Timer />
                میانگین زمان هر مرحله
              </h2>
              {[...new Set(steps.map((a) => a.n))].map((n) => {
                const batch = steps.filter((a) => a.n === n),
                  avg = batch.reduce((s, x) => s + x.ms, 0) / batch.length;
                return (
                  <div key={n} className="execRow">
                    <b>{tr(n)}</b>
                    <meter max={Math.max(1, d?.avg_ms ?? 1, avg)} value={avg} />
                    <bdi>{num(avg)} ms</bdi>
                  </div>
                );
              })}
            </section>
          </div>
          <section className="panel devices">
            <div className="panelTitle">
              <h2>
                <CalendarDays />
                سوابق اجرا و رویدادها
              </h2>
            </div>
            <div className="scroll log">
              <table>
                <thead>
                  <tr>
                    {[
                      "اجرا",
                      "عملیات",
                      "نتیجه",
                      "زمان دستگاه",
                      "دما",
                      "مدت",
                      "رویداد",
                    ].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {runs
                    .slice()
                    .reverse()
                    .map((v) => (
                      <tr
                        key={v.ts + v.job}
                        onClick={() => {
                          select(v.ts);
                          document
                            .querySelector(".analysisPair")
                            ?.scrollIntoView({ behavior: "smooth" });
                        }}
                      >
                        <td>
                          <button>{stamp(v.ts)}</button>
                        </td>
                        <td>{tr(v.job)}</td>
                        <td>{tr(v.status)}</td>
                        <td>{sec(v.deviceTime)}</td>
                        <td>{num(v.temp)}°</td>
                        <td dir="ltr">{fa(v.ms)} ms</td>
                        <td>{v.events.join(" ، ") || "—"}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}
