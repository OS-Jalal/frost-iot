import { useEffect, useState } from "react";
import { request, ApiError } from "./api";
import { useText } from "./text";

const bytes = (base64url: string) =>
  Uint8Array.from(atob(base64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function subscription() {
  if (!supported()) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}
/** The server may have dropped or reassigned this browser's subscription, so register it again. */
export async function syncPush() {
  const current = await subscription();
  if (current) await request("POST", "push", {}, { endpoint: current.endpoint });
}
/** Called before signing out: the next user of this browser must not receive these alerts. */
export async function dropPush() {
  const current = await subscription();
  if (!current) return;
  await request("DELETE", "push", {}, { endpoint: current.endpoint });
  await current.unsubscribe();
}

export function Notifications() {
  const { t, error } = useText();
  const [on, set] = useState(false), [problem, warn] = useState(""), [busy, spin] = useState(false);
  useEffect(() => {
    if (supported())
      navigator.serviceWorker.getRegistration().then(async (r) => set(!!(await r?.pushManager.getSubscription())));
  }, []);
  const toggle = async () => {
    spin(true); warn("");
    try {
      const registration = await navigator.serviceWorker.register("sw.js");
      await navigator.serviceWorker.ready;
      const current = await registration.pushManager.getSubscription();
      if (on && current) {
        await request("DELETE", "push", {}, { endpoint: current.endpoint });
        await current.unsubscribe();
        set(false);
      } else {
        if ((await Notification.requestPermission()) !== "granted") return warn("denied");
        const { key } = await request<{ key: string }>("GET", "push");
        const subscription = current ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) }));
        await request("POST", "push", {}, { endpoint: subscription.endpoint });
        set(true);
      }
    } catch (e) {
      warn(e instanceof ApiError ? e.code : "pushFailed");
    } finally {
      spin(false);
    }
  };
  return (
    <section className="panel form">
      <h2>{t("notifications")}</h2>
      {supported() ? (
        <button className={on ? "" : "primary"} disabled={busy} onClick={toggle}>{t(on ? "pushOff" : "pushOn")}</button>
      ) : <p className="muted">{t("pushUnsupported")}</p>}
      <p className="hint">{t("pushNote")}</p>
      {problem && <p role="alert" className="problem">{problem === "denied" || problem === "pushFailed" ? t(problem) : error(problem)}</p>}
    </section>
  );
}
