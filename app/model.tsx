"use client";
import { useState, useRef } from "react";
import {
  RotateCcw,
  DoorOpen,
  Box,
  Activity,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Point, Device, num, fa, hour, stats, clock, gap } from "./data";
export function TwinDetail({
  dev,
  p,
  day,
  end,
}: {
  dev: Device;
  p?: Point;
  day: Point[];
  end: number;
}) {
  const [angle, turn] = useState(27),
    [open, door] = useState(false),
    [scale, zoom] = useState(1);
  const drag = useRef<number | null>(null);
  const s = stats(day, end);
  return (
    <div className="detail">
      <section className="panel modelPanel">
        <h2>
          <Box />
          {dev.name}
        </h2>
        <div
          className="stage"
          onPointerDown={(e) => {
            drag.current = e.clientX;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (drag.current !== null) {
              turn(angle + (e.clientX - drag.current) * 0.6);
              drag.current = e.clientX;
            }
          }}
          onLostPointerCapture={() => (drag.current = null)}
        >
          <div
            className="cabinet"
            style={{
              transform: `scale(${scale}) rotateX(-10deg) rotateY(${angle}deg)`,
            }}
          >
            <i className="metal left" />
            <i className="metal right" />
            <i className="metal top" />
            <i className="metal back" />
            <i className="metal base" />
            <div className="metal front">
              <div className="vent" />
              <b dir="ltr">{num(p?.t)}°C</b>
              <div className="inner">
                {[1, 2, 3, 4, 5].map((i) => (
                  <i key={i} />
                ))}
              </div>
              {[0, 1].map((i) => (
                <div
                  key={i}
                  className={"glass g" + i}
                  style={{
                    transform: `rotateY(${open ? (i ? 100 : -100) : 0}deg)`,
                  }}
                >
                  <i />
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="modelTools">
          <button className="secondary" onClick={() => door(!open)}>
            <DoorOpen />
            {open ? "بستن درب مدل" : "باز کردن درب مدل"}
          </button>
          <button
            className="square"
            title="بزرگ‌نمایی"
            onClick={() => zoom(Math.min(1.35, scale + 0.1))}
          >
            <ZoomIn />
          </button>
          <button
            className="square"
            title="کوچک‌نمایی"
            onClick={() => zoom(Math.max(0.6, scale - 0.1))}
          >
            <ZoomOut />
          </button>
          <button
            className="square"
            title="بازنشانی"
            onClick={() => {
              turn(27);
              zoom(1);
              door(false);
            }}
          >
            <RotateCcw />
          </button>
        </div>
        <p>
          برای چرخاندن مدل آن را بکشید. تغییر درب فقط در شبیه‌سازی انجام می‌شود.
        </p>
      </section>
      <section className="panel content">
        <h2>
          <Activity />
          عملکرد کمپرسور
        </h2>
        {[
          ["وضعیت فعلی", p?.on == null ? "نامشخص" : p.on ? "روشن" : "خاموش"],
          ["دمای فعلی", num(p?.t, 2) + "°C"],
          ["رطوبت نسبی", num(p?.rh, 0) + "٪"],
          ["درصد کارکرد", num(s.duty) + "٪"],
          ["تعداد شروع به کار", s.known ? fa(s.starts) : "—"],
          ["زمان کارکرد", s.known ? num(s.running / hour) + " ساعت" : "—"],
          ["زمان دارای داده", num(s.known / hour) + " ساعت"],
        ].map(([key, v]) => (
          <div key={key} className="metric">
            {key}
            <bdi>{v}</bdi>
          </div>
        ))}
        <h3>تاریخچه ۲۴ ساعت اخیر</h3>
        <div className="timeline" dir="ltr">
          {day.map((v, i) => {
            const span = (day[i + 1]?.ts ?? end) - v.ts;
            return v.on != null ? (
              <i
                key={v.ts}
                title={clock(v.ts) + (v.on ? " روشن" : " خاموش")}
                style={{
                  left: (1 - (end - v.ts) / (24 * hour)) * 100 + "%",
                  width:
                    ((span > gap ? 300000 : span) / (24 * hour)) * 100 + "%",
                  background: v.on ? "var(--blue)" : "#bcc8db",
                }}
              />
            ) : null;
          })}
        </div>
        <p>آبی روشن است، خاکستری خاموش است و هاشور یعنی داده‌ای موجود نیست.</p>
      </section>
    </div>
  );
}
