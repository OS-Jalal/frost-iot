"use client";
import { useEffect, useRef, useState } from "react";
import {
  Timer,
  Repeat2,
  Power,
  Activity,
  Box,
  DoorOpen,
  DoorClosed,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Thermometer,
  Fan,
  Play,
  Pause,
  Orbit,
  Maximize2,
  Minimize2,
  Radio,
  History,
  Layers3,
  Snowflake,
  ChartSpline,
  ScanLine,
  Clock3,
} from "lucide-react";
import {
  type Device,
  type Point,
  num,
  fa,
  hour,
  gap,
  stats,
  clock,
  stamp,
} from "./data";
import { breaks, joined } from "./gaps";
import { Dashes, BreakKey } from "./dashes";
import type { createScene, MachineState } from "./scene";

const duration = (ms: number) => {
  const n = Math.floor(ms / 60000);
  return n >= 60
    ? fa(Math.floor(n / 60)) + " س " + fa(n % 60) + " د"
    : fa(n) + " دقیقه";
};
const statusText = (p?: Point) =>
  p?.on == null ? "نامشخص" : p.on ? "روشن" : "خاموش";
function Schematic({ reading, open, scan, tone }: MachineState) {
  return (
    <svg
      className="diagram"
      viewBox="0 0 310 450"
      aria-label="برش عمودی کابین و مدار سرمایش"
    >
      <defs>
        <linearGradient id="lining" x2="0" y2="1">
          <stop stopColor="#10548a" />
          <stop offset="1" stopColor="#081d32" />
        </linearGradient>
      </defs>
      <rect
        x="38"
        y="12"
        width="234"
        height="421"
        rx="14"
        fill="#192d45"
        stroke="#88a8cd"
        strokeWidth="3"
      />
      <rect
        x="55"
        y="49"
        width="200"
        height="263"
        rx="4"
        fill={scan && reading ? tone : "url(#lining)"}
        stroke="#5f94b4"
      />
      <rect x="56" y="326" width="198" height="94" fill="#071624" rx="8" />
      <g fill="#9adfff">
        {Array.from({ length: 12 }, (_, i) => (
          <rect key={i} x={86 + i * 12} y="57" width="6" height="17" />
        ))}
      </g>
      {[118, 173, 228, 283].map((y) => (
        <path key={y} d={`M65 ${y}h180`} stroke="#9cd6f7" strokeWidth="4" />
      ))}
      <g fill="none" strokeWidth="4">
        <path d="M101 350H46V67H85" stroke="#22cdff" />
        <path d="M230 67H264V394H223" stroke="#ff9c6c" />
        {reading?.on && (
          <path
            className="coolFlow"
            d="M101 350H46V67H85M230 67H264V394H223"
            stroke="#fff"
            strokeDasharray="5 23"
          />
        )}
      </g>
      <rect
        x="80"
        y="343"
        width="55"
        height="64"
        rx="23"
        stroke="#96bedb"
        fill="#475d73"
      />
      <circle cx="200" cy="374" r="36" stroke="#7195b4" fill="none" />
      <g
        style={{ transformOrigin: "200px 374px" }}
        className={reading?.on ? "spinning" : ""}
      >
        {[0, 60, 120, 180, 240, 300].map((a) => (
          <ellipse
            key={a}
            cx="200"
            cy="357"
            rx="6"
            ry="15"
            fill="#86cafa"
            transform={`rotate(${a} 200 374)`}
          />
        ))}
      </g>
      <text
        x="155"
        y="38"
        direction="ltr"
        textAnchor="middle"
        fill="#a5f2ff"
        fontSize="18"
      >
        {num(reading?.t)} °C
      </text>
      <path
        d={
          open
            ? "M42 54L8 78V293L42 310M269 54L303 78V293L269 310"
            : "M155 51V310"
        }
        stroke="#addaff"
        fill="#1e538280"
        strokeWidth="4"
      />
    </svg>
  );
}
export function Viewer({
  simple = false,
  archive,
  p,
  stale,
  dev,
  history,
}: {
  p?: Point;
  dev: Device;
  history: boolean;
  simple?: boolean;
  archive?: Point;
  stale?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null),
    controller = useRef<ReturnType<typeof createScene> | null>(null);
  const [flat, mode] = useState(false),
    [failure, fail] = useState(false),
    [loaded, ready] = useState(false),
    [manual, setDoor] = useState<boolean | null>(null),
    [full, expand] = useState(false),
    [parts, inspect] = useState(false),
    [scan, thermal] = useState(false);
  const hot = !!p && (p.t > dev.high || (dev.low != null && p.t < dev.low));
  const open = manual ?? p?.door ?? false;
  const sample =
    p ?? (scan && archive ? { ts: archive.ts, t: archive.t } : undefined);
  const lo = dev.low ?? dev.high - 6;
  const pct = Math.min(
    1,
    Math.max(
      0,
      ((sample?.t ?? lo) - lo + (dev.high - lo) * 0.25) /
        ((dev.high - lo) * 1.5),
    ),
  );
  const tone = "hsl(" + Math.round(235 - pct * 235) + ",92%,53%)";
  const state = { reading: sample, open, flat, hot, parts, scan, stale, tone };
  const live = useRef<MachineState>(state);
  live.current = state;
  const toggleScan = () => {
    thermal(!scan);
    inspect(false);
  };
  useEffect(() => {
    let dead = false;
    import("./scene")
      .then(({ createScene }) => {
        if (!dead && host.current) {
          controller.current = createScene(host.current, live);
          ready(true);
        }
      })
      .catch(() => {
        if (!dead) {
          mode(true);
          fail(true);
        }
      });
    return () => {
      dead = true;
      controller.current?.dispose();
      controller.current = null;
    };
  }, []);
  useEffect(() => {
    if (!full) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") expand(false);
    };
    document.addEventListener("keydown", key);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", key);
      document.body.style.overflow = "";
    };
  }, [full]);
  useEffect(() => {
    setDoor(null);
  }, [history, p?.door]);
  return (
    <section
      className={
        "panel viewer" +
        (full ? " enlarged" : "") +
        (simple ? " product" : "") +
        (parts ? " inspected" : "") +
        (scan ? " scanned" : "")
      }
    >
      {(!simple || full) && (
        <div className="vtop">
          <h2>
            <Box />
            {dev.name}
          </h2>
          <div className="modeSwitch">
            <button
              disabled={failure}
              aria-pressed={!flat}
              onClick={() => mode(false)}
            >
              سه‌بعدی
            </button>
            <button aria-pressed={flat} onClick={() => mode(true)}>
              دوبعدی
            </button>
          </div>
          <button
            className="icon"
            title={full ? "خروج از تمام‌صفحه" : "تمام‌صفحه"}
            onClick={() => expand(!full)}
          >
            {full ? <Minimize2 /> : <Maximize2 />}
          </button>
        </div>
      )}
      <div className={"viewport " + (flat ? "ortho" : "persp")}>
        <div
          className="gpu"
          ref={host}
          style={{ visibility: flat ? "hidden" : "visible" }}
        />
        {flat ? (
          <Schematic {...live.current} />
        ) : !loaded ? (
          <div className="wait3d">
            <Snowflake />
            بارگذاری مدل…
          </div>
        ) : null}
        {scan && (
          <div className="thermalScale" role="status">
            {sample ? (
              <>
                <b>
                  {history || !p ? "بازپخش · " + stamp(sample.ts) : "دمای زنده"}{" "}
                  · <bdi dir="ltr">{num(sample.t, 2)} °C</bdi>
                </b>
                <div dir="ltr">
                  <i style={{ left: pct * 100 + "%" }} />
                </div>
                <small dir="ltr">
                  <span>{num(lo)}°</span>
                  <span>{num(dev.high)}°</span>
                </small>
              </>
            ) : (
              "هنوز دمای معتبری برای نمایش نداریم"
            )}
          </div>
        )}
        <svg className="pointers" aria-hidden="true">
          {["temperature", "compressor", "evaporator", "coolant"].map((id) => (
            <g key={id} data-joint={id}>
              <path />
              <circle r="8" opacity=".22" />
              <circle r="3.5" />
            </g>
          ))}
        </svg>
        {history && p && (
          <span className="replayTime">
            <History />
            {clock(p.ts)}
          </span>
        )}
        <div className="sensor temperature" data-warn={hot}>
          <span>
            <Thermometer />
            {stale ? "دما در دسترس نیست" : "دمای کابین"}
          </span>
          <strong dir="ltr">
            {num(p?.t)} <small>°C</small>
          </strong>
        </div>
        <div className="sensor compressor" data-off={!p?.on}>
          <span>
            <Fan className={p?.on ? "spinning" : ""} />
            کمپرسور تخمینی
          </span>
          <strong>{statusText(p)}</strong>
        </div>
        <div className="partsTag evaporator" hidden={!parts || flat}>
          اواپراتور
        </div>
        <div className="partsTag coolant" hidden={!parts || flat}>
          خط مبرد
        </div>
        {(!simple || full) && (
          <div className="zoomers">
            <button
              className="icon"
              title="نمای حرارتی بر اساس دمای کابین"
              aria-label="نمای حرارتی"
              aria-pressed={scan}
              onClick={toggleScan}
            >
              <ScanLine />
            </button>
            <button
              className="icon"
              title="نمای قطعات"
              aria-label="نمای قطعات"
              aria-pressed={parts}
              disabled={flat}
              onClick={() => {
                inspect(!parts);
                thermal(false);
              }}
            >
              <Layers3 />
            </button>
            <button
              className="icon"
              title="بزرگ‌نمایی"
              onClick={() => controller.current?.zoom(0.86)}
            >
              <ZoomIn />
            </button>
            <button
              className="icon"
              title="کوچک‌نمایی"
              onClick={() => controller.current?.zoom(1.16)}
            >
              <ZoomOut />
            </button>
          </div>
        )}
      </div>
      {simple && !full ? (
        <div className="productFoot">
          <div className="glassDock">
            <button
              className="glass"
              aria-pressed={open}
              onClick={() => {
                setDoor(!open);
                inspect(false);
              }}
            >
              {open ? <DoorClosed /> : <DoorOpen />}
              {open ? "بستن درب" : "باز کردن درب"}
            </button>
            <>
              {!flat && (
                <button
                  className="glass"
                  aria-pressed={parts}
                  onClick={() => {
                    inspect(!parts);
                    setDoor(null);
                    thermal(false);
                  }}
                >
                  <Layers3 />
                  قطعات
                </button>
              )}
              <button
                className="glass"

                aria-pressed={scan}
                onClick={() => {
                  thermal(!scan);
                  inspect(false);
                }}
              >
                <ScanLine />
                حرارتی
              </button>
            </>
            <button
              className="glass round"
              title="بازنشانی دید"
              aria-label="بازنشانی دید"
              onClick={() => {
                controller.current?.reset();
                setDoor(null);
                inspect(false);
                thermal(false);
              }}
            >
              <RotateCcw />
            </button>
            <button
              className="glass round"
              title="تمام‌صفحه"
              aria-label="تمام‌صفحه"
              onClick={() => expand(true)}
            >
              <Maximize2 />
            </button>
          </div>
          <p>
            {scan ? (
              "رنگ کابین بر اساس یک حسگر · آبی سرد، قرمز گرم"
            ) : manual != null ? (
              "تغییر درب فقط در مدل انجام می‌شود"
            ) : parts ? (
              "نمای داخلی مدار سرمایش"
            ) : flat ? (
              "نمای دوبعدی"
            ) : (
              <>
                <Orbit />
                برای چرخاندن مدل بکشید
              </>
            )}
          </p>
        </div>
      ) : (
        <div className="vfoot">
          <div>
            <button className="secondary" onClick={() => setDoor(!open)}>
              {open ? <DoorClosed /> : <DoorOpen />}
              {open ? "بستن درب" : "باز کردن درب"}
            </button>
            <button
              className="secondary"
              onClick={() => {
                controller.current?.reset();
                setDoor(null);
                inspect(false);
                thermal(false);
              }}
            >
              <RotateCcw />
              بازنشانی دید
            </button>
          </div>
          <p>
            {manual !== null ? (
              "تغییر درب فقط در مدل شبیه‌سازی شده است"
            ) : !flat && scan ? (
              "رنگ کل کابین بر اساس یک حسگر است و توزیع مکانی دما را نشان نمی‌دهد."
            ) : !flat && parts ? (
              "نمای داخلی برای بررسی مسیر مبرد و اواپراتور"
            ) : failure ? (
              "نمای دوبعدی فعال است. این مرورگر از WebGL پشتیبانی نمی‌کند."
            ) : flat ? (
              "مدار سرمایش و وضعیت کمپرسور"
            ) : (
              <>
                <Orbit />
                برای چرخش بکشید و برای بزرگ‌نمایی اسکرول کنید
              </>
            )}
          </p>
        </div>
      )}
    </section>
  );
}

