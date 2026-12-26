import { useEffect, useMemo, useState } from "react";
import type { Packet } from "./hiva";
import { normalize, type Setup } from "./fridge";
import type { Device } from "./data";
async function packet(path: string, signal: AbortSignal) {
  const r = await fetch("/api/fridge" + path, { cache: "no-store", signal });
  // 403/404 mean access to this device was withdrawn: the caller must drop what it still shows.
  if (!r.ok) throw Error(r.status === 403 || r.status === 404 ? "Forbidden" : "Unavailable");
  const x = (await r.json()) as Packet;
  if (!Array.isArray(x.rows) || !x.rows.length || !Number.isFinite(x.checked))
    throw Error("Malformed");
  return x;
}
export function useHiva(
  dev: Device,
  cfg: Setup,
  ready: boolean,
  rate: number,
  refresh: number,
) {
  const [live, setLive] = useState<Packet>(),
    [archive, setArchive] = useState<Packet>();
  const [liveError, fail] = useState(false),
    [archiveError, missing] = useState(false);
  const [end, setEnd] = useState(0),
    [busy, spin] = useState(false);
  const meter = cfg.mode === "meter" || cfg.mode === "counter" ? cfg.meter : "";
  useEffect(() => {
    if (!ready) return;
    let stopped = false,
      fetching = false,
      downloading = false,
      nextHistory = 0;
    const cancel = new AbortController();
    async function getArchive() {
      if (downloading) return;
      downloading = true;
      try {
        const a = await packet(
          "?view=history" + (meter ? "&meter=" + meter : ""),
          cancel.signal,
        );
        if (stopped) return;
        setArchive(a);
        missing(false);
        nextHistory = Date.now() + 115000;
      } catch (e) {
        if (!stopped) {
          if (e instanceof Error && e.message === "Forbidden") setArchive(undefined);
          missing(true);
          nextHistory = Date.now() + 30000;
        }
      } finally {
        downloading = false;
      }
    }
    async function sync() {
      if (stopped || fetching) return;
      fetching = true;
      spin(true);
      setEnd(Date.now());
      if (Date.now() >= nextHistory) void getArchive();
      try {
        const v = await packet("", cancel.signal);
        if (!stopped) {
          setLive(v);
          fail(false);
          setEnd(Date.now());
        }
      } catch (e) {
        if (!stopped) {
          if (e instanceof Error && e.message === "Forbidden") setLive(undefined);
          fail(true);
        }
      } finally {
        fetching = false;
        if (!stopped) spin(false);
      }
    }
    const retry = () => {
      if (!document.hidden) void sync();
    };
    void sync();
    const id = setInterval(retry, rate * 1000);
    document.addEventListener("visibilitychange", retry);
    window.addEventListener("online", retry);
    return () => {
      stopped = true;
      cancel.abort();
      clearInterval(id);
      document.removeEventListener("visibilitychange", retry);
      window.removeEventListener("online", retry);
    };
  }, [ready, rate, refresh, meter]);
  const data = useMemo(
    () => normalize(live, archive, cfg, dev, liveError, archiveError),
    [live, archive, cfg, dev, liveError, archiveError],
  );
  return { data, busy, end };
}
