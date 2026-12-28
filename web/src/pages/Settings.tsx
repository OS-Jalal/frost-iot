import { useState } from "react";
import { request, useApi, selectedDevice, ApiError, type DeviceInfo, type Settings as Values, type User } from "../api";
import { DeviceList } from "../DeviceList";
import { HistoryImport } from "../HistoryImport";
import { Notifications } from "../Notifications";
import { PasswordForm } from "../PasswordForm";
import { useText } from "../text";
import { matches } from "../DevicePicker";

type Field = [key: string, type: "text" | "number" | "check" | "select", label?: string, options?: (string | number)[]];
const GENERAL: Field[] = [["name", "text"], ["place", "text"], ["low", "number", "lowLimit"], ["high", "number", "highLimit"],
  ["critical_margin", "number"], ["alert_delay", "number"], ["reminder", "number"], ["periodic_report", "check"], ["bale", "check"]];
const BEHAVIOUR: Field[] = [["duty_limit", "number"], ["no_cycle_minutes", "number"], ["jump_rise", "number"]];
const SENSOR: Field[] = [["channel", "select", "channel", ["a", "b", "c", "d", "e"]], ["divisor", "select", "divisor", [1, 10, 100, 1000]],
  ["running_w", "number"], ["idle_w", "number"], ["humidity", "check", "useHumidity"]];

function SettingsForm({ title, fields, values, admin, done }: { title: string; fields: Field[]; values: Values; admin: boolean; done: () => void }) {
  const { t, error } = useText();
  const [result, say] = useState("");
  return (
    <form className="panel form" onChange={() => say("")} onSubmit={async (e) => {
      e.preventDefault();
      const form = new FormData(e.currentTarget);
      const patch: Values = {};
      for (const [key, type, , options] of fields) {
        const raw = String(form.get(key) ?? "");
        patch[key] = type === "check" ? form.has(key) : type === "number" ? Number(raw)
          : type === "select" && typeof options![0] === "number" ? Number(raw) : raw;
      }
      try { await request("PUT", "settings", {}, patch); say("saved"); done(); }
      catch (x) { say((x as ApiError).code); }
    }}>
      <h2>{title}</h2>
      <fieldset disabled={!admin}>
        {fields.map(([key, type, label = key, options]) => (
          <label key={key} className={type === "check" ? "check" : ""}>
            {type === "check" ? <input type="checkbox" name={key} defaultChecked={!!values[key]} /> : null}
            <span>{t(label)}</span>
            {type === "select" ? (
              <select name={key} defaultValue={String(values[key])} dir="ltr">{options!.map((o) => <option key={o}>{o}</option>)}</select>
            ) : type !== "check" ? (
              <input name={key} type={type} step="any" required defaultValue={String(values[key])} />
            ) : null}
          </label>
        ))}
        {admin && <button className="primary">{t("save")}</button>}
      </fieldset>
      {result && <p role="status" className={result === "saved" ? "" : "problem"}>{result === "saved" ? t("saved") : error(result)}</p>}
    </form>
  );
}

