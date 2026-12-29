import { useEffect, useState } from "react";
import { DoorOpen } from "lucide-react";
import { fa, num, clock, stamp } from "./latin";

type Opening = {
  start: number;
  end: number;
  minutes: number;
  peak: number;
  kind: "door" | "defrost";
};

/** Door openings estimated from the temperature; there is no sensor on the door. */
export function Doors({ end }: { end: number }) {
  const [days, set] = useState(7);
  const [result, keep] = useState<{ days: number; events?: Opening[] }>();
  // New readings can add an opening; asking again every five minutes is enough.
  const to = Math.floor(end / 300000) * 300 + 300;
  useEffect(() => {
    const abort = new AbortController();
    const device = new URLSearchParams(location.search).get("device") || "";
    fetch(
      "../api.php?r=doors&from=" +
        (to - days * 86400) +
        "&to=" +
        to +
        (/^\d{1,8}$/.test(device) ? "&device=" + device : ""),
      { cache: "no-store", signal: abort.signal },
    )
      .then(async (r) => {
        if (!r.ok) throw new Error("doors");
        keep({ days, events: ((await r.json()) as { events: Opening[] }).events });
      })
      .catch(() => {
        if (!abort.signal.aborted) keep({ days });
      });
    return () => abort.abort();
  }, [days, to]);
  const loading = result?.days !== days;
  const events = loading ? undefined : result?.events;
  const opened = events?.filter((e) => e.kind === "door") ?? [];
  const last = opened.at(-1);
  return (
    <section className="panel deck doorPanel">
      <div className="panelTitle">
        <h2>
          <DoorOpen />
          باز شدن در
        </h2>
        <div className="modeSwitch">
          {[1, 7, 30].map((n) => (
            <button key={n} aria-pressed={n === days} onClick={() => set(n)}>
              {fa(n)} روز
            </button>
          ))}
        </div>
      </div>
      {!events ? (
        <p className="blank" role="status">
          {loading ? "در حال دریافت داده…" : "دریافت اطلاعات تازه ممکن نشد."}
        </p>
      ) : (
        <>
          <div className="summaryBox">
            {[
              ["دفعات باز شدن", fa(opened.length)],
              [
                "مجموع زمان باز بودن",
                <>
                  {fa(opened.reduce((sum, e) => sum + e.minutes, 0))} دقیقه
                </>,
              ],
              [
                "آخرین باز شدن",
                last ? <bdi>{stamp(last.start * 1000)}</bdi> : "—",
              ],
              ["دیفراست", fa(events.length - opened.length)],
            ].map(([title, value]) => (
              <div key={title as string}>
                <span>{title}</span>
                <b>{value}</b>
              </div>
            ))}
          </div>
          {!events.length ? (
            <p className="blank">
              در این بازه جهشی که نشانهٔ باز شدن در باشد دیده نشد.
            </p>
          ) : (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      "باز شدن",
                      "تشخیص",
                      "مدت",
                      "بیشینه دما",
                      "بسته شدن",
                    ].map((title) => (
                      <th key={title}>{title}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[...events].reverse().map((e) => (
                    <tr key={e.start}>
                      <td>
                        <bdi>{stamp(e.start * 1000)}</bdi>
                      </td>
                      <td>
                        <span
                          className={
                            "badge " +
                            (e.kind === "door" ? "warning" : "offline")
                          }
                        >
                          {e.kind === "door" ? "در باز شده" : "دیفراست"}
                        </span>
                      </td>
                      <td>{fa(e.minutes)} دقیقه</td>
                      <td>
                        <bdi dir="ltr">{num(e.peak)}°</bdi>
                      </td>
                      <td>{clock(e.end * 1000)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="footnote">
            <span>{"یخچال حسگر در ندارد؛ این‌ها از جهش دما تخمین زده می‌شوند و زمان‌ها تقریبی‌اند."}</span>
          </div>
        </>
      )}
    </section>
  );
}
