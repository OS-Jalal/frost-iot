import { useState } from "react";
import { Download, FileSpreadsheet, Printer } from "lucide-react";
import { deviceQuery, useApi, type Report } from "../api";
import { useText } from "../text";

// Tehran has had a fixed offset, without daylight saving, since 2022.
const TEHRAN = 12600;

export default function Reports() {
  const { t, num, dayName, error } = useText();
  const [period, pick] = useState<"day" | "week" | "month">("week");
  const { data, error: failed } = useApi<Report>("report", { period });
  // Days back from today for a free choice of range; 0 is today.
  const [range, choose] = useState<{ from: number; to: number }>();
  const today = Math.floor((Date.now() / 1000 + TEHRAN) / 86400) * 86400 - TEHRAN;
  const from = range ? today - range.from * 86400 : data?.days[0]?.date;
  const to = range && range.to > 0 ? today - range.to * 86400 + 86399 : undefined;
  const span = from === undefined ? "" : `&from=${from}${to ? "&to=" + to : ""}`;
  const set = (next: { from: number; to: number }, changed: "from" | "to") => {
    // At most 31 days, and never backwards: the other end follows the one just picked.
    if (changed === "from") next.to = Math.min(next.from, Math.max(next.to, next.from - 30));
    else next.from = Math.max(next.to, Math.min(next.from, next.to + 30));
    choose(next);
  };
  const shown = range ?? { from: period === "day" ? 0 : period === "week" ? 6 : 29, to: 0 };
  const columns = ["min", "avg", "max", "outside", "duty", "energy", "events", "readings"];
  const row = (s: Report["total"], events: number) => [
    num(s.min), num(s.avg), num(s.max), s.outside == null ? "—" : num(s.outside / 60, 0),
    num(s.duty, 0), num(s.kwh, 2), num(events, 0), num(s.samples, 0),
  ];
  return (
    <>
      <div className="toolbar">
        <div className="segmented" role="group">
          {(["day", "week", "month"] as const).map((k) => <button key={k} aria-pressed={k === period} onClick={() => { pick(k); choose(undefined); }}>{t(k)}</button>)}
        </div>
        {span && <a className="button" href={`api.php?r=export${span}${deviceQuery()}`}><Download />{t("csv")}</a>}
        {span && <a className="button" href={`api.php?r=export&format=xlsx${span}${deviceQuery()}`}><FileSpreadsheet />{t("excel")}</a>}
        {span && <a className="button" href={`api.php?r=overview${span}`}><FileSpreadsheet />{t("excelAll")}</a>}
        <button onClick={() => window.print()}><Printer />{t("print")}</button>
      </div>
      <div className="toolbar">
        {(["from", "to"] as const).map((end) => (
          <label key={end} className="dayPick">
            <span>{t(end === "from" ? "excelFrom" : "excelTo")}</span>
            <select value={shown[end]} onChange={(e) => set({ ...shown, [end]: Number(e.target.value) }, end)}>
              {Array.from({ length: 366 }, (_, back) => <option key={back} value={back}>{dayName(today - back * 86400 + 43200)}</option>)}
            </select>
          </label>
        ))}
      </div>
      {!data ? <p className="empty">{failed ? error(failed) : t("loading")}</p> : (
        <section className="panel scroll">
          <table>
            <thead><tr><th>{t("date")}</th>{columns.map((c) => <th key={c}>{t(c)}{c === "outside" ? ` (${t("minutes")})` : c === "energy" ? " (kWh)" : c === "duty" ? " (%)" : ""}</th>)}</tr></thead>
            <tbody>
              {[...data.days].reverse().map((d) => (
                <tr key={d.date}><th>{dayName(d.date)}</th>{row(d, d.events).map((v, i) => <td key={i}>{v}</td>)}</tr>
              ))}
            </tbody>
            {data.days.length > 1 && (
              <tfoot><tr><th>{t(period)}</th>{row(data.total, data.days.reduce((a, d) => a + d.events, 0)).map((v, i) => <td key={i}>{v}</td>)}</tr></tfoot>
            )}
          </table>
        </section>
      )}
      <p className="hint">{t("estimated")}</p>
    </>
  );
}