function Users({devices}:{devices:DeviceInfo[]}) {
  const { t, error, lang } = useText();
  const { data, reload } = useApi<{ users: (User & {devices:string[]; source?:string})[] }>("users");
  const [problem, warn] = useState("");
  const [query, search] = useState(""), [open, expand] = useState(0);
  const run = async (work: () => Promise<unknown>) => {
    try { warn(""); await work(); reload(); return true; }
    catch (x) { warn((x as ApiError).code); return false; }
  };
  return (
    <section className="panel form">
      <h2>{t("users")}</h2>
      {(data?.users.length ?? 0) > 12 && <input type="search" value={query} onChange={(e) => search(e.target.value)}
        placeholder={lang === "fa" ? "جست‌وجوی کاربر" : "Find a user"} />}
      <ul className="users">
        {data?.users.filter((u) => u.username.toLowerCase().includes(query.trim().toLowerCase())).map((u) => (
          <li key={u.id}><bdi>{u.username}</bdi><span className="muted">{t(u.role)}{u.source==="hiva"?" · Hiva":""}</span>
            {u.role==="viewer" && u.source!=="hiva" && <details key={u.devices.join(",")} onToggle={(e) => { if (e.currentTarget.open) expand(u.id); }}>
              <summary>{t("devices")} ({u.devices.length})</summary>
              <form onSubmit={async e=>{
                e.preventDefault();
                const ids=new FormData(e.currentTarget).getAll("devices");
                const box=e.currentTarget.closest("details");
                if(await run(()=>request("PUT","users",{},{id:u.id,devices:ids}))) box?.removeAttribute("open");
              }}>
                {/* Hundreds of checkboxes per user would freeze the page, so only the open one has them. */}
                {open===u.id && devices.map(d=><label key={d.id} style={{display:"flex",alignItems:"center",gap:8}}>
                  <input style={{width:"auto"}} type="checkbox" name="devices" value={d.id} defaultChecked={u.devices.includes(d.id)}/>
                  {d.name} · {d.id}
                </label>)}
                <small>{lang==="fa"?"بدون انتخاب، کاربر به هیچ دستگاهی دسترسی ندارد.":"No selection means no access."}</small>
                <button className="primary">{t("save")}</button>
              </form>
            </details>}
            <button onClick={() => run(() => request("DELETE", "users", { id: u.id }))}>{t("remove")}</button></li>
        ))}
      </ul>
      <form onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        if (await run(() => request("POST", "users", {}, Object.fromEntries(new FormData(form))))) form.reset();
      }}>
        <label><span>{t("username")}</span><input name="username" required minLength={2} maxLength={32} dir="ltr" autoComplete="off" /></label>
        <label><span>{t("password")}</span><input name="password" type="password" required minLength={10} dir="ltr" autoComplete="new-password" /></label>
        <label><span>{t("role")}</span><select name="role"><option value="viewer">{t("viewer")}</option><option value="admin">{t("admin")}</option></select></label>
        <button className="primary">{t("addUser")}</button>
      </form>
      {problem && <p role="alert" className="problem">{error(problem)}</p>}
    </section>
  );
}

export default function Settings({ user, devices, devicesChanged }: { user: User; devices: DeviceInfo[]; devicesChanged: () => void }) {
  if(user.role!=="admin") return <div className="narrowPanel"><Notifications /><PasswordForm /></div>;
  return <AdminSettings user={user} devices={devices} devicesChanged={devicesChanged}/>;
}
function AdminSettings({ user, devices, devicesChanged }: { user: User; devices: DeviceInfo[]; devicesChanged: () => void }) {
  const { t, num, stamp } = useText();
  const settings = useApi<{ settings: Values }>("settings");
  const health = useApi<{ runs: { total: number; ok: number }; lastError: string | null; lastSample: number | null; samples: number; subscribers: number }>("health", {}, 30000).data;
  const admin = user.role === "admin";
  const [tab,choose]=useState("general");
  const values = settings.data?.settings;
  if (!values) return <p className="empty">{t("loading")}</p>;
  return (
    <>
      {!admin && <p className="banner">{t("viewerOnly")}</p>}
      <div className="groupTabs">
      {(["general","notifications","users","devices","system","account"] as const).map(k=>
        (!admin&&(k==="users"||k==="devices"))?null:<button key={k} aria-pressed={tab===k} onClick={()=>choose(k)}>{t(k)}</button>)}
      </div>
      <div className={tab==="general"?"columns":"narrowPanel"}>
        {tab==="general"&&<>
        <SettingsForm title={t("general")} fields={GENERAL} values={values} admin={admin} done={() => { settings.reload(); devicesChanged(); }} />
        <SettingsForm title={t("behaviour")} fields={BEHAVIOUR} values={values} admin={admin} done={settings.reload} />
        <SettingsForm title={t("sensor")} fields={SENSOR} values={values} admin={admin} done={settings.reload} />
        <HistoryImport key={selectedDevice()} device={selectedDevice() || devices[0]?.id || ""} />
        </>}
        {tab==="notifications"&&<Notifications />}
        {tab==="devices"&&admin && <DeviceList devices={devices} changed={devicesChanged} />}
        {tab==="users"&&admin && <Users devices={devices} />}
        {tab==="account"&&<PasswordForm />}
        {tab==="system"&&<section className="panel">
          <h2>{t("system")}</h2>
          {health && (
            <dl className="facts">
              <div><dt>{t("cron")}</dt><dd dir="ltr">{num(health.runs.ok, 0)} / {num(health.runs.total, 0)}</dd></div>
              <div><dt>{t("lastSeen")}</dt><dd>{health.lastSample ? stamp(health.lastSample) : "—"}</dd></div>
              <div><dt>{t("stored")}</dt><dd>{num(health.samples, 0)}</dd></div>
              <div><dt>{t("subscribers")}</dt><dd>{num(health.subscribers, 0)}</dd></div>
              {health.lastError && <div><dt>{t("lastError")}</dt><dd dir="ltr">{health.lastError}</dd></div>}
            </dl>
          )}
        </section>}
      </div>
    </>
  );
}
