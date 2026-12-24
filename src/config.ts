// Device API settings, read at build time from .env.local (see README). Without them the app runs on simulated data.
const env: Partial<Record<string, string>> =
  (import.meta as { env?: Partial<Record<string, string>> }).env ?? {};

export const deviceId = env.VITE_DEVICE_ID || "1";
export const latestUrl = env.VITE_LATEST_URL || "";
export const historyUrl = env.VITE_HISTORY_URL || "";
export const demo = !latestUrl || !historyUrl;
