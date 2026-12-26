import { useApi, type Stats } from "./api";
import { useText } from "./text";

/** One row per hour, newest first, with how many readings each hour actually holds. */
export function Hourly({ from, to }: { from: number; to: number }) {
  const { t, num, stamp } = useText();
  const hours = useApi<{ hours: (Stats & { ts: number })[] }>("hourly", { from, to }).data?.hours;
  if (!hours) return null;
  const most = Math.max(1, ...hours.map((h) => h.samples));
  return (
    <section className="panel">
      <h2>{t("hourly")}</h2>
      <div className="tiles" dir="ltr" role="img" aria-label={t("readings")}>
        {hours.map((h) => (
          <span key={h.ts} title={`${stamp(h.ts)}: ${num(h.samples, 0)}`} data-empty={!h.samples}
            style={{ opacity: h.samples ? 0.3 + (0.7 * h.samples) / most : 1 }} />
        ))}
      </div>
      <div className="scroll tall">
        <table>
          <thead><tr>{["date", "min", "avg", "max", "duty", "energy", "readings"].map((k) => <th key={k}>{t(k)}</th>)}</tr></thead>
          <tbody>
            {[...hours].reverse().map((h) => (
              <tr key={h.ts}>
                <th>{stamp(h.ts)}</th><td>{num(h.min)}</td><td>{num(h.avg)}</td><td>{num(h.max)}</td>
                <td>{num(h.duty, 0)}</td><td>{num(h.kwh, 4)}</td><td>{num(h.samples, 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
