"use client";
import { useEffect, useRef, useState } from "react";
import {
  Activity,
  CalendarClock,
  ChartSpline,
  Clock3,
  Database,
  Download,
  Gauge,
  RadioTower,
  RotateCcw,
  Timer,
  WifiOff,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  TriangleAlert,
} from "lucide-react";
import {
  type Device,
  type Point,
  type Feed,
  stats,
  clock,
  stamp,
  fmt,
  gap,
  hour,
  num,
  fa,
} from "./data";
import { breaks } from "./gaps";
import { Dashes, BreakKey } from "./dashes";
import * as latin from "./latin";
import { deviceId } from "./fridge";
export const sec = (ts?: number) =>
  ts
    ? fmt(ts, {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      })
    : "—";
const age = (ts: number, now: number) => {
  const s = Math.max(0, Math.floor((now - ts) / 1000));
  return s < 60
    ? fa(s) + " ثانیه"
    : s < 3600
      ? fa(Math.floor(s / 60)) + " دقیقه"
      : fa(Math.floor(s / 3600)) +
        " ساعت و " +
        fa(Math.floor((s % 3600) / 60)) +
        " دقیقه";
};
export function MonitorLine({
  data,
  p,
  now,
  reason,
  busy,
  rate,
  end,
  edit,
  tracker,
}: {
  data?: Feed;
  p?: Point;
  now: number;
  reason: string;
  busy: boolean;
  rate: number;
  end: number;
  edit: React.ReactNode;
  tracker: () => void;
}) {
  const g = data?.guard,
    last = data?.samples.at(-1),
    ts = g?.deviceTime ?? last?.ts;
  return (
    <div className={"panel liveLine " + (p ? "fresh" : "")}>
      <div className="wireState">
        {p ? <RadioTower /> : data ? <WifiOff /> : <Database />}
        <div>
          <b>{p ? "دریافت از حسگر " + g?.channel.toUpperCase() : reason}</b>
          <small>
            {ts
              ? (g?.deviceTime ? "زمان حسگر " : "ثبت نمودار ") +
                sec(ts) +
                " · " +
                age(ts, now) +
                " پیش"
              : "Hiva · " + deviceId()}
          </small>
        </div>
      </div>
      <div className="wireStamp">
        <span>آخرین دریافت</span>
        <b dir="ltr">{sec(g?.checked)}</b>
      </div>
      <button className="wireStamp" onClick={tracker} title="وضعیت اتصال">
        <i className={data?.error || g?.latestError ? "down" : ""} />
        {!data
          ? "در حال اتصال"
          : data.error || g?.latestError
            ? "خطای ارتباط با API"
            : "سرور متصل"}
        <ChevronLeft />
      </button>
      <div className="wireTimer" title="بررسی مجدد API">
        <Timer />
        {busy
          ? "دریافت…"
          : fa(Math.max(0, Math.ceil(rate - (now - end) / 1000))) + " ثانیه"}
      </div>
      {edit}
    </div>
  );
}
export function Probes({
  data,
  now,
  graph,
}: {
  data?: Feed;
  now: number;
  graph: () => void;
}) {
  const g = data?.guard;
  if (!g) return null;
  return (
    <section className="panel deck probes">
      <div className="panelTitle">
        <h2>
          <RadioTower />
          سلامت حسگرها
        </h2>
        <button className="textBtn" onClick={graph}>
          تحلیل دما
          <ChevronLeft />
        </button>
      </div>
      <div className="probeList">
        {g.probes.map((v) => {
          const stale =
            data?.error ||
            g.issues.includes("device") ||
            now - (g.deviceTime ?? data?.samples.at(-1)?.ts ?? 0) > 300000;
          const label = v.fault
            ? "خطای خوانش"
            : v.fixed
              ? "مقدار ثابت"
              : stale
                ? "داده قدیمی"
                : "فعال";
          return (
            <div key={v.key} className="probe">
              <b>{v.name}</b>
              <span
                className={
                  "badge " +
                  (v.fault || v.fixed ? "warning" : stale ? "offline" : "ok")
                }
              >
                {label}
              </span>
              <strong dir="ltr">{num(stale ? undefined : v.t, 2)} °C</strong>
              <small>{fa(v.errors)} خطا در ۲۴ ساعت</small>
            </div>
          );
        })}
      </div>
      <div className="footnote">
        <span>
          مقادیر از دستگاه {deviceId()} · ضریب دما در تنظیمات قابل تغییر است.
        </span>{" "}
      </div>
    </section>
  );
}
export function Events({
  points,
  estimated,
}: {
  points: Point[];
  estimated: boolean;
  end: number;
}) {
  const changes = points.filter(
    (p, i) =>
      i > 0 &&
      p.on != null &&
      points[i - 1].on != null &&
      p.on !== points[i - 1].on &&
      p.ts - points[i - 1].ts <= gap,
  );
  const s = stats(points, points.at(-1)?.ts ?? 0);
  return (
    <section className="panel devices">
      <div className="panelTitle">
        <h2>
          <Activity />
          رویدادهای کمپرسور {estimated ? "(تخمینی)" : ""}
        </h2>
        <small>{fa(s.starts)} شروع</small>
      </div>
      {changes.length ? (
        <div className="scroll log">
          <table>
            <thead>
              <tr>
                <th>زمان تغییر</th>
                <th>وضعیت جدید</th>
                <th>دما (°C)</th>
              </tr>
            </thead>
            <tbody>
              {changes.reverse().map((p) => (
                <tr key={p.ts}>
                  <td>{stamp(p.ts)}</td>
                  <td>{p.on ? "روشن" : "خاموش"}</td>
                  <td dir="ltr">{num(p.t, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="blank">تغییر وضعیت پیوسته‌ای ثبت نشده است.</p>
      )}
    </section>
  );
}
export function DayPanel({
  day,
  end,
  dev,
  p,
  faults,
}: {
  day: Point[];
  end: number;
  dev: Device;
  p?: Point;
  faults?: number[];
}) {
  const { fa, num, clock } = latin;
  const [pick, select] = useState(23),
    [zoom, setZoom] = useState(1);
  const plot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = plot.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      setZoom((z) =>
        Math.max(1, Math.min(10, z * Math.exp(-e.deltaY * 0.002))),
      );
    };
    const touches = new Map<number, number[]>();
    let dist = 0;
    const move = (e: PointerEvent) => {
      if (!touches.has(e.pointerId)) return;
      touches.set(e.pointerId, [e.clientX, e.clientY]);
      if (touches.size !== 2) return;
      const [a, b] = [...touches.values()],
        next = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (dist && next) {
        const ratio = next / dist;
        setZoom((z) => Math.min(10, Math.max(1, z * ratio)));
      }
      dist = next;
    };
    const start = (e: PointerEvent) => {
      touches.set(e.pointerId, [e.clientX, e.clientY]);
      node.setPointerCapture(e.pointerId);
      move(e);
    };
    const up = (e: PointerEvent) => {
      touches.delete(e.pointerId);
      dist = 0;
    };
    node.addEventListener("wheel", wheel, { passive: false });
    node.addEventListener("pointerdown", start);
    node.addEventListener("pointermove", move);
    node.addEventListener("lostpointercapture", up);
    return () => {
      node.removeEventListener("wheel", wheel);
      node.removeEventListener("pointerdown", start);
      node.removeEventListener("pointermove", move);
      node.removeEventListener("lostpointercapture", up);
    };
  }, []);
  const bins = Array.from({ length: 24 }, (_, i) => {
    const from = end - (24 - i) * hour,
      to = from + hour;
    const rows = day.filter(
      (v) => v.ts >= from && (v.ts < to || (i === 23 && v.ts === to)),
    );
    return {
      ...stats(rows, to),
      from,
      n: rows.length,
      bad: rows.some(
        (v) => v.t > dev.high || (dev.low != null && v.t < dev.low),
      ),
    };
  });
  const selected = bins[pick],
    s = stats(day, end),
    v = p;
  const high = Math.ceil(Math.max(s.max ?? dev.high, dev.high) + 1),
    low = Math.floor(Math.min(s.min ?? dev.low ?? 0, dev.low ?? dev.high) - 1);
  const span = (high - low) / zoom,
    center = Math.min(
      high - span / 2,
      Math.max(low + span / 2, selected.avg ?? s.avg ?? (low + high) / 2),
    );
  const y = (n: number) => 100 * ((center + span / 2 - n) / span);
  const angle = (n: number) => (180 * (n - low)) / (high - low);
  const minAt = day.find((v) => v.t === s.min)?.ts,
    maxAt = day.find((v) => v.t === s.max)?.ts;
  return (
    <section className="panel deck dayPanel">
      <div className="panelTitle">
        <h2>
          <Gauge />
          {latin.text("پایش ۲۴ ساعته")}
        </h2>
        <div className="inlineControls">
          <button
            className="icon"
            title="افزایش بزرگ‌نمایی"
            onClick={() => setZoom(Math.min(zoom * 1.35, 10))}
          >
            <ZoomIn />
          </button>
          <button
            className="icon"
            title="کاهش بزرگ‌نمایی"
            onClick={() => setZoom(Math.max(1, zoom / 1.35))}
          >
            <ZoomOut />
          </button>
          <button
            className="icon"
            title="بازنشانی نمودار"
            onClick={() => setZoom(1)}
          >
            <RotateCcw />
          </button>
        </div>
      </div>
      <div className="daySummary">
        <div className="dial">
          <svg viewBox="0 0 220 122">
            <path
              d="M15 110A95 95 0 0 1 205 110"
              fill="none"
              stroke="var(--line)"
              strokeWidth="13"
            />
            {Array.from({ length: 95 }, (_, i) => {
              const n = low + ((high - low) * i) / 94;
              return (
                <path
                  key={i}
                  d="M9 110H21"
                  strokeWidth="2.55"
                  transform={`rotate(${(180 * i) / 94} 110 110)`}
                  stroke={
                    n > dev.high
                      ? "#fb7c77"
                      : dev.low != null && n < dev.low
                        ? "#5cc4ff"
                        : "#26c8a9"
                  }
                />
              );
            })}
            {v && (
              <g transform={`rotate(${angle(v.t)} 110 110)`}>
                <path d="M110 105L24 110L110 115Z" fill="var(--ink)" />
                <circle cx="110" cy="110" r="7" fill="var(--ink)" />
              </g>
            )}
          </svg>
          <b dir="ltr">{num(v?.t)} °C</b>
          <small>{p ? "دمای فعلی" : "بدون دمای زنده"}</small>
        </div>
        <div className="daily">
          <b>
            کمینه <bdi dir="ltr">{num(s.min)}°</bdi>
          </b>
          <small>{minAt ? clock(minAt) : "—"}</small>
          <b>
            بیشینه <bdi dir="ltr">{num(s.max)}°</bdi>
          </b>
          <small>{maxAt ? clock(maxAt) : "—"}</small>
          <b>خارج از محدوده</b>
          <small>
            {fa(bins.filter((v) => v.bad).length)} ساعت از{" "}
            {fa(bins.filter((v) => v.n).length)} ساعت ثبت
          </small>
        </div>
        <div
          className="hourPlot"
          ref={plot}
          dir="ltr"
          onDoubleClick={() => setZoom(1)}
        >
          {[0, 25, 50, 75, 100].map((n) => (
            <b key={n} style={{ top: n + "%" }}>
              {num(center + span / 2 - (n * span) / 100, 1)}°
            </b>
          ))}
          <svg viewBox="0 0 960 100" preserveAspectRatio="none">
            {[0, 25, 50, 75, 100].map((n) => (
              <path
                key={n}
                d={`M0 ${n}h960`}
                stroke="var(--line)"
                strokeDasharray="4 5"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {[dev.low, dev.high].map(
              (n, i) =>
                n != null && (
                  <path
                    key={i}
                    d={`M0 ${y(n)}h960`}
                    stroke="#fb7373"
                    strokeDasharray="6 4"
                    vectorEffect="non-scaling-stroke"
                  />
                ),
            )}
            {bins.map((a, i) => {
              const b = bins[i + 1],
                x = i * 40 + 20;
              return (
                <g key={i}>
                  {a.avg != null && (
                    <>
                      <line
                        x1={x}
                        x2={x}
                        y1={y(a.min!)}
                        y2={y(a.max!)}
                        stroke="var(--blue)"
                        opacity=".22"
                        strokeWidth="21"
                      />
                      {b?.avg != null && (
                        <line
                          x1={x}
                          x2={x + 40}
                          y1={y(a.avg)}
                          y2={y(b.avg)}
                          stroke="var(--blue)"
                          strokeWidth="2"
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                      <ellipse
                        cx={x}
                        cy={y(a.avg)}
                        rx="5"
                        ry="2.2"
                        fill={a.bad ? "#ff8b76" : "var(--blue)"}
                      />
                    </>
                  )}
                  <rect
                    x={x - 20}
                    y="0"
                    height="100"
                    width="40"
                    fill="var(--blue)"
                    opacity={pick === i ? 0.12 : 0}
                    onPointerEnter={() => {
                      if (zoom === 1) select(i);
                    }}
                    onClick={() => select(i)}
                  />
                </g>
              );
            })}
            {faults && (
              <Dashes
                list={breaks(day, faults, end - 24 * hour, end, gap)}
                x={(ts) => ((ts - (end - 24 * hour)) / hour) * 40}
                y={y}
                mid={50}
              />
            )}
          </svg>
        </div>
      </div>
      <div className="footnote">
        <BreakKey />
        <span>خط میانگین ساعتی · ستون کمینه تا بیشینه · خط‌چین حد مجاز</span>
        <span>بزرگ‌نمایی {num(zoom)}×</span>
      </div>
      <div className="blocks" dir="ltr">
        {bins.map((a, i) => (
          <button
            key={i}
            className={!a.n ? "missing" : a.bad ? "outside" : "inside"}
            aria-pressed={pick === i}
            title={clock(a.from)}
            onClick={() => select(i)}
          >
            <span>{i % 3 === 0 ? clock(a.from) : ""}</span>
          </button>
        ))}
      </div>
      <div className="footnote">
        <b>
          {clock(selected.from)} تا {clock(selected.from + hour)} ·{" "}
          {selected.n
            ? fa(selected.n) +
              " ثبت · میانگین " +
              num(selected.avg, 2) +
              "° · کمینه " +
              num(selected.min) +
              "° · بیشینه " +
              num(selected.max) +
              "°"
            : "بدون داده"}
        </b>
        <span>سبز در محدوده · قرمز خارج · هاشور بدون داده</span>
      </div>
    </section>
  );
}
type AppPrompt = Event & { prompt: () => Promise<void> };
export function InstallApp() {
  const [prompt, keep] = useState<AppPrompt>(),
    [tips, open] = useState(false);
  useEffect(() => {
    const save = (e: Event) => {
      e.preventDefault();
      keep(e as AppPrompt);
    };
    window.addEventListener("beforeinstallprompt", save);
    return () => window.removeEventListener("beforeinstallprompt", save);
  }, []);
  return (
    <>
      <button
        className="installBtn"
        title="نصب برنامه"
        onClick={() => {
          if (prompt) {
            prompt.prompt();
            keep(undefined);
          } else open(true);
        }}
      >
        <Download />
        <span>نصب برنامه</span>
      </button>
      {tips && (
        <dialog
          className="installGuide"
          ref={(d) => {
            if (d && !d.open) d.showModal();
          }}
          onClose={() => open(false)}
        >
          <div className="dialogBody">
            <h2>نصب فراست</h2>
            <p>
              در Chrome یا Edge از منوی مرورگر «نصب برنامه» را بزنید. در Safari
              از منوی اشتراک‌گذاری، Add to Home Screen را انتخاب کنید. برای
              دریافت داده، اتصال اینترنت لازم است.
            </p>
            <button className="primary" onClick={() => open(false)}>
              بستن
            </button>
          </div>
        </dialog>
      )}
    </>
  );
}
export function CycleSummary({
  points,
  end,
  range,
  estimated,
  live,
}: {
  points: Point[];
  end: number;
  range: number;
  estimated: boolean;
  live?: Point;
}) {
  const { fa, num, clock } = latin;
  const s = stats(points, end);
  let start: number | undefined = undefined,
    total = 0,
    n = 0,
    since: number | undefined = undefined;
  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[i - 1];
    if (!b || a.ts - b.ts > gap || a.on == null || b.on == null) {
      start = undefined;
      since = a.on == null ? undefined : a.ts;
      continue;
    }
    if (a.on !== b.on) {
      since = a.ts;
      if (a.on) start = a.ts;
      else if (start != null) {
        total += a.ts - start;
        n++;
        start = undefined;
      }
    }
  }
  const elapsed = (ms: number) =>
    fa(Math.floor(ms / hour)) + " س " + fa(Math.floor(ms / 60000) % 60) + " د";
  return (
    <section className="panel deck cycles">
      <div className="panelTitle">
        <h2>
          <Activity />
          کارکرد کمپرسور {estimated ? "(تخمینی)" : ""}
        </h2>
        <small>{fa(range)} ساعت اخیر</small>
      </div>
      <div className="summaryBox">
        {[
          [
            "وضعیت فعلی",
            live?.on == null ? "نامشخص" : live.on ? "روشن" : "خاموش",
          ],
          [
            "مدت وضعیت",
            live?.on != null && since != null
              ? elapsed(Math.max(0, end - since))
              : "—",
          ],
          ["زمان روشن", s.known ? elapsed(s.running) : "—"],
          ["زمان خاموش", s.known ? elapsed(s.known - s.running) : "—"],
          ["میانگین دور کامل", n ? num(total / n / 60000) + " دقیقه" : "—"],
          ["زمان نامعلوم", elapsed(Math.max(0, range * hour - s.known))],
        ].map(([title, value]) => (
          <div key={title}>
            <span>{title}</span>
            <b>{value}</b>
          </div>
        ))}
      </div>
      <div className="runBar" dir="ltr">
        {points.map((a, i) => {
          const next = points[i + 1]?.ts ?? end,
            ms = next - a.ts;
          if (a.on == null || ms <= 0 || ms > gap) return null;
          return (
            <i
              key={a.ts}
              title={clock(a.ts) + " · " + (a.on ? "روشن" : "خاموش")}
              style={{
                left: 100 * (1 - (end - a.ts) / (range * hour)) + "%",
                width: (100 * ms) / (range * hour) + "%",
                background: a.on ? "#169fe9" : "#f9a353",
              }}
            />
          );
        })}
      </div>
      <div className="footnote">
        <span>آبی روشن · نارنجی خاموش · هاشور نامعلوم</span>
        <span>
          {fa(s.starts)} شروع · {num(s.duty)}٪ از زمان دارای داده
        </span>
      </div>
    </section>
  );
}
