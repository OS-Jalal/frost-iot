// Same formatters as ./data, with English digits, for the screens that ask for them.
// The Persian digits are written as escapes so the English build leaves them alone.
export const text = (s: string) =>
  s.replace(/[\u06f0-\u06f9]/g, (x) => String(x.charCodeAt(0) - 0x6f0));
export const fa = (n: number | string) => String(n);
export const num = (n: number | undefined | null, d = 1) =>
  n == null ? "—" : n.toFixed(d);
export const fmt = (ts: number, op: Intl.DateTimeFormatOptions) =>
  new Date(ts).toLocaleString("fa-IR", {
    timeZone: "Asia/Tehran",
    numberingSystem: "latn",
    ...op,
  } as Intl.DateTimeFormatOptions);
export const clock = (ts: number) =>
  fmt(ts, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const stamp = (ts: number) =>
  fmt(ts, { month: "long", day: "numeric" }) + "، " + clock(ts);
export const sec = (ts?: number) =>
  ts
    ? fmt(ts, {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      })
    : "—";