type Props = {
  last?: Point;
  guard?: import("./fridge").Guard;
  p?: Point;
  dev: Device;
  day: Point[];
  end: number;
  faults?: number[];
};
export function TwinDetail({ dev, p, day, end, last: lastRow, guard, faults }: Props) {
  const [chosen, select] = useState<number | null>(null),
    [playing, play] = useState(false),
    [range, period] = useState(24);
  const start = end - range * hour;
  const samples = day.filter((v) => v.ts >= start),
    last = samples.length - 1;
  const pos = chosen == null ? -1 : samples.findIndex((v) => v.ts >= chosen);
  const cursor = pos < 0 ? last : pos;
  const history = chosen !== null && last >= 0;
  const reading = history ? samples[cursor] : p;
  useEffect(() => {
    if (!playing) return;
    if (cursor >= last) {
      play(false);
      return;
    }
    const id = setTimeout(() => select(samples[cursor + 1]?.ts ?? null), 270);
    return () => clearTimeout(id);
  }, [playing, cursor, last]);
  function rewind(index: number | null) {
    play(false);
    select(index == null ? null : (samples[index]?.ts ?? null));
  }
  const record = history ? day.filter((v) => v.ts <= reading!.ts) : day;
  let since = reading?.ts;
  if (reading?.on != null)
    for (let i = record.length - 2; i >= 0; i--) {
      const r = record[i];
      if (r.on !== reading.on || record[i + 1].ts - r.ts > gap) break;
      since = r.ts;
    }
  const s = stats(samples, end);
  const stale = !history && !p && !!lastRow;
  const display = reading;
  const metrics = [
    {
      title: "مدت وضعیت فعلی",
      value:
        reading?.on != null && since
          ? duration(Math.max(0, (history ? reading.ts : end) - since))
          : "—",
      note:
        since && reading?.on != null
          ? statusText(reading) + " از " + clock(since)
          : "وضعیت نامشخص",
      ico: Timer,
      c: "cyan",
    },
    {
      title: "کارکرد کمپرسور",
      value: s.known ? num(s.duty, 1) + "٪" : "—",
      note: "در " + fa(range) + " ساعت اخیر",
      ico: Activity,
      c: "mint",
    },
    {
      title: "دفعات روشن شدن",
      value: s.known ? fa(s.starts) + " بار" : "—",
      note: "تغییر از خاموش به روشن",
      ico: Repeat2,
      c: "lilac",
    },
    {
      title: "مجموع زمان روشن",
      value: s.known ? duration(s.running) : "—",
      note: "خاموش " + (s.known ? duration(s.known - s.running) : "—"),
      ico: Power,
      c: "amber",
    },
  ];
  // The compressor state is estimated from temperature for every device, never measured.
  {
    metrics[0] = {
      title: history
        ? "دمای بازپخش"
        : p
          ? "دمای حسگر " + (guard?.channel.toUpperCase() ?? "C")
          : "دمای فعلی",
      value: num(display?.t, 2) + " °C",
      note: display
        ? stamp(display.ts) + (stale ? " · قدیمی" : "")
        : lastRow
          ? "آخرین ثبت " + stamp(lastRow.ts)
          : "بدون ثبت",
      ico: Thermometer,
      c: "cyan",
    };
    metrics[2].note = "وضعیت فعلی · " + statusText(reading);
    metrics[1].note = "تخمینی · " + num(s.known / hour) + " ساعت معتبر";
    if (guard)
      metrics[3].note =
        "خاموش " + (s.known ? duration(s.known - s.running) : "—");
  }
  const minimum = Math.floor(s.min ?? 0) - 1,
    maximum = Math.ceil(s.max ?? 8) + 1;
  const x = (ts: number) => ((ts - start) / (end - start)) * 100;
  const y = (t: number) => ((maximum - t) / (maximum - minimum)) * 100;
  const selected = history ? reading : samples.at(-1);
  function pointAt(e: React.PointerEvent<HTMLDivElement>) {
    if (!samples.length) return;
    const r = e.currentTarget.getBoundingClientRect(),
      at = start + ((e.clientX - r.left) / r.width) * (end - start);
    let closest = 0;
    samples.forEach((v, i) => {
      if (Math.abs(v.ts - at) < Math.abs(samples[closest].ts - at)) closest = i;
    });
    rewind(closest);
  }
  const blocks = samples.map((v, i) => {
    const next = samples[i + 1]?.ts ?? end,
      elapsed = next - v.ts,
      stop = elapsed > gap ? v.ts : next;
    return {
      from: x(v.ts),
      width: x(stop) - x(v.ts),
      known: v.on != null,
      on: v.on,
    };
  });
  return (
    <div className="twinLayout">
      <Viewer
        archive={lastRow}
        p={display}
        stale={stale}
        history={history}
        dev={dev}
      />
      <div className="analysis">
        <div className="readings">
          {metrics.map(({ title, value, note, ico: Icon, c }) => (
            <section className={"panel reading " + c} key={title}>
              <div>
                <i>
                  <Icon />
                </i>
                {title}
              </div>
              <b>
                <bdi dir={value.includes("°C") ? "ltr" : "rtl"}>{value}</bdi>
              </b>
              <small>{note}</small>
            </section>
          ))}
        </div>
        <section className="panel trace">
          <div className="traceTitle">
            <h2>
              <ChartSpline />
              دما و تخمین کمپرسور
            </h2>
            <div className="modeSwitch">
              {[2, 6, 24].map((h) => (
                <button
                  key={h}
                  aria-pressed={range === h}
                  onClick={() => {
                    rewind(null);
                    period(h);
                  }}
                >
                  {fa(h)} س
                </button>
              ))}
            </div>
          </div>
          {faults || samples.length ? (
            <>
              <div className="traceLegend">
                <span>روشن</span>
                <span>خاموش</span>
                <span>بدون داده</span>
                <BreakKey />
                <small>{fa(samples.length)} ثبت</small>
              </div>
              <div
                className="historyPlot"
                dir="ltr"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  pointAt(e);
                }}
                onPointerMove={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId))
                    pointAt(e);
                }}
              >
                {[0, 25, 50, 75, 100].map((n) => (
                  <div key={n} className="hline" style={{ top: n + "%" }}>
                    <b>
                      {num(
                        maximum - ((maximum - minimum) * n) / 100,
                        (maximum - minimum) % 4 ? 1 : 0,
                      )}
                      °
                    </b>
                  </div>
                ))}
                <svg viewBox="0 0 1000 200" preserveAspectRatio="none">
                  {blocks.map(
                    (b, i) =>
                      b.on && (
                        <rect
                          key={i}
                          x={b.from * 10}
                          width={b.width * 10}
                          height="200"
                          fill="#22b7ff"
                          opacity=".095"
                        />
                      ),
                  )}
                  <Dashes
                    list={breaks(samples, faults ?? [], start, end, gap)}
                    x={(ts) => x(ts) * 10}
                    y={(t) => y(t) * 2}
                    mid={100}
                  />
                  {samples.map((v, i) => {
                    const next = samples[i + 1];
                    if (!next || !joined(v.ts, next.ts, faults ?? [], gap))
                      return (
                        <ellipse
                          key={v.ts}
                          cx={x(v.ts) * 10}
                          cy={y(v.t) * 2}
                          rx="5"
                          ry="3"
                          fill="var(--cold)"
                        />
                      );
                    return (
                      <line
                        key={v.ts}
                        x1={x(v.ts) * 10}
                        y1={y(v.t) * 2}
                        x2={x(next.ts) * 10}
                        y2={y(next.t) * 2}
                        vectorEffect="non-scaling-stroke"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        stroke={
                          v.on == null
                            ? "#95a1bc"
                            : v.on
                              ? "var(--cold)"
                              : "var(--warm)"
                        }
                      />
                    );
                  })}
                </svg>
                {selected && (
                  <>
                    <i
                      className="scrub"
                      style={{ left: x(selected.ts) + "%" }}
                    />
                    <i
                      className="point"
                      style={{
                        top: y(selected.t) + "%",
                        left: x(selected.ts) + "%",
                      }}
                    />
                  </>
                )}
                <div className="stripes">
                  {blocks.map(
                    (b, i) =>
                      b.known && (
                        <i
                          key={i}
                          style={{
                            left: b.from + "%",
                            width: b.width + "%",
                            background: b.on ? "var(--cold)" : "var(--warm)",
                          }}
                        />
                      ),
                  )}
                </div>
                {[0, 1, 2, 3, 4].map((i) => (
                  <small key={i} style={{ left: i * 25 + "%" }}>
                    {clock(start + (i / 4) * (end - start))}
                  </small>
                ))}
              </div>
              <div className="player">
                <button
                  className="play"
                  disabled={last < 1}
                  aria-label={playing ? "توقف" : "بازپخش"}
                  onClick={() => {
                    if (!playing && cursor >= last)
                      select(samples[0]?.ts ?? null);
                    play(!playing);
                  }}
                >
                  {playing ? <Pause /> : <Play />}
                </button>
                <div>
                  <b>
                    {history
                      ? "بازپخش " + clock(reading!.ts)
                      : "بازپخش تاریخچه"}
                  </b>
                  <span>
                    {history
                      ? statusText(reading) + " · " + num(reading?.t, 2) + "°C"
                      : "روی نمودار زمان را انتخاب کنید"}
                  </span>
                </div>
                <input
                  aria-label="زمان بازپخش"
                  type="range"
                  dir="ltr"
                  min={0}
                  max={Math.max(0, last)}
                  value={cursor}
                  onChange={(e) => rewind(Number(e.target.value))}
                />
                <button
                  className={"backNow" + (history ? "" : " current")}
                  onClick={() => rewind(null)}
                >
                  <Radio />
                  {dev.url && !p ? "آفلاین" : "اکنون"}
                </button>
              </div>
            </>
          ) : (
            <div className="blank">
              <History />
              داده‌ای برای بازپخش ثبت نشده است.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
