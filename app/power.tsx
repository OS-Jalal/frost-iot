import { useState } from "react";
import { Zap, RadioTower, SlidersHorizontal } from "lucide-react";
import { consumption, deviceId, type PowerRow, type Setup } from "./fridge";
import { channels, type Channel } from "./hiva";
import { type Feed, type Point, hour, clock, stamp, num, fa } from "./data";
import { sec } from "./monitor";
import * as latin from "./latin";

export function Calibration({
  cfg,
  save,
}: {
  cfg: Setup;
  save: (v: Setup) => void;
}) {
  const [mode, set] = useState(cfg.mode);
  const [error, warn] = useState("");
  return (
    <form
      className="form calibration"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const v = {
          ...cfg,
          mode,
          humidity: form.has("humidity"),
          probe: form.get("probe") as typeof cfg.probe,
          divisor: Number(form.get("divisor")),
        };
        if (mode === "meter" || mode === "counter") {
          v.meter = form.get("meter") as Channel;
          v.scale = Number(form.get("scale"));
          if (v.meter === v.probe)
            return warn("ورودی توان و دما باید جدا باشند.");
        }
        if(mode==="auto"){v.running=180;v.idle=8}
        if (mode === "estimate") {
          v.running = Number(form.get("running"));
          v.idle = Number(form.get("idle"));
          if (v.running <= v.idle)
            return warn("توان در حال کار باید بیشتر از توان استراحت باشد.");
        }
        warn("");
        save(v);
      }}
    >
      <h2>
        <SlidersHorizontal />
        حسگر و برق دستگاه {deviceId()}
      </h2>
      <div className="pair">
        <label>
          کانال دما
          <select dir="ltr" name="probe" defaultValue={cfg.probe}>
            {(["A", "B", "C", "D", "E"] as const).map((k) => <option key={k} value={k}>input{k}</option>)}
          </select>
        </label>
        <label>
          مقسوم‌علیه دما
          <select name="divisor" defaultValue={cfg.divisor}>
            {[1, 10, 100, 1000].map((n) => (
              <option key={n} value={n}>
                {fa(n)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p>دمای سانتی‌گراد از تقسیم عدد خام بر ضریب انتخابی محاسبه می‌شود.</p>
      <label className="inline">
        <input
          name="humidity"
          type="checkbox"
          defaultChecked={!!cfg.humidity}
        />
        رطوبت از ورودی E با ضریب تقسیم ۱۰۰ خوانده شود
      </label>
      <label>
        روش محاسبه مصرف برق
        <select
          name="mode"
          value={mode}
          onChange={(e) => {
            set(e.target.value as Setup["mode"]);
            warn("");
          }}
        >
          <option value="auto">خودکار · 180 / 8 W</option><option value="none">غیرفعال</option>
          <option value="meter">ورودی توان اکتیو از کنتور</option>
          <option value="counter">شمارنده تجمعی انرژی کنتور</option>
          <option value="estimate">تخمین با توان کار و استراحت</option>
        </select>
      </label>
      {(mode === "meter" || mode === "counter") && (
        <>
          <div className="pair">
            <label>
              {mode === "meter" ? "کانال توان" : "کانال انرژی"}
              <select name="meter" dir="ltr" defaultValue={cfg.meter}>
                {channels.map((k) => (
                  <option key={k} value={k}>
                    input{k}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {mode === "meter"
                ? "عدد خام به ازای هر وات"
                : "عدد خام به ازای هر kWh"}
              <input
                required
                type="number"
                step="any"
                min="0.000001"
                max="1000000"
                name="scale"
                defaultValue={cfg.scale}
              />
            </label>
          </div>
          {mode === "counter" ? (
            <p>
              برای شمارنده برحسب وات‌ساعت، ضریب ۱۰۰۰ را وارد کنید. بازه‌ی ریست
              کنتور و وقفه‌ها حذف می‌شوند.
            </p>
          ) : (
            <p>
              فقط ورودی توان اکتیو را انتخاب کنید. اگر عدد خام بر حسب وات است،
              ضریب ۱ است. جریان، ولتاژ و شمارنده انرژی برای این ورودی مناسب
              نیستند.
            </p>
          )}
        </>
      )}
      {mode === "estimate" && (
        <>
          <div className="pair">
            <label>
              توان کار (وات)
              <input
                type="number"
                required
                min="0.01"
                step="any"
                max="100000"
                name="running"
                defaultValue={cfg.running || ""}
              />
            </label>
            <label>
              توان استراحت (وات)
              <input
                type="number"
                required
                min="0"
                step="any"
                max="100000"
                name="idle"
                defaultValue={cfg.running ? cfg.idle : ""}
              />
            </label>
          </div>
          <p>
            مدت کار از روند دما تخمین زده می‌شود و تأخیر حرارتی کابین ممکن است
            روی نتیجه اثر بگذارد.
          </p>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <button className="primary">ذخیره تنظیمات حسگر و برق</button>
    </form>
  );
}
export function Energy({
  power,
  end,
  range,
  cfg,
  live,
  setup,
  samples,
}: {
  samples: Point[];
  power: PowerRow[];
  end: number;
  range: number;
  cfg: Setup;
  live?: Point;
  setup: () => void;
}) {
  const { fa, num, clock } = latin;
  const [pick, select] = useState<number>();
  const [watts, toggle] = useState(false);
  const start = end - range * hour,
    total = consumption(power, start, end);
  const count = range === 1 ? 12 : range <= 6 ? range * 4 : range,
    step = (range * hour) / count;
  const bins = Array.from({ length: count }, (_, i) => {
    const a = start + i * step,
      b = a + step;
    const v = consumption(power, a, b);
    return {
      ...v,
      a,
      b,
      value: watts ? (v.avg == null ? null : v.avg * 1000) : v.kwh,
    };
  });
  const max = Math.max(...bins.map((v) => v.value ?? 0), 0.000001);
  const idx =
    pick != null && pick < count
      ? pick
      : bins.findLastIndex((v) => v.value != null);
  const selected = bins[idx];
  const unit = watts ? "W" : "kWh";
  const label =
    (cfg.mode === "estimate"||cfg.mode==="auto")
      ? "تخمینی"
      : cfg.mode !== "none"
        ? "ورودی " + cfg.meter
        : "";
  return (
    <section className="panel deck electricity">
      <div className="panelTitle">
        <h2>
          <Zap />
          مصرف برق {label} · {fa(range)} ساعت
        </h2>
        <button className="textBtn" onClick={setup}>
          <SlidersHorizontal />
          تنظیم توان
        </button>
      </div>
      {cfg.mode === "none" ? (
        <Duty samples={samples} start={start} step={step} count={count} />
      ) : (
        <>
          <div className="wStats">
            {[
              [
                cfg.mode === "counter" ? "توان آخرین بازه" : "توان فعلی",
                cfg.mode === "counter"
                  ? num(
                      live && power.at(-2)?.kw != null
                        ? power.at(-2)!.kw! * 1000
                        : null,
                    ) + " W"
                  : num(live?.kw == null ? null : live.kw * 1000, 1) + " W",
              ],
              [
                "انرژی ثبت‌شده" + ((cfg.mode === "estimate"||cfg.mode==="auto") ? " (تخمین)" : ""),
                num(total.kwh, 4) + " kWh",
              ],
              [
                "میانگین توان",
                num(total.avg == null ? null : total.avg * 1000) + " W",
              ],
              [
                cfg.mode === "counter" ? "بیشترین میانگین" : "اوج توان",
                num(total.peak == null ? null : total.peak * 1000) + " W",
              ],
              ["پوشش زمانی", num((total.ms / (range * hour)) * 100) + "٪"],
            ].map(([k, v]) => (
              <div key={k}>
                <small>{k}</small>
                <bdi dir="ltr">{v}</bdi>
              </div>
            ))}
          </div>
          {total.ms > 0 ? (
            <>
              <div className="modeSwitch">
                <button aria-pressed={!watts} onClick={() => toggle(false)}>
                  انرژی
                </button>
                <button aria-pressed={watts} onClick={() => toggle(true)}>
                  میانگین توان
                </button>
              </div>
              <div className="powerPlot" dir="ltr">
                {bins.map((v, i) => (
                  <button
                    key={i}
                    aria-pressed={idx === i}
                    onMouseEnter={() => select(i)}
                    onClick={() => select(i)}
                    onFocus={() => select(i)}
                    aria-label={
                      clock(v.a) +
                      " " +
                      num(v.value, watts ? 1 : 4) +
                      " " +
                      unit
                    }
                    data-gap={v.value == null}
                  >
                    <i
                      style={{
                        height:
                          v.value == null
                            ? "0%"
                            : Math.max(1, (v.value / max) * 98) + "%",
                      }}
                    />
                  </button>
                ))}
              </div>
              <div className="powerTicks" dir="ltr">
                {[0, 1, 2, 3, 4].map((v) => (
                  <span key={v}>{clock(start + (range * hour * v) / 4)}</span>
                ))}
              </div>
              {selected && (
                <p>
                  <bdi>
                    {clock(selected.a)} تا {clock(selected.b)}
                  </bdi>{" "}
                  ·{" "}
                  {selected.value == null ? (
                    "بدون داده"
                  ) : (
                    <bdi dir="ltr">
                      {num(selected.value, watts ? 1 : 4)} {unit}
                    </bdi>
                  )}{" "}
                  · پوشش {num((selected.ms / step) * 100, 0)}٪
                </p>
              )}
            </>
          ) : (
            <p>نمونه‌ی پیوسته برای محاسبه‌ی مصرف این بازه وجود ندارد.</p>
          )}
          <p>
            {(cfg.mode === "estimate"||cfg.mode==="auto")
              ? "تخمین بر اساس افت دما و توان " +
                fa(cfg.running) +
                " و " +
                fa(cfg.idle) +
                " وات"
              : cfg.mode === "counter"
                ? "اختلاف شمارنده انرژی در بازه‌های معتبر"
                : "انتگرال زمانی توان بین نمونه‌های کنتور"}{" "}
            · {num((range * hour - total.ms) / hour, 2)} ساعت بدون پوشش از جمع
            کنار گذاشته شد.
          </p>
        </>
      )}
    </section>
  );
}
export function Tracker({
  data,
  end,
  reason,
}: {
  data?: Feed;
  end: number;
  reason: string;
}) {
  const [h, set] = useState(24);
  const g = data?.guard;
  const from = end - h * hour;
  const rows = (data?.samples ?? []).filter((v) => v.ts >= from && v.ts <= end);
  const ts = g?.deviceTime;
  const age = Math.max(0, (end - (ts ?? end)) / 1000);
  return (
    <section className="panel deck electricity">
      <h2>
        <RadioTower />
        اتصال مستقیم دستگاه {deviceId()}
      </h2>
      <div className="wStats">
        {[
          [
            "API آخرین خوانش",
            !g ? "در حال بررسی" : g.latestError ? "خطای ارتباط" : "متصل",
          ],
          ["زمان حسگر", ts ? stamp(ts).split("،")[0] + " · " + sec(ts) : "—"],
          ["تأخیر API", g?.delay == null ? "—" : fa(g.delay) + " ثانیه"],
          ["آخرین ثبت آرشیو", g?.archiveTime ? stamp(g.archiveTime) : "—"],
          ["وضعیت دما", reason],
        ].map(([label, v]) => (
          <div key={label}>
            <small>{label}</small>
            <bdi>{v}</bdi>
          </div>
        ))}
      </div>
      <p>
        {g?.archiveError
          ? "آرشیو پاسخ معتبر نداد. "
          : g?.partial?.length
            ? "بخشی از آرشیو هم‌زمان نیست. "
            : ""}
        {ts && age > 300
          ? "از آخرین نمونه " +
            fa(Math.floor(age / 3600)) +
            " ساعت و " +
            fa(Math.floor(age / 60) % 60) +
            " دقیقه گذشته. برای یافتن علت، برق ماژول، ارتباط شبکه و زمان آخرین ارسال را روی دستگاه بررسی کنید."
          : "زمان دستگاه از زمان استعلام سرور جداست."}
      </p>
      <div className="modeSwitch">
        {[6, 24, 48].map((n) => (
          <button key={n} aria-pressed={h === n} onClick={() => set(n)}>
            {fa(n)} ساعت
          </button>
        ))}
      </div>
      <h3>تعداد نمونه‌های دما در هر ساعت</h3>
      <div className="sampleTiles" dir="ltr">
        {Array.from({ length: h }, (_, i) => {
          const t = from + i * hour,
            n = rows.filter((v) => v.ts >= t && v.ts < t + hour).length;
          return (
            <div key={i} data-empty={!n} title={stamp(t)}>
              <small>{clock(t)}</small>
              {fa(n)}
            </div>
          );
        })}
      </div>
      <p>
        شروع هر بازه به وقت تهران · {fa(rows.length)} نمونه · خانه‌ی خالی از
        داده به معنی صفر بودن دما یا مصرف نیست.
      </p>
    </section>
  );
}
function Duty({
  samples,
  start,
  step,
  count,
}: {
  samples: Point[];
  start: number;
  step: number;
  count: number;
}) {
  const { num, clock } = latin;
  const [pick, set] = useState<number>();
  const bins = Array.from({ length: count }, (_, i) => {
    const from = start + i * step,
      to = from + step;
    let run = 0,
      rest = 0;
    for (let j = 1; j < samples.length; j++) {
      const a = samples[j - 1],
        b = samples[j];
      if (a.on == null || b.ts - a.ts > 180000) continue;
      const ms = Math.max(0, Math.min(to, b.ts) - Math.max(from, a.ts));
      if (a.on) run += ms;
      else rest += ms;
    }
    return { from, to, run, rest };
  });
  const chosen = pick != null ? bins[pick] : undefined;
  const duration = bins.reduce((s, v) => s + v.rest + v.run, 0);
  return (
    <>
      <p>
        برای محاسبه‌ی kWh، از «تنظیم توان» ورودی کنتور یا وات کار و استراحت را
        وارد کنید.
      </p>
      {duration > 0 && (
        <>
          <h3>زمان تخمینی کار کمپرسور</h3>
          <div className="powerPlot" dir="ltr">
            {bins.map((v, i) => (
              <button
                key={i}
                aria-pressed={pick === i}
                data-gap={!v.run && !v.rest}
                onMouseEnter={() => set(i)}
                onClick={() => set(i)}
                onFocus={() => set(i)}
                aria-label={
                  clock(v.from) + " · " + num(v.run / 60000) + " دقیقه"
                }
              >
                <i style={{ height: (100 * v.run) / step + "%" }} />
              </button>
            ))}
          </div>
          <div className="powerTicks" dir="ltr">
            {[0, 1, 2, 3, 4].map((v) => (
              <span key={v}>{clock(start + (count * step * v) / 4)}</span>
            ))}
          </div>
          <p>
            {chosen
              ? clock(chosen.from) +
                " تا " +
                clock(chosen.to) +
                " · " +
                (!chosen.run && !chosen.rest
                  ? "بدون داده"
                  : num(chosen.run / 60000) +
                    " دقیقه کار · " +
                    num(chosen.rest / 60000) +
                    " دقیقه استراحت")
              : num(duration / hour) +
                " ساعت داده معتبر · بخش هاشورخورده بدون داده است."}
          </p>
        </>
      )}
    </>
  );
}