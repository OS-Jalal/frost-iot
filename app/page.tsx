"use client";
import { useEffect, useState, useRef } from "react";
import {
  LayoutDashboard,
  Refrigerator,
  Box,
  Bell,
  ChartColumn,
  Settings,
  ChevronDown,
  ChevronLeft,
  MonitorSmartphone,
  PanelRight,
  CalendarDays,
  Clock3,
  Sun,
  Moon,
  RefreshCw,
  Download,
  Thermometer,
  Droplets,
  Fan,
  Zap,
  Plus,
  Search,
  X,
  FileText,
  FileSpreadsheet,
  TriangleAlert,
  CircleHelp,
  Database,
  SquarePen,
  Printer,
  ChartSpline,
  RadioTower,
  House,
} from "lucide-react";
import { Chart, Twin, Spark, Period } from "./charts";
import {
  type Device,
  type Point,
  type Feed,
  hour,
  fa,
  num,
  date,
  clock,
  stamp,
  status,
  stats,
  download,
} from "./data";
import { Hourly } from "./hourly";
import { TwinDetail, Viewer } from "./model";

import { deviceFor, deviceId, defaults, consumption, type Setup } from "./fridge";
import { useHiva } from "./useHiva";
import { Energy, Calibration, Tracker } from "./power";
import {
  MonitorLine,
  Probes,
  DayPanel,
  InstallApp,
  Events,
  CycleSummary,
} from "./monitor";
import { Analysis } from "./analysis";
import { Doors } from "./doors";
import * as latin from "./latin";
const sections:Record<number,string[]> = {
1:["مصرف برق","ساعتی"],2:["مدل سه‌بعدی","کمپرسور","مصرف برق"],
4:["دما","کمپرسور","مصرف برق","ساعتی","رویدادها","خوانش‌ها"],
5:["عمومی","کالیبراسیون"],7:["نمودار دما","پایش روزانه","مصرف برق","باز شدن در"],
8:["حسگرها","وضعیت اتصال"]
};
const nav = [
  ["داشبورد", LayoutDashboard],
  ["مصرف برق", Zap],
  ["دوقلوی دیجیتال", Box],
  ["هشدارها", Bell],
  ["گزارش‌ها", ChartColumn],
  ["تنظیمات", Settings],
  ["راهنما", CircleHelp],
  ["تحلیل دما", ChartSpline],
  ["سلامت دستگاه", RadioTower],
  ["نمای ساده", House],
] as const;
const labels = {
  offline: "آفلاین",
  warning: "هشدار",
  ok: "آنلاین",
  loading: "اتصال…",
};
function Badge({ code }: { code: keyof typeof labels }) {
  return (
    <span className={"badge " + code}>
      <i />
      {labels[code]}
    </span>
  );
}
function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="dialogBody">
        <div className="panelTitle">
          <h2>{title}</h2>
          <button className="icon" aria-label="بستن" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
