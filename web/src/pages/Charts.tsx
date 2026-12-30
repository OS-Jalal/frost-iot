import { useState } from "react";
import { useApi, type History, type Live, type Stats } from "../api";
import { Chart } from "../Chart";
import { Sawtooth } from "../Analysis";
import { Doors } from "../Doors";
import { Hourly } from "../Hourly";
import { useText } from "../text";

const RANGES = { h6: 6 * 3600, h24: 86400, d7: 7 * 86400, d30: 30 * 86400 };

export default function Charts() {
  const { t, num } = useText();
  const [range, pick] = useState<keyof typeof RANGES>("h24");
  // Rounded to the minute so the request stays stable between renders.
  const [now] = useState(() => Math.floor(Date.now() / 60000) * 60 + 60);
  const params = { from: now - RANGES[range], to: now };
  const history = useApi<History>("history", params);
  const stats = useApi<{ stats: Stats }>("stats", params).data?.stats;
  const device = useApi<Live>("live").data?.device;
  const points = history.data?.points ?? [];
  return (
    <>
      <div className="segmented" role="group">
        {(Object.keys(RANGES) as (keyof typeof RANGES)[]).map((k) => (
          <button key={k} aria-pressed={k === range} onClick={() => pick(k)}>{t(k)}</button>
        ))}
      </div>
      <section className="panel">
        <h2>{t("temperature")}</h2>
        <Chart height={300} label={t("temperature")} unit="°C" limits={device ? [device.low, device.high] : []}
          data={points.map((p) => ({ ts: p.ts, value: p.avg, min: p.min, max: p.max, fault: p.fault }))} />
        <dl className="facts">
          {stats && ([
            ["min", num(stats.min, 2) + "°"], ["avg", num(stats.avg, 2) + "°"], ["max", num(stats.max, 2) + "°"],
            ["outside", stats.outside == null ? "—" : num(stats.outside / 60, 0) + " " + t("minutes")],
            ["starts", num(stats.observed ? stats.starts : null, 0)], ["energy", stats.kwh == null ? "—" : num(stats.kwh, 2) + " kWh"],
          ] as const).map(([k, v]) => (<div key={k}><dt>{t(k)}</dt><dd>{v}</dd></div>))}
        </dl>
      </section>
      <Doors {...params} />
      <section className="panel">
        <h2>{t("duty")}</h2>
        <Chart height={170} floor={0} label={t("compressor")} unit="%" data={points.map((p) => ({ ts: p.ts, value: p.duty }))} />
        <p className="hint">{t("estimated")}</p>
      </section>
      {device && RANGES[range] <= 2 * 86400 && <Sawtooth {...params} low={device.low} high={device.high} />}
      {RANGES[range] <= 7 * 86400 && <Hourly {...params} />}
      {points.some((p) => p.rh != null) && (
        <section className="panel">
          <h2>{t("humidity")}</h2>
          <Chart height={170} label={t("humidity")} unit="%" data={points.map((p) => ({ ts: p.ts, value: p.rh }))} />
        </section>
      )}
    </>
  );
}
