import { useCallback, useEffect, useState } from "react";

export type User = { id: number; username: string; role: "admin" | "viewer" };
export type Reading = { ts: number; t: number; rh: number | null; on: boolean | null };
export type Stats = {
  samples: number; min: number | null; max: number | null; avg: number | null;
  covered: number; observed: number; outside: number | null; running: number; starts: number;
  duty: number | null; kwh: number | null;
};
export type AlertEvent = {
  id: number; type: string; started: number; ended: number | null; worst: number | null;
  critical: number; ack_by: string | null; ack_at: number | null; note: string | null;
};
export type Live = {
  now: number; state: "ok" | "high" | "low" | "fault" | "offline";
  current: Reading | null; last: Reading | null; today: Stats; open: AlertEvent[];
  device: { name: string; place: string; low: number; high: number };
};
export type Point = { ts: number; avg: number | null; min: number | null; max: number | null; rh: number | null; duty: number | null; fault?: boolean };
export type History = { from: number; to: number; bucket: number; points: Point[] };
export type Report = { days: (Stats & { date: number; events: number })[]; total: Stats };
export type Settings = Record<string, string | number | boolean>;

export type DeviceInfo = { id: string; name: string };

/** Browser storage that belongs to an account/device pair, shared by the shell and the 3D page. */
export const prefsPrefixes = ["viewer-", "liquid-"] as const;
export function forgetDevicePrefs(account: number, device: string) {
  try { for (const p of prefsPrefixes) localStorage.removeItem(p + account + "-" + device); } catch { /* private mode */ }
}

let device = "";
/** All data requests are for this device; empty means the primary one. */
export const selectDevice = (id: string) => { device = id; };
export const selectedDevice = () => device;
export const deviceQuery = () => (device ? "&device=" + encodeURIComponent(device) : "");

export class ApiError extends Error {
  constructor(public status: number, public code: string) { super(code); }
}

export async function request<T>(method: string, route: string, params: Record<string, string | number> = {}, body?: unknown): Promise<T> {
  const query = new URLSearchParams({ r: route });
  if (device && !['users', 'devices', 'push', 'password', 'me', 'login', 'logout', 'setup'].includes(route)) query.set("device", device);
  for (const [k, v] of Object.entries(params)) query.set(k, String(v));
  let response: Response;
  try {
    response = await fetch("api.php?" + query, {
      method, cache: "no-store", credentials: "same-origin",
      headers: method === "GET" ? {} : { "X-Frost": "1", "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "network");
  }
  const json = (await response.json().catch(() => null)) as { error?: string } | null;
  if (!response.ok || json === null) {
    if (response.status === 401 && route !== "login") dispatchEvent(new Event("frost:logout"));
    // The device was withdrawn from this account: the shell must refresh the list and drop what it shows.
    if (response.status === 404 && json?.error === "no_device") dispatchEvent(new Event("frost:revoked"));
    throw new ApiError(response.status, json?.error ?? "server");
  }
  return json as T;
}

/** Loads a GET route, refreshing on an interval while the tab is visible. */
export function useApi<T>(route: string, params: Record<string, string | number> = {}, every = 0) {
  const key = route + JSON.stringify(params);
  const [state, set] = useState<{ key: string; data?: T; error?: string }>({ key });
  const [turn, bump] = useState(0);
  useEffect(() => {
    let stopped = false;
    const load = () =>
      request<T>("GET", route, params).then(
        (data) => !stopped && set({ key, data }),
        (e: ApiError) => !stopped && set((s) => ({ key, data: s.key === key && e.code !== "no_device" ? s.data : undefined, error: e.code })),
      );
    void load();
    const tick = () => { if (!document.hidden) void load(); };
    const id = every ? setInterval(tick, every) : 0;
    if (every) document.addEventListener("visibilitychange", tick);
    return () => { stopped = true; clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, [key, every, turn]);
  const reload = useCallback(() => bump((n) => n + 1), []);
  // Never show data that belongs to a previous selection.
  return { data: state.key === key ? state.data : undefined, error: state.key === key ? state.error : undefined, reload };
}
