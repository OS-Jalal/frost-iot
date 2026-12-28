import { useState } from "react";
import { request, ApiError } from "./api";
import { useText } from "./text";

// Tehran has had a fixed offset, without daylight saving, since 2022.
const TEHRAN = 12600;
const tehranDate = (daysBack: number) => new Date((Date.now() / 1000 + TEHRAN - daysBack * 86400) * 1000).toISOString().slice(0, 10);

/** Copies the readings Hiva kept before this site started polling, a few days per request. */
export function HistoryImport({ device }: { device: string }) {
  const { t, num, error } = useText();
  const [days, pick] = useState(30);
  const [state, say] = useState<{ busy?: boolean; added?: number; skipped?: number; problem?: string }>({});
  const run = async () => {
    const from = tehranDate(days - 1);
    let to: string | null = tehranDate(0), added = 0, skipped = 0;
    say({ busy: true, added });
    try {
      while (to) {
        const step: { added: number; skipped: number; next: string | null } = await request("POST", "backfill", { device }, { from, to });
        added += step.added;
        skipped += step.skipped;
        to = step.next;
        say({ busy: !!to, added, skipped });
      }
    } catch (x) { say({ added, skipped, problem: (x as ApiError).code }); }
  };
  return (
    <section className="panel form">
      <h2>{t("historyImport")}</h2>
      <p className="hint">{t("historyHint")}</p>
      <label><span>{t("historyRange")}</span>
        <select value={days} disabled={state.busy} onChange={(e) => pick(Number(e.target.value))}>
          {([[30, "month1"], [90, "month3"], [180, "month6"], [365, "year1"]] as const).map(([n, k]) => <option key={n} value={n}>{t(k)}</option>)}
        </select>
      </label>
      <button className="primary" disabled={state.busy} onClick={run}>{t(state.busy ? "importing" : "historyStart")}</button>
      {state.added !== undefined && <p role="status">{t("imported")}: {num(state.added, 0)}{!state.busy && !state.problem && " ✓"}</p>}
      {!!state.skipped && <p className="hint">{t("skippedDays")}: {num(state.skipped, 0)}</p>}
      {state.problem && <p role="alert" className="problem">{error(state.problem)}</p>}
    </section>
  );
}
