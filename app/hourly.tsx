import { type Point, type Device, stats, hour, num, fa, clock } from "./data";
import { Table2 } from "lucide-react";
export function Hourly({
  points,
  end,
  dev,
  range,
}: {
  points: Point[];
  end: number;
  dev: Device;
  range: number;
}) {
  return (
    <section className="panel devices">
      <div className="panelTitle">
        <h2>
          <Table2 />
          خلاصه ساعتی
        </h2>
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {[
                "بازه",
                "تعداد ثبت",
                "کمینه °C",
                "میانگین °C",
                "بیشینه °C",
                "کارکرد کمپرسور",
                "وضعیت دما",
              ].map((v) => (
                <th key={v}>{v}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: range }, (_, i) => {
              const to = end - i * hour,
                from = to - hour;
              const group = points.filter(
                (p) =>
                  p.ts <= to &&
                  (p.ts > from || (i === range - 1 && p.ts === from)),
              );
              const st = stats(group, to);
              const prior = points.filter((p) => p.ts <= from).at(-1);
              const lead =
                prior && from - prior.ts < 300000 && group[0]?.ts !== from
                  ? [{ ...prior, ts: from }]
                  : [];
              const duty = stats([...lead, ...group], to).duty;
              const warn = group.some(
                (p) => p.t > dev.high || (dev.low != null && p.t < dev.low),
              );
              return (
                <tr key={to}>
                  <td>
                    <bdi>{clock(from)}</bdi> تا <bdi>{clock(to)}</bdi>
                  </td>
                  <td>{fa(group.length)}</td>
                  {[st.min, st.avg, st.max].map((n, j) => (
                    <td key={j}>
                      <bdi dir="ltr">{num(n, 2)}</bdi>
                    </td>
                  ))}
                  <td>{duty == null ? "—" : num(duty, 0) + "٪"}</td>
                  <td>
                    <span
                      className={
                        "badge " +
                        (!group.length ? "offline" : warn ? "warning" : "ok")
                      }
                    >
                      {!group.length
                        ? "بدون داده"
                        : warn
                          ? "خارج از محدوده"
                          : "عادی"}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
