import { useEffect, useMemo, useRef, useState } from "react";
import { Box, House, ChartSpline, Bell, FileText, Settings as Gear, Sun, Moon, LogOut } from "lucide-react";
import { request, selectDevice, forgetDevicePrefs, ApiError, type DeviceInfo, type User } from "./api";
import { dropPush, syncPush } from "./Notifications";
import { makeText, TextContext, type Lang } from "./text";
import Home from "./pages/Home";
import Charts from "./pages/Charts";
import Events from "./pages/Events";
import Reports from "./pages/Reports";
import Settings from "./pages/Settings";
import Login from "./pages/Login";
import { DevicePicker } from "./DevicePicker";

const PAGES = { liquid: Box, home: House, charts: ChartSpline, events: Bell, reports: FileText, settings: Gear };
type Page = keyof typeof PAGES;
const pageFromHash = (): Page => (location.hash.slice(1) in PAGES ? (location.hash.slice(1) as Page) : "liquid");

function stored(key: string) { try { return localStorage.getItem(key); } catch { return null; } }
function keep(key: string, value: string) { try { localStorage.setItem(key, value); } catch { /* private mode */ } }

export default function App() {
  const [user, setUser] = useState<User | null>();
  const [page, setPage] = useState<Page>(pageFromHash);
  const [lang, setLang] = useState<Lang>(() => (stored("frost.lang") === "en" ? "en" : "fa"));
  const [dark, setDark] = useState(() => (stored("frost.theme") ?? "dark") === "dark");
  const text = useMemo(() => makeText(lang), [lang]);
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [loadedFor,loaded]=useState<number>();
  const [device, setDevice] = useState("");
  // "" means the first allowed device; always resolve it so a changed first device never keeps old data.
  const effective = device || devices[0]?.id || "";
  // Set during render so that pages mounted in this pass already request the right device.
  selectDevice(effective);
  // Identifies the signed-in account and role; everything account bound is rebuilt when it changes.
  const session = user ? user.id + ":" + user.role : "";
  const ticket = useRef(0);
  const known = useRef<DeviceInfo[]>([]);
  const loadDevices = () => {
    const mine = user?.id;
    if (mine === undefined) return Promise.resolve();
    const mark = ++ticket.current;
    return request<{ devices: DeviceInfo[] }>("GET", "devices").then((r) => {
      if (mark !== ticket.current) return; // an older answer, possibly for another account
      if (mine !== undefined) for (const old of known.current) if (!r.devices.some((d) => d.id === old.id)) forgetDevicePrefs(mine, old.id);
      known.current = r.devices;
      loaded(mine);
      setDevices(r.devices);
      setDevice((current) => (r.devices.slice(1).some((d) => d.id === current) ? current : ""));
    }, () => {
      if (mark !== ticket.current) return;
      // A failed background refresh keeps what is shown; only the first load may end empty.
      if (known.current.length === 0) { setDevices([]); loaded(mine); }
    });
  };
  const refresh = useRef(loadDevices);
  refresh.current = loadDevices;
  useEffect(() => {
    // Another account, a role change or a sign-out: nothing from the previous one may stay.
    ticket.current++;
    known.current = [];
    loaded(undefined); setDevices([]); setDevice("");
  }, [session]);
  useEffect(() => { if (user) { void loadDevices(); syncPush().catch(() => {}); } }, [session]);

  useEffect(() => {
    // The cookie is shared by all tabs, so another tab can sign in as someone else or sign out.
    const check = () => request<{ user: User }>("GET", "me").then(
      (r) => setUser((cur) => (cur && cur.id === r.user.id && cur.role === r.user.role && cur.username === r.user.username ? cur : r.user)),
      (e) => { if (e instanceof ApiError && e.status === 401) setUser(null); });
    void check();
    const logout = () => setUser(null);
    const hash = () => { setPage(pageFromHash()); scrollTo(0, 0); };
    const again = () => { if (!document.hidden) { void check(); void refresh.current(); } };
    const storage = (e: StorageEvent) => { if (e.key === "frost.session") again(); };
    const revoked = () => { void refresh.current(); };
    const timer = setInterval(again, 30000);
    addEventListener("frost:logout", logout);
    addEventListener("frost:revoked", revoked);
    addEventListener("hashchange", hash);
    addEventListener("focus", again);
    addEventListener("storage", storage);
    document.addEventListener("visibilitychange", again);
    return () => {
      clearInterval(timer);
      removeEventListener("frost:logout", logout);
      removeEventListener("frost:revoked", revoked);
      removeEventListener("hashchange", hash);
      removeEventListener("focus", again);
      removeEventListener("storage", storage);
      document.removeEventListener("visibilitychange", again);
    };
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "fa" ? "rtl" : "ltr";
    keep("frost.lang", lang);
  }, [lang]);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    keep("frost.theme", dark ? "dark" : "light");
  }, [dark]);

  useEffect(()=>{
    function receive(e:MessageEvent){
      if(e.origin!==location.origin || e.source!==document.querySelector("iframe")?.contentWindow)return;
      if(e.data==="expired") setUser(null);
      if(e.data==="revoked") refresh.current();
      if(e.data==="settings") location.hash="settings";
      if(e.data==="language")setLang(prev=>prev==="fa"?"en":"fa");
      if(e.data==="theme")setDark(prev=>!prev);
    }
    window.addEventListener("message",receive);
    return ()=>window.removeEventListener("message",receive);
  },[]);
  const go = (p: Page) => { location.hash = p; };
  // Tells the other tabs that the account of this browser changed.
  const announce = () => keep("frost.session", String(Date.now()));
  const leave = async () => { await dropPush().catch(() => {}); await request("POST", "logout").catch(() => {}); announce(); setUser(null); };
  // "" keeps following the first allowed device.
  const pick = (id: string) => setDevice(id === devices[0]?.id ? "" : id);
  const tools = (
    <>
      <button onClick={() => setLang(lang === "fa" ? "en" : "fa")}>{text.t("language")}</button>
      <button onClick={() => setDark(!dark)} aria-label={text.t("theme")} title={text.t("theme")}>{dark ? <Sun /> : <Moon />}</button>
    </>
  );
  return (
    <TextContext.Provider value={text}>
      {user === undefined ? <p className="empty">{text.t("loading")}</p> : user === null ? (
        <Login done={(u) => { announce(); setUser(u); }} tools={tools} />
      ) : loadedFor!==user.id ? <p className="empty">{text.t("loading")}</p> : !devices.length ? (
        <section className="panel form"><p>{lang==="fa"?"دستگاهی در دسترس نیست. از مدیر بخواهید دسترسی شما را بررسی کند.":"No accessible device. Contact your administrator."}</p>
          <button onClick={loadDevices}>{lang==="fa"?"بررسی دوباره":"Refresh"}</button>
          <button onClick={leave}>{text.t("signOut")}</button>
        </section>
      ) : page==="liquid" ? (
        <>
          <iframe key={session + ":" + effective} title="Frost Liquid Glass" className={devices.length > 1 ? "liquidFrame withPicker" : "liquidFrame"} src={"./liquid/"+(lang==="en"?"en":"index")+".html?device="+encodeURIComponent(effective)+"&account="+user.id+"&mode="+user.role} />
          {devices.length > 1 && <DevicePicker devices={devices} value={effective} pick={pick} floating />}
        </>
      ) : (
        <div className="shell">
          <nav>
            <a className="brand" href="#liquid"><img src="favicon.svg" alt="" width="34" height="34" /><span>{lang === "fa" ? "فراست" : "Frost"}</span></a>
            {(Object.keys(PAGES) as Page[]).map((p) => {
              const Icon = PAGES[p];
              return <a key={p} href={"#" + p} aria-current={p === page ? "page" : undefined}><Icon /><span>{p==="liquid"?(lang==="fa"?"یخچال سه‌بعدی":"3D fridge"):text.t(p)}</span></a>;
            })}
          </nav>
          <div className="content">
            <header>
              <h2>{page === "home" ? "" : text.t(page)}</h2>
              {devices.length > 1 && <DevicePicker devices={devices} value={effective} pick={pick} />}
              {tools}
              <button aria-label={text.t("signOut")} title={text.t("signOut")}
                onClick={leave}><LogOut /></button>
            </header>
            {/* Remounting on a device change drops everything that belonged to the previous one. */}
            <main key={session + ":" + effective}>
              {page === "home" && <Home openEvents={() => go("events")} />}
              {page === "charts" && <Charts />}
              {page === "events" && <Events />}
              {page === "reports" && <Reports />}
              {page === "settings" && <Settings user={user} devices={devices} devicesChanged={loadDevices} />}
            </main>
          </div>
        </div>
      )}
    </TextContext.Provider>
  );
}
