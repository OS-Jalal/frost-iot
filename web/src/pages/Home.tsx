import { lazy, Suspense } from "react";
import { Link2Off, TriangleAlert, CircleCheck } from "lucide-react";
import { useApi, type History, type Live } from "../api";
import { Chart } from "../Chart";
import { useText } from "../text";

const Twin3D = lazy(() => import("../Twin3D"));

/** The signature element: where the temperature sits relative to the allowed band. */
function ColdBand({ live }: { live: Live }) {
  const { t, num } = useText();
  const { low, high } = live.device;
  const lo = Math.floor(Math.min(low - 3, live.today.min ?? low)), hi = Math.ceil(Math.max(high + 3, live.today.max ?? high));
  const at = (v: number) => ((v - lo) / (hi - lo)) * 100 + "%";
  return (
    <div className="coldband" dir="ltr">
      <div className="rail">
        <i className="safe" style={{ left: at(low), right: `calc(100% - ${at(high)})` }} />
        {live.today.min != null && <i className="spread" title={t("dayRange")} style={{ left: at(live.today.min), right: `calc(100% - ${at(live.today.max!)})` }} />}
        {live.current && <i className="needle" style={{ left: at(live.current.t) }} />}
      </div>
      <span style={{ left: at(low) }}>{num(low, 0)}°</span>
      <span style={{ left: at(high) }}>{num(high, 0)}°</span>
    </div>
  );
}

export default function Home({ openEvents }: { openEvents: () => void }) {
  const { t, num, stamp, clock, error, sep, lang } = useText();
  const { data: live, error: failed } = useApi<Live>("live", {}, 15000);
  const history = useApi<History>("history", {}, 120000);
  if (!live) return <p className="empty">{failed ? error(failed) : t("loading")}</p>;
  const { today, current, last, device } = live;
  const compressor = current?.on == null ? "unknown" : current.on ? "cooling" : "resting";
  const Icon = live.state === "ok" ? CircleCheck : live.state === "offline" ? Link2Off : TriangleAlert;
  const facts: [string, string][] = [
    ["compressor", t(compressor)],
    ["duty", today.duty == null ? "—" : num(today.duty, 0) + (lang === "fa" ? "٪" : "%")],
    ["energy", today.kwh == null ? "—" : num(today.kwh, 3) + " kWh"],
    ["outside", today.outside == null ? "—" : num(today.outside / 60, 0) + " " + t("minutes")],
    ...(current?.rh != null ? [["humidity", num(current.rh, 0) + (lang === "fa" ? "٪" : "%")] as [string, string]] : []),
  ];
  return (
    <>
      {failed && <p className="banner" role="alert">{error(failed)}</p>}
      <section className="hero" data-state={live.state}>
        <div className="reading">
          <h1>{device.name}</h1>
          <p className="verdict"><Icon />{t(live.state)}</p>
          <p className="degrees" dir="ltr">{num(current?.t, 2)}<span>°C</span></p>
          <p className="muted">
            {current ? `${t("measured")} ${clock(current.ts)}` : last ? `${t("lastSeen")}: ${num(last.t, 2)}°${sep}${stamp(last.ts)}` : t("noData")}
          </p>
          <ColdBand live={live} />
          <dl className="extremes">
            {(["min", "avg", "max"] as const).map((k) => (
              <div key={k}><dt>{t(k)}</dt><dd dir="ltr">{num(today[k])}°</dd></div>
            ))}
          </dl>
        </div>
        <Suspense fallback={<div className="twin" />}>
          <Twin3D reading={current ?? last} stale={!current} low={device.low} high={device.high} />
        </Suspense>
      </section>

      {live.open.length > 0 && (
        <button className="banner" onClick={openEvents}>
          <TriangleAlert />
          {live.open.map((e) => t("type." + e.type)).join(sep)}
        </button>
      )}

      <section className="panel">
        <h2>{t("temperature")}{sep}{t("h24")}</h2>
        <Chart label={t("temperature")} unit="°C" limits={[device.low, device.high]}
          data={(history.data?.points ?? []).map((p) => ({ ts: p.ts, value: p.avg, min: p.min, max: p.max, fault: p.fault }))} />
      </section>

      <section className="panel">
        <dl className="facts">
          {facts.map(([k, v]) => (<div key={k}><dt>{t(k)}</dt><dd>{v}</dd></div>))}
        </dl>
        <p className="hint">{t("estimated")}</p>
      </section>
    </>
  );
}
