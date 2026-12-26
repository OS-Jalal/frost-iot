import { useEffect, useState } from "react";
import { request, ApiError, type DeviceInfo } from "./api";
import { useText } from "./text";

export function DeviceList({ devices, changed }: { devices: DeviceInfo[]; changed: () => void }) {
  const { t, error } = useText();
  const [problem, warn] = useState(""), [busy, spin] = useState(false);
  const [inventory, setInventory] = useState<string[]>([]);
  useEffect(()=>{request<{ids:string[]}>("GET","inventory").then(r=>setInventory(r.ids),()=>{});},[]);
  const run = async (work: () => Promise<unknown>) => {
    spin(true); warn("");
    try { await work(); changed(); return true; }
    catch (e) { warn((e as ApiError).code); return false; }
    finally { spin(false); }
  };
  return (
    <section className="panel form">
      <h2>{t("devices")}</h2>
      <ul className="users">
        {devices.map((d, i) => (
          <li key={d.id}><bdi>{d.name}</bdi><span className="muted">{d.id}</span>
            {i > 0 && <button disabled={busy} onClick={() => run(() => request("DELETE", "devices", { id: d.id }))}>{t("remove")}</button>}</li>
        ))}
      </ul>
      <form onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        if (await run(() => request("POST", "devices", {}, Object.fromEntries(new FormData(form))))) form.reset();
      }}>
        <label><span>{t("deviceId")}</span><datalist id="inventory">{inventory.map(id=><option key={id} value={id}/>)}</datalist><input list="inventory" name="id" required inputMode="numeric" pattern="\d{1,8}" dir="ltr" /></label>
        <button className="primary" disabled={busy}>{t("addDevice")}</button>
      </form>
      {problem && <p role="alert" className="problem">{error(problem)}</p>}
    </section>
  );
}
