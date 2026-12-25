import { analyze, waveform, type Guard } from "../../app/fridge";
import type { Device } from "../../app/data";
import { useApi, type Reading } from "./api";
import { Chart } from "./Chart";
import { useText } from "./text";

/**
 * Sawtooth fit over raw readings. Descriptive only, like the estimate it is built from.
 * Cycles drift over a day, so one fixed period is only fitted to the last six hours.
 */
export function Sawtooth({ from, to, low, high }: { from: number; to: number; low: number; high: number }) {
  const { t, num, sep } = useText();
  const samples = useApi<{ samples: Reading[] }>("samples", { from: Math.max(from, to - 6 * 3600), to }).data?.samples ?? [];
  const points = samples.map((s) => ({ ts: s.ts * 1000, t: s.t, on: s.on ?? undefined }));
  const fit = points.length ? analyze(points, { low, high } as Device, {} as Guard).fit : null;
  const matches = !!fit && fit.r2 >= 0.3;
  return (
    <section className="panel">
      <h2>{t("sawtooth")}{sep}{t("h6")}</h2>
      {!fit ? <p className="empty">{t("noCycles")}</p> : (
        <>
          <Chart height={260} label={t("temperature")} altLabel={matches ? t("model") : undefined} unit="°C" limits={[low, high]}
            data={samples.flatMap((s, i) => {
              const point = { ts: s.ts, value: s.t, alt: matches ? waveform(fit, s.ts) : null };
              // A break in the line where nothing was measured.
              return i && s.ts - samples[i - 1].ts > 180 ? [{ ts: samples[i - 1].ts + 1, value: null }, point] : [point];
            })} />
          {!matches && <p className="hint">{t("modelPoor")}</p>}
          <dl className="facts">
            <div><dt>{t("period")}</dt><dd>{num(fit.period_min, 0)} {t("minutes")}</dd></div>
            <div><dt>{t("fallTime")}</dt><dd>{num(fit.fall_min, 0)} {t("minutes")}</dd></div>
            <div><dt>{t("riseTime")}</dt><dd>{num(fit.rise_min, 0)} {t("minutes")}</dd></div>
            <div><dt>{t("fitQuality")}</dt><dd>{num(Math.max(0, fit.r2) * 100, 0)}{t("percent")}</dd></div>
          </dl>
        </>
      )}
    </section>
  );
}
