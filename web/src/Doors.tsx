import { useApi } from "./api";
import { useText } from "./text";

type Opening = { start: number; end: number; minutes: number; from: number; peak: number; kind: "door" | "defrost" };

/** Door openings estimated from the temperature; there is no sensor on the door. */
export function Doors({ from, to }: { from: number; to: number }) {
  const { t, num, stamp, clock } = useText();
  const events = useApi<{ events: Opening[] }>("doors", { from, to }).data?.events;
  if (!events) return null;
  const opened = events.filter((e) => e.kind === "door");
  return (
    <section className="panel">
      <h2>{t("doors")}</h2>
      <dl className="facts">
        <div><dt>{t("doorCount")}</dt><dd>{num(opened.length, 0)}</dd></div>
        <div><dt>{t("doorMinutes")}</dt><dd>{num(opened.reduce((a, e) => a + e.minutes, 0), 0)} {t("minutes")}</dd></div>
        <div><dt>{t("defrostCount")}</dt><dd>{num(events.length - opened.length, 0)}</dd></div>
      </dl>
      {!events.length ? <p className="empty">{t("noDoors")}</p> : (
        <div className="scroll tall">
          <table>
            <thead><tr>{["doorOpened", "doorKind", "doorLength", "max", "doorClosedAt"].map((k) => <th key={k}>{t(k)}</th>)}</tr></thead>
            <tbody>
              {[...events].reverse().map((e) => (
                <tr key={e.start} className={e.kind === "defrost" ? "muted" : ""}>
                  <th>{stamp(e.start)}</th><td>{t("door." + e.kind)}</td><td>{num(e.minutes, 0)} {t("minutes")}</td>
                  <td>{num(e.peak, 1)}°</td><td>{clock(e.end)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="hint">{t("doorHint")}</p>
    </section>
  );
}
