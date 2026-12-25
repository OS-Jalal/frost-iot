import { useEffect, useMemo, useState } from "react";
import { House, ChartSpline, Bell, FileText, Settings as Gear, Sun, Moon, LogOut } from "lucide-react";
import { request, selectDevice, type DeviceInfo, type User } from "./api";
import { dropPush, syncPush } from "./Notifications";
import { makeText, TextContext, type Lang } from "./text";
import Home from "./pages/Home";
import Charts from "./pages/Charts";
import Events from "./pages/Events";
import Reports from "./pages/Reports";
import Settings from "./pages/Settings";
import Login from "./pages/Login";

const PAGES = { home: House, charts: ChartSpline, events: Bell, reports: FileText, settings: Gear };
type Page = keyof typeof PAGES;
const pageFromHash = (): Page => (location.hash.slice(1) in PAGES ? (location.hash.slice(1) as Page) : "home");

function stored(key: string) { try { return localStorage.getItem(key); } catch { return null; } }
function keep(key: string, value: string) { try { localStorage.setItem(key, value); } catch { /* private mode */ } }

export default function App() {
  const [user, setUser] = useState<User | null>();
  const [page, setPage] = useState<Page>(pageFromHash);
  const [lang, setLang] = useState<Lang>(() => (stored("frost.lang") === "en" ? "en" : "fa"));
  const [dark, setDark] = useState(() => (stored("frost.theme") ?? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")) === "dark");
  const text = useMemo(() => makeText(lang), [lang]);
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [device, setDevice] = useState("");
  // Set during render so that pages mounted in this pass already request the right device.
  selectDevice(device);
  const loadDevices = () => request<{ devices: DeviceInfo[] }>("GET", "devices").then((r) => {
    setDevices(r.devices);
    setDevice((current) => (r.devices.slice(1).some((d) => d.id === current) ? current : ""));
  }, () => {});
  useEffect(() => { if (user) { void loadDevices(); syncPush().catch(() => {}); } }, [user]);

  useEffect(() => {
    request<{ user: User }>("GET", "me").then((r) => setUser(r.user), () => setUser(null));
    const logout = () => setUser(null);
    const hash = () => { setPage(pageFromHash()); scrollTo(0, 0); };
    addEventListener("frost:logout", logout);
    addEventListener("hashchange", hash);
    return () => { removeEventListener("frost:logout", logout); removeEventListener("hashchange", hash); };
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

  const go = (p: Page) => { location.hash = p; };
  const tools = (
    <>
      <button onClick={() => setLang(lang === "fa" ? "en" : "fa")}>{text.t("language")}</button>
      <button onClick={() => setDark(!dark)} aria-label={text.t("theme")} title={text.t("theme")}>{dark ? <Sun /> : <Moon />}</button>
    </>
  );
  return (
    <TextContext.Provider value={text}>
      {user === undefined ? <p className="empty">{text.t("loading")}</p> : user === null ? (
        <Login done={setUser} tools={tools} />
      ) : (
        <div className="shell">
          <nav>
            <a className="brand" href="#home"><img src="favicon.svg" alt="" width="34" height="34" /><span>{lang === "fa" ? "فراست" : "Frost"}</span></a>
            {(Object.keys(PAGES) as Page[]).map((p) => {
              const Icon = PAGES[p];
              return <a key={p} href={"#" + p} aria-current={p === page ? "page" : undefined}><Icon /><span>{text.t(p)}</span></a>;
            })}
          </nav>
          <div className="content">
            <header>
              <h2>{page === "home" ? "" : text.t(page)}</h2>
              {devices.length > 1 && (
                <select className="devicePick" aria-label={text.t("devices")} value={device || devices[0].id}
                  onChange={(e) => setDevice(e.target.value === devices[0].id ? "" : e.target.value)}>
                  {devices.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              )}
              {tools}
              <button aria-label={text.t("signOut")} title={text.t("signOut")}
                onClick={async () => { await dropPush().catch(() => {}); await request("POST", "logout").catch(() => {}); setUser(null); }}><LogOut /></button>
            </header>
            {/* Remounting on a device change drops everything that belonged to the previous one. */}
            <main key={device}>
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
