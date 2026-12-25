import { useState } from "react";
import { Download, FileSpreadsheet, Printer } from "lucide-react";
import { deviceQuery, useApi, type Report } from "../api";
import { useText } from "../text";

export default function Reports() {
  const { t, num, dayName, error } = useText();
  const [period, pick] = useState<"day" | "week" | "month">("week");
  const { data, error: failed } = useApi<Report>("report", { period });
  const csvFrom = data?.days[0]?.date;
  const columns = ["min", "avg", "max", "outside", "duty", "energy", "events", "readings"];
  const row = (s: Report["total"], events: number) => [
    num(s.min), num(s.avg), num(s.max), s.outside == null ? "—" : num(s.outside / 60, 0),
    num(s.duty, 0), num(s.kwh, 2), num(events, 0), num(s.samples, 0),
  ];
  return (
    <>
      <div className="toolbar">
        <div className="segmented" role="group">
          {(["day", "week", "month"] as const).map((k) => <button key={k} aria-pressed={k === period} onClick={() => pick(k)}>{t(k)}</button>)}
        </div>
        {csvFrom && <a className="button" href={`api.php?r=export&from=${csvFrom}${deviceQuery()}`}><Download />{t("csv")}</a>}
        {csvFrom && <a className="button" href={`api.php?r=export&format=xlsx&from=${csvFrom}${deviceQuery()}`}><FileSpreadsheet />{t("excel")}</a>}
        <button onClick={() => window.print()}><Printer />{t("print")}</button>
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