function Editor({ dev, save }: { dev: Device; save: (d: Device) => void }) {
  const [error, setError] = useState("");
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const name = String(f.get("name")).trim(),
          place = String(f.get("place")).trim(),
          high = Number(f.get("high")),
          low = f.get("low") === "" ? null : Number(f.get("low"));
        if (!name || !place) return setError("نام و محل نصب را وارد کنید.");
        if (low != null && low >= high)
          return setError("حد پایین باید کمتر از حد بالا باشد.");
        save({ ...dev, name, place, low, high });
      }}
    >
      <label>
        نام دستگاه
        <input required maxLength={45} name="name" defaultValue={dev?.name} />
      </label>
      <label>
        محل نصب
        <input required name="place" maxLength={50} defaultValue={dev?.place} />
      </label>
      <div className="pair">
        <label>
          حد پایین (°C)
          <input
            type="number"
            step="any"
            name="low"
            placeholder="بدون محدودیت"
            defaultValue={dev?.low ?? ""}
          />
        </label>
        <label>
          حد بالا (°C)
          <input
            required
            type="number"
            step="any"
            name="high"
            defaultValue={dev?.high ?? 8}
          />
        </label>
      </div>
      <p>دستگاه {dev.id} · Hiva</p>
      {error && <p role="alert">{error}</p>}
      <button className="primary">ذخیره دستگاه</button>
    </form>
  );
}
const embedded=typeof window!=="undefined"&&window.parent!==window;
const contextParams=new URLSearchParams(typeof window==="undefined"?"":location.search);
const viewer=embedded&&contextParams.get("mode")!=="admin";
// Preferences never cross accounts: the shell passes the signed-in account id for every role.
const accountPart=/^\d{1,9}$/.test(contextParams.get("account")??"")?contextParams.get("account"):"none";
const prefsKey=embedded?(viewer?"viewer-":"liquid-")+accountPart+"-"+deviceId():"frost-"+deviceId();
function management(){
  return embedded?<button className="langSwitch manageGlass" aria-label={document.documentElement.lang==="en"?"Settings":"تنظیمات"} title={document.documentElement.lang==="en"?"Settings":"تنظیمات"} onClick={()=>parent.postMessage("settings",location.origin)}><Settings size={19}/></button>:null;
}
export default function Page() {
  const [now, tick] = useState(0),
    [page, go] = useState(9),
    [dev, update] = useState<Device>(() => deviceFor(deviceId())),
    [cfg, configure] = useState<Setup>(defaults),
    [range, setRange] = useState(24),
    [popup, show] = useState("");
  const [dark, theme] = useState(true),
    [menu, toggle] = useState(false),
    [collapse, fold] = useState(false),
    [refresh, request] = useState(0),
    [rate, interval] = useState(10),
    [name, rename] = useState("علی اصغر جلالیه"),
    [ack, accept] = useState<string[]>([]),
    [message, notify] = useState("");
  const ready = !!now;
  const { data, busy, end } = useHiva(dev, cfg, ready, rate, refresh);
  const { last, current: p, code, reason } = status(dev, data, now);
  const power = data?.power ?? [];
  const excel = () => {
    const query = new URLSearchParams({
      r:"export", format:"xlsx",
      device:deviceId(),
      from:String(Math.floor((end-hour*range)/1000)), to:String(Math.floor(end/1000))
    });
    const link = document.createElement("a");
    link.href = "../api.php?" + query;
    link.download = "frost.xlsx";
    link.click();
  };
  const daily = consumption(power, end - hour * 24, end);
  const points = (data?.samples ?? []).filter(
    (s) => s.ts >= end - range * hour && s.ts <= end,
  );
  const day = (data?.samples ?? []).filter(
      (s) => s.ts >= end - 24 * hour && s.ts <= end,
    ),
    s = stats(day, end);
  const close = () => show("");
  const [part,setPart]=useState(0);
  const navigate = (n: number, section=0) => {
    
    if(viewer&&n===5){parent.postMessage("settings",location.origin);return;}
    setPart(section);
    go(n);
    close();
    toggle(false);
    window.scrollTo(0, 0);
  };
  // Viewers cannot change thresholds; the server refuses it too, this keeps the dialog from opening.
  const openEdit = (_d: Device) => { if (!viewer) show("edit"); };
  useEffect(() => {
    try {
      const a = JSON.parse(localStorage.getItem(prefsKey) || "null");
      if (a) {
        if (a.dev?.id === deviceId())
          update({
            ...deviceFor(deviceId()),
            name: ["\u06cc\u062e\u0686\u0627\u0644\u0020\u0622\u0632\u0645\u0627\u06cc\u0634\u06af\u0627\u0647","Lab refrigerator"].includes(a.dev.name)?deviceFor(deviceId()).name:a.dev.name,
            place: a.dev.place,
            high: a.dev.high,
            low: a.dev.low,
          });
        if(a.cfg)configure({...defaults,...a.cfg,...(a.cfg.mode==="auto"||a.cfg.mode==="none"&&!a.v2?{mode:"auto",running:180,idle:8}:{})});
        theme(a.dark ?? true);
        interval([5, 10, 15, 30, 60, 120].includes(a.rate) ? a.rate : 10);
        rename(!a.name||!a.v3||["\u0639\u0644\u06cc\u0020\u0627\u0635\u063a\u0631\u0020\u062c\u0644\u0627\u0644\u06cc\u0647","Ali Asghar Jalalieh"].includes(a.name)?"علی اصغر جلالیه":a.name);
        accept(a.ack || []);
      }
    } catch {}
    if(embedded){
      if(viewer) {
        rename("بیننده");
        fetch("../api.php?r=me",{cache:"no-store"}).then(r=>r.json() as Promise<{user?:{username:string}}>).then(d=>{if(d.user)rename(d.user.username)}).catch(()=>{});
      }
      theme(localStorage.getItem("frost.theme")!=="light");
      fetch("../api.php?r=settings&device="+encodeURIComponent(deviceId()),{cache:"no-store"}).then(async r=>await r.json() as {settings:{name:string;place:string;low:number;high:number;channel:string;divisor:number;humidity:boolean;running_w:number;idle_w:number}}).then(({settings:s})=>{
        if(!s)return;
        update(d=>({...d,name:s.name,place:s.place,low:s.low,high:s.high}));
        configure(c=>({...c,probe:(/^[a-e]$/.test(s.channel)?s.channel.toUpperCase():"C") as typeof c.probe,divisor:s.divisor,humidity:s.humidity,running:s.running_w,idle:s.idle_w}));
      }).catch(()=>{});
    }
    const time = Date.now();
    tick(time);

    const t = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (ready)
      try {
        localStorage.setItem(
          prefsKey,
          JSON.stringify({v2:true, v3:true, dev, cfg, dark, rate, name, ack }),
        );
      } catch {
        notify("ذخیره در مرورگر ممکن نشد.");
      }
  }, [dev, cfg, dark, rate, name, ack, ready]);
  useEffect(() => {
    if (message) {
      const t = setTimeout(() => notify(""), 3200);
      return () => clearTimeout(t);
    }
  }, [message]);
  const alerts =
    code === "warning" || code === "offline"
      ? [
          {
            d: dev,
            reason,
            code,
            last,
            key: dev.id + reason + (last?.ts ?? ""),
          },
        ]
      : [];
  const count = alerts.filter((a) => !ack.includes(a.key)).length;
  const report = () => show("report");
  const syncNow = () => {
    request(refresh + 1);
  };
  const editButton = (d: Device) => viewer ? <></> : (
    <button
      className="icon"
      aria-label={"ویرایش " + d.name}
      title="ویرایش و تنظیم آستانه"
      onClick={() => openEdit(d)}
    >
      <SquarePen size={17} />
    </button>
  );
  const cards = [
    {
      title: "دمای لحظه‌ای",
      icon: Thermometer,
      value: num(p?.t),
      unit: "°C",
      color: "blue",
      values: day
        .slice(-65)
        .filter((_, i) => i % 3 === 0)
        .map((a) => a.t),
      note: "میانگین روزانه " + num(s.avg) + "°",
    },
    {
      title: "رطوبت نسبی",
      icon: Droplets,
      value: num(p?.rh, 0),
      unit: "٪",
      color: "aqua",
      values: day
        .slice(-101)
        .filter((a, i) => a.rh != null && i % 4 === 0)
        .map((a) => a.rh!),
      note: p?.rh == null ? "بدون داده" : "رطوبت داخل کابین",
    },
    {
      title: "وضعیت کمپرسور",
      icon: Fan,
      value: p?.on == null ? "—" : p.on ? "روشن" : "خاموش",
      unit: "",
      color: "purple",
      values: day
        .slice(-64)
        .filter((a) => a.on != null)
        .map((a) => Number(a.on)),
      note: s.known ? "کارکرد " + num(s.duty, 0) + "٪ در روز" : "بدون داده",
    },
    {
      title: "مصرف انرژی",
      icon: Zap,
      value: num(daily.kwh, 3),
      unit: "kWh",
      color: "orange",
      values: day
        .slice(-126)
        .filter((a, i) => a.kw != null && i % 5 === 0)
        .map((a) => a.kw!),
      note: "در ۲۴ ساعت گذشته",
    },
  ];
  const simple = page === 9;
  const [syncNote, setSyncNote] = useState(false);
  useEffect(() => {
    if (!syncNote || busy) return;
    const id = setTimeout(() => setSyncNote(false), 3200);
    return () => clearTimeout(id);
  }, [busy, syncNote]);
  const values = [
    {
      ...cards[0],
      value: num(p?.t, 2),
      note: last ? (p ? "ثبت " : "آخرین ثبت ") + stamp(last.ts) : reason,
    },
    {
      ...cards[1],
      icon: Thermometer,
      title: "میانگین روز",
      value: num(s.avg, 2),
      unit: "°C",
      note: fa(day.length) + " خوانش در ۲۴ ساعت",
      values: day.filter((_, i) => i % 20 === 0).map((v) => v.t),
    },
    { ...cards[2], title: "کمپرسور تخمینی" },
    {
      ...cards[3],
      title: (cfg.mode==="auto"||cfg.mode==="estimate") ? "مصرف تخمینی" : "مصرف برق",
      note:
        cfg.mode === "none"
          ? "نیاز به تنظیم توان"
          : num(daily.ms / hour) + " ساعت از ۲۴ ساعت",
    },
  ];
  const electricity = (h: number) => (
    <Energy
      samples={data?.samples ?? []}
      power={power}
      end={end}
      range={h}
      cfg={cfg}
      live={p}
      setup={() => navigate(5,1)}
    />
  );
  if (!ready)
    return (
      <div className="loading">
        <img src="/favicon.svg" width="52" alt="فراست" />
      </div>
    );
  return (
    <div
      className={`app ${dark ? "dark" : ""} ${menu ? "opened" : ""} ${collapse ? "collapsed" : ""}`}
    >
      {menu && (
        <button
          className="shade"
          aria-label="بستن منو"
          onClick={() => toggle(false)}
        />
      )}
      {simple ? (
        <section className="showroom">
          <div className="showHeader">
            <div className="wordmark">
              <img width={47} src="/favicon.svg" alt="" />
              <div>
                فراست<em dir="ltr">FROST IoT</em>
              </div>
            </div>
            <div className="glassTools">{management()}<button className="langSwitch" onClick={()=>embedded?parent.postMessage("language",location.origin):location.assign(document.documentElement.lang==="en"?"./index.html":"./en.html")}>{typeof document!=="undefined"&&document.documentElement.lang==="en"?"فارسی":"EN"}</button>
              <button
                className="glass round"
                title="تغییر پوسته"
                aria-label="تغییر پوسته"
                onClick={() => {theme(!dark);if(embedded)parent.postMessage("theme",location.origin)}}
              >
                {dark ? <Sun /> : <Moon />}
              </button>
              <button className="glass" onClick={() => navigate(0)}>
                <LayoutDashboard />
                داشبورد
              </button>
            </div>
          </div>
          <div className="showGrid">
            <div className="showInfo">
              <div className="showStatus" data-state={code}>
                <i />
                {code === "offline"
                  ? data?.error
                    ? "خطای ارتباط"
                    : reason
                  : code === "ok"
                    ? "حسگر آنلاین"
                    : code === "warning"
                      ? reason
                      : "در حال دریافت…"}
              </div>
              <h1>
                <span>{dev.name}</span>
              </h1>
              <div className="showMeasure" aria-live="polite">
                {p ? (
                  <>
                    <div className="showValue" dir="ltr">
                      {latin.num(p.t, 2)}
                      <span>°C</span>
                    </div>
                    <div className="showStamp">
                      <Thermometer />
                      دمای کابین
                      <i />
                      <bdi>{stamp(p.ts)}</bdi>
                    </div>
                  </>
                ) : (
                  <div className="paused">
                    <strong>
                      {!data ? "در حال دریافت دما…" : "دمای زنده در دسترس نیست"}
                    </strong>
                    {last && (
                      <small>
                        آخرین ثبت <bdi dir="ltr">{num(last.t, 2)} °C</bdi> ·{" "}
                        {stamp(last.ts)}
                      </small>
                    )}
                  </div>
                )}
              </div>
{daily.kwh!=null&&<div className="homeEnergy"><Zap/>{cfg.mode==="auto"||cfg.mode==="estimate"?"برق تخمینی":"برق"} · <bdi dir="ltr">{num(daily.kwh,3)} kWh</bdi><small>{num(daily.ms/hour)} ساعت از ۲۴ ساعت</small></div>}
              <div className="glassTools showCTA">
                <button className="glass featured" onClick={() => navigate(2)}>
                  <ChartSpline />
                  جزئیات پایش
                </button>
                <button
                  className={"glass round " + (busy ? "spin" : "")}
                  onClick={() => {
                    syncNow();
                    setSyncNote(true);
                  }}
                  aria-label="به‌روزرسانی"
                  title="به‌روزرسانی"
                  disabled={busy}
                >
                  <RefreshCw />
                </button>
                {syncNote && !busy && (
                  <span className="refreshResult" role="status">
                    {data?.error
                      ? "ارتباط با سرور برقرار نشد"
                      : !p
                        ? "هنوز داده‌ی تازه‌ای نرسیده"
                        : "آخرین بررسی " + clock(end)}
                  </span>
                )}
              </div>
            </div>
            <Viewer
              key={dev.id}
              dev={dev}
              p={p}
              archive={last}
              stale={!p && !!last}
              history={false}
              simple
            />
          </div>
        </section>
      ) : (
        <>
          <aside>
            <button className="brand" onClick={() => navigate(9)}>
              <img src="/favicon.svg" width={44} alt="" />
              <span>
                فراست<em>FROST IoT</em>
              </span>
            </button>
            <nav>
              {[[9,0,2],[7,1,8,3],[4,5,6]].map((group,j)=><div className="navGroup" key={j}><span>{["نمای کلی","پایش",viewer?"گزارش‌ها":"مدیریت"][j]}</span>{group.filter(i=>!viewer||i!==5).map((i) => {
                const [title, Icon] = nav[i];
                return (
                  <button
                    aria-current={page===i?"page":undefined} title={title}
                    key={title}
                    className={page === i ? "active" : ""}
                    onClick={() => navigate(i)}
                  >
                    <Icon />
                    <span>{title}</span>
                    {i === 3 && count > 0 && <b>{fa(count)}</b>}
                  </button>
                );
              })}
              </div>)}
            </nav>
            <div className="sideEnd">
              {embedded&&<button className="langSwitch" onClick={()=>parent.postMessage("settings",location.origin)}><Settings size={17}/>{!collapse&&(document.documentElement.lang==="en"?"Account & alerts":"حساب و اعلان‌ها")}</button>}
              <InstallApp />
              <button className="profile" onClick={() => navigate(5)}>
                <strong>
                  {name
                    .split(" ")
                    .map((w) => w[0])
                    .slice(0, 2)
                    .join("‌")}
                </strong>
                <span>
                  {name}
                  <em>{viewer?"بیننده":"مدیر سیستم"}</em>
                </span>
                <ChevronLeft size={17} />
              </button>
            </div>
          </aside>
          <div className="body">
            <header>
              <div className="headerStart">
                <button
                  className="icon"
                  aria-label="منو"
                  onClick={() =>
                    window.innerWidth <= 1000 ? toggle(!menu) : fold(!collapse)
                  }
                >
                  <PanelRight />
                </button>
                <u />
                <span className="selector">
                  <Refrigerator size={21} />
                  {dev.name}
                </span>
                <Badge code={code} />
              </div>
              <div className="headerTools">{management()}<button className="langSwitch" onClick={()=>embedded?parent.postMessage("language",location.origin):location.assign(document.documentElement.lang==="en"?"./index.html":"./en.html")}>{typeof document!=="undefined"&&document.documentElement.lang==="en"?"فارسی":"EN"}</button>
                <span>
                  <CalendarDays />
                  <bdi dir="rtl">{date(now)}</bdi>
                </span>
                <span>
                  <Clock3 />
                  {clock(now)}
                </span>
                <u />
                <button
                  className="icon"
                  title="تغییر پوسته"
                  aria-label="تغییر پوسته"
                  onClick={() => {theme(!dark);if(embedded)parent.postMessage("theme",location.origin)}}
                >
                  {dark ? <Sun /> : <Moon />}
                </button>
                <button
                  className="icon notice"
                  aria-label="اعلان‌ها"
                  onClick={() => navigate(3)}
                >
                  <Bell />
                  {count > 0 && <i />}
                </button>
              </div>
            </header>
            <main>
              <div className="headline">
                <div>
                  <h1>{page === 0 ? "داشبورد پایش" : nav[page][0]}</h1>
                </div>
                {![5, 6].includes(page) && (
                  <div className="actions">
                    <span>
                      آخرین بررسی <bdi>{page===7||(page===2&&part===1)?latin.clock(end):clock(end)}</bdi>
                    </span>
                    <button
                      aria-label="به‌روزرسانی"
                      className={"square " + (busy ? "spin" : "")}
                      onClick={syncNow}
                    >
                      <RefreshCw />
                    </button>
                    <button className="primary" onClick={report}>
                      <Download />
                      دریافت گزارش
                    </button>
                  </div>
                )}
              </div>
              {sections[page] && <div className="subglass" role="group" aria-label={nav[page][0]}>{sections[page].map((t,j)=><button key={t} aria-pressed={part===j} onClick={()=>setPart(j)}>{t}</button>)}</div>}
              {page===8 && part===0 && (
                <MonitorLine
                  {...{ data, p, now, reason, busy, rate, end }}
                  edit={editButton(dev)}
                  tracker={() => navigate(8,1)}
                />
              )}
              {page === 0 && (
                <>
                  <div className="cards">
                    {values.map(
                      (
                        { title, icon: Icon, color, value, unit, values, note },
                        i,
                      ) => (
                        <section className={"panel kpi " + color} key={title} role="button" tabIndex={0} onClick={()=>navigate([7,7,2,1][i],[0,1,1,0][i])} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();e.currentTarget.click()}}}>
                          <div className="cardLabel">
                            <i>
                              <Icon />
                            </i>
                            {title}
                          </div>
                          <div className="number" dir="ltr">
                            {value}
                            <small>{unit}</small>
                          </div>
                          <div className="small">{note}</div>
                          
                        </section>
                      ),
                    )}
                  </div>
                  <div className="mainGrid">
                    <Chart faults={data?.faults} {...{ points, dev, end, range, set: setRange }} />
                    <Twin p={p} open={() => navigate(2)} />
                  </div>
                </>
              )}
              {page === 7 && part===1 && <DayPanel faults={data?.faults} {...{ day, end, dev, p }} />}
              
              {page === 1 && (
                <>
                  <Period range={range} set={setRange} english={part===0} />
                  {part===0 ? electricity(range) : <Hourly {...{ points, end, dev, range, power }} />}
                </>
              )}

              {page === 2 && part===0 && (
                <TwinDetail
                  key={dev.id}
                  {...{ dev, p, day, end, last, guard: data?.guard, faults: data?.faults }}
                />
              )}
              {page === 2 && part===1 && (
                <CycleSummary
                  points={day}
                  end={end}
                  range={24}
                  estimated={!!data?.estimated}
                  live={p}
                />
              )}
              {page===7 && part===0 && (
                <Analysis
                  feed={data}
                  end={end}
                  dev={dev}

                />
              )}
              {page===7 && part===3 && <Doors end={end} />}
              {page===2 && part===2 && electricity(24)}
              {page===7 && part===2 && <><Period range={range} set={setRange} english/>{electricity(range)}</>}
              {page === 8 && part===1 && <Tracker data={data} end={end} reason={reason} />}
              {page===8 && part===0 && (
                <Probes {...{ data, now }} graph={() => navigate(7)} />
              )}
              {page === 3 && (
                <section className="panel content">
                  <div className="panelTitle">
                    <h2>
                      <Bell />
                      هشدارهای فعال
                    </h2>
                    <button
                      className="textBtn"
                      disabled={!count}
                      onClick={() => accept(alerts.map((a) => a.key))}
                    >
                      تأیید همه
                    </button>
                  </div>
                  {alerts.map((a) => (
                    <div key={a.d.id} className="alertRow">
                      <TriangleAlert />
                      <button onClick={() => navigate(2)}>
                        {a.d.name}
                        <em>
                          {a.reason} ·{" "}
                          {a.last
                            ? num(a.last.t, 2) + "°C · " + stamp(a.last.ts)
                            : "بدون ثبت"}
                        </em>
                      </button>
                      {ack.includes(a.key) ? (
                        <small>تأیید شد</small>
                      ) : (
                        <button
                          className="secondary"
                          onClick={() => accept([...ack, a.key])}
                        >
                          تأیید
                        </button>
                      )}
                    </div>
                  ))}
                  {!alerts.length && (
                    <p className="blank">هشدار فعالی وجود ندارد.</p>
                  )}
                  <p>
                    با تأیید هشدار، نشان اعلان حذف می‌شود. وضعیت دستگاه تا زمان
                    دریافت داده‌ی عادی تغییر نمی‌کند.
                  </p>
                </section>
              )}
              {page === 4 && (
                <>
                  <div className="printTitle">
                    <h2>
                      {dev.name} · {dev.place}
                    </h2>
                    <p>
                      {stamp(end - hour * range)} تا {stamp(end)} به وقت تهران ·{" "}
                      {fa(points.length)} نمونه · کارکرد کمپرسور{" "}
                      {num(stats(points, end).duty)}٪{" "}
                      {data?.estimated && " (تخمینی)"} · {reason} · حدود
                      تنظیم‌شده {num(dev.low)} تا {num(dev.high)} درجه
                    </p>
                  </div>
                  {part!==0 && <div className="reportPeriod"><Period range={range} set={setRange}/></div>}<div className={part===0?"paper":"paper paperHidden"}><Chart faults={data?.faults} {...{ points, dev, end, range, set: setRange }} />
                  </div><div className={part===1?"paper":"paper paperHidden"}><CycleSummary
                    {...{ points, end, range }}
                    estimated={!!data?.estimated}
                    live={p}
                  />
                  </div><div className={part===2?"paper":"paper paperHidden"}>{electricity(range)}
                  </div><div className={part===3?"paper":"paper paperHidden"}><Hourly {...{ points, end, dev, range, power }} />
                  </div><div className={part===4?"paper":"paper paperHidden"}><Events {...{ points, end }} estimated={!!data?.estimated} />
                  </div><div className={part===5?"paper":"paper paperHidden"}><section className="panel devices">
                    <div className="panelTitle">
                      <h2>
                        <FileText />
                        سوابق سنسور
                      </h2>
                      <button
                        className="secondary"
                        disabled={!points.length}
                        onClick={excel}
                        hidden={!embedded}
                      >
                        Excel (.xlsx)
                      </button>
                      <button
                        className="secondary"
                        disabled={!points.length}
                        onClick={() =>
                          download(points, dev, power, cfg, end, range)
                        }
                      >
                        خروجی CSV
                      </button>
                    </div>
                    <div className="scroll log">
                      <table>
                        <thead>
                          <tr>
                            {[
                              "زمان ثبت",
                              "دما (°C)",
                              "رطوبت (٪)",
                              data?.estimated ? "کمپرسور تخمینی" : "کمپرسور",
                              (cfg.mode==="auto"||cfg.mode==="estimate")
                                ? "توان تخمینی (kW)"
                                : cfg.mode === "counter"
                                  ? "میانگین بازه (kW)"
                                  : "توان (kW)",
                              "درب",
                            ].map((k) => (
                              <th key={k}>{k}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {points
                            .slice()
                            .reverse()
                            .map((v) => (
                              <tr key={v.ts}>
                                <td>{stamp(v.ts)}</td>
                                <td dir="ltr">{num(v.t, 2)}</td>
                                <td>{num(v.rh, 0)}</td>
                                <td>
                                  {v.on == null ? "—" : v.on ? "روشن" : "خاموش"}
                                </td>
                                <td>
                                  {num(
                                    v.kw ??
                                      power.find((a) => a.ts === v.ts)?.kw,
                                    3,
                                  )}
                                </td>
                                <td>
                                  {v.door == null
                                    ? "—"
                                    : v.door
                                      ? "باز"
                                      : "بسته"}
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </div></>
              )}
              {!viewer && page === 5 && (
                <section className={"panel content "+(part===1?"calOnly":"")}>
                  <h2>
                    <Settings />
                    تنظیمات پایش
                  </h2>
                  <form
                    className="form"
                    key={dev.id}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      rename(String(f.get("user")).trim() || name);
                      interval(Number(f.get("rate")));
                      notify("تنظیمات در مرورگر ذخیره شد.");
                    }}
                  >
                    <label>
                      نام نمایشی
                      <input
                        name="user"
                        required
                        defaultValue={name}
                        maxLength={32}
                      />
                    </label>
                    <label>
                      فاصله دریافت داده
                      <select name="rate" defaultValue={rate}>
                        {[5, 10, 15, 30, 60, 120].map((v) => (
                          <option key={v} value={v}>
                            {fa(v)} ثانیه
                          </option>
                        ))}
                      </select>
                    </label>
                    <button className="primary">ذخیره تنظیمات</button>
                  </form>
                  {part===1 && <Calibration
                    cfg={cfg}
                    save={(v) => {
                      configure(v);
                      notify("تنظیمات دستگاه ذخیره شد.");
                    }}
                  />}
                  <div className="alertRow">
                    <Thermometer />
                    <div>
                      {dev.name}
                      <em>
                        حد پایین {num(dev.low)}° · حد بالا {num(dev.high)}°
                      </em>
                    </div>
                    <button className="secondary" onClick={() => openEdit(dev)}>
                      ویرایش آستانه
                    </button>
                  </div>
                </section>
              )}
              {page === 6 && (
                <section className="panel content help">
                  <h2>
                    <CircleHelp />
                    راهنمای فراست
                  </h2>
                  <h3>دستگاه {dev.id}</h3>
                  <p>
                    آخرین خوانش و آرشیو مستقیماً از Hiva دریافت می‌شوند. ساعت‌ها
                    به وقت تهران هستند. اگر بیش از پنج دقیقه نمونه‌ای نرسد،
                    نمایش زنده متوقف می‌شود. از «وضعیت اتصال» فاصله‌ی آخرین
                    ارسال و سوابق ثبت را ببینید.
                  </p>
                  <h3>دما و نمای حرارتی</h3>
                  <p>
                    ورودی دما و ضریب را در تنظیمات بررسی کنید. رنگ کابین از یک
                    سنسور و آستانه‌های تنظیم‌شده محاسبه می‌شود. هنگام قطع
                    ارتباط، دکمه حرارتی فقط آخرین نمونه را با زمان و برچسب
                    بازپخش نشان می‌دهد. باز کردن در صرفاً روی مدل انجام می‌شود.
                  </p>
                  <h3>برق و کمپرسور</h3>
                  <p>
                    زمان کار کمپرسور از افت دما تخمین زده می‌شود. برای محاسبه
                    مصرف، کانال توان اکتیو یا توان کار و استراحت را در تنظیمات
                    تعیین کنید. فاصله‌های بیشتر از سه دقیقه و مقادیر نامعتبر
                    وارد جمع مصرف نمی‌شوند. تنظیمات و هشدارهای تأییدشده در همین
                    مرورگر ذخیره می‌شوند.
                  </p>
                </section>
              )}
            </main>
          </div>
        </>
      )}
      {popup === "edit" && !viewer && (
        <Dialog title={"تنظیمات یخچال " + dev.id} close={close}>
          <Editor
            dev={dev}
            save={(d) => {
              update(d);
              close();
              notify("دستگاه ذخیره شد.");
            }}
          />
        </Dialog>
      )}
      {popup === "report" && (
        <Dialog title="دریافت گزارش" close={close}>
          <div className="form">
            <p>
              {dev.name} · {fa(points.length)} نمونه
            </p>
            <Period range={range} set={setRange} />
            {points.length ? (
              <>
                {embedded && <button className="secondary" onClick={excel}>
                  <FileSpreadsheet /> Excel (.xlsx)
                </button>}
                <button
                  className="primary"
                  onClick={() => {
                    download(points, dev, power, cfg, end, range);
                    close();
                  }}
                >
                  <FileSpreadsheet />
                  دانلود فایل CSV
                </button>
                <button
                  className="secondary"
                  onClick={() => {
                    navigate(4);
                    setTimeout(() => window.print(), 350);
                  }}
                >
                  <Printer />
                  چاپ یا ذخیره PDF
                </button>
              </>
            ) : (
              <p>در این بازه داده‌ای برای خروجی وجود ندارد.</p>
            )}
          </div>
        </Dialog>
      )}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </div>
  );
}