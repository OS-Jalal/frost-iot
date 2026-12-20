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
  devices,
  demo,
  loadFeed,
  status,
  stats,
  download,
} from "./data";
import { Hourly } from "./hourly";
import { TwinDetail, Viewer } from "./model";

import { labDevice } from "./fridge";
import {
  MonitorLine,
  Probes,
  DayPanel,
  InstallApp,
  Events,
  CycleSummary,
} from "./monitor";
import { Analysis, Tracker } from "./analysis";
const nav = [
  ["داشبورد", LayoutDashboard],
  ["دستگاه‌ها", Refrigerator],
  ["دوقلوی دیجیتال", Box],
  ["هشدارها", Bell],
  ["گزارش‌ها", ChartColumn],
  ["تنظیمات", Settings],
  ["راهنما", CircleHelp],
  ["تحلیل دما", ChartSpline],
  ["ردیاب سرور", RadioTower],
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
function Editor({
  dev,
  save,
  remove,
}: {
  dev?: Device;
  save: (d: Device) => void;
  remove: () => void;
}) {
  const [error, setError] = useState("");
  const [confirm, ask] = useState(false);
  const custom = !dev || !devices.some((d) => d.id === dev.id);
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
        const url = custom ? String(f.get("url")).trim() : dev?.url;
        if (!name || !place) return setError("نام و محل نصب را وارد کنید.");
        if (low != null && low >= high)
          return setError("حد پایین باید کمتر از حد بالا باشد.");
        if (custom && url) {
          const u = new URL(url);
          if (u.protocol !== "https:" || u.username || u.password)
            return setError(
              "نشانی HTTPS بدون نام کاربری و رمز عبور وارد کنید.",
            );
        }
        save({
          id: dev?.id ?? "IOT-" + Date.now().toString().slice(-6),
          name,
          place,
          low,
          high,
          url,
        });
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
      {custom ? (
        <>
          <label>
            نشانی دریافت داده
            <input
              type="url"
              required
              name="url"
              dir="ltr"
              defaultValue={dev?.url}
              placeholder="https://…/telemetry"
            />
          </label>
          <p>
            نشانی باید خواندن داده از مرورگر را با CORS مجاز کند. فقط از نشانی
            عمومی و بدون کلید محرمانه استفاده کنید. قالب پاسخ با زمان یونیکس به
            میلی‌ثانیه
          </p>
          <code dir="ltr">
            {
              '{"samples":[{"ts":1797778506000,"t":4.2,"rh":68,"on":true,"kw":1.3,"door":false}]}'
            }
          </code>
        </>
      ) : (
        <p>
          {dev?.id === "LAB"
            ? "یخچال آزمایشگاه، حسگر FridgeGuard"
            : dev?.url
              ? "منبع اصلی سایت علی رحیم‌پور، ورودی C"
              : "دستگاه نمایشی"}{" "}
          · این تغییرات فقط روی پایش در این مرورگر اثر دارند.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <button className="primary">ذخیره دستگاه</button>
      {custom && dev && (
        <button
          type="button"
          className="danger"
          onClick={() => (confirm ? remove() : ask(true))}
        >
          {confirm ? "تأیید حذف از این مرورگر" : "حذف دستگاه"}
        </button>
      )}
    </form>
  );
}
export default function Page() {
  const [now, tick] = useState(0),
    [end, setEnd] = useState(0),
    [page, go] = useState(9),
    [list, update] = useState<Device[]>(devices),
    [selected, select] = useState("LAB");
  const [feeds, setFeeds] = useState<Record<string, Feed>>({}),
    [range, setRange] = useState(24),
    [popup, show] = useState(""),
    [edit, setEdit] = useState<Device>(),
    [query, search] = useState(""),
    [filter, setFilter] = useState("all");
  const [dark, theme] = useState(true),
    [menu, toggle] = useState(false),
    [collapse, fold] = useState(false),
    [busy, spin] = useState(false),
    [refresh, request] = useState(0),
    [rate, interval] = useState(30),
    [name, rename] = useState("علی رحیم‌پور"),
    [ack, accept] = useState<string[]>([]),
    [message, notify] = useState("");
  const [realOnly, hideDemo] = useState(true);
  const active = list.filter((d) => !realOnly || d.url);
  const dev = active.find((d) => d.id === selected) ?? active[0];
  const data = feeds[dev.id],
    { last, current: p, code, reason } = status(dev, data, now);
  const points = (data?.samples ?? []).filter(
    (s) => s.ts >= end - range * hour && s.ts <= end,
  );
  const day = (data?.samples ?? []).filter(
      (s) => s.ts >= end - 24 * hour && s.ts <= end,
    ),
    s = stats(day, end);
  const close = () => show("");
  const navigate = (n: number) => {
    if (n === 7 || n === 8) select("LAB");
    go(n);
    close();
    toggle(false);
    search("");
    setFilter("all");
    window.scrollTo(0, 0);
  };
  const choose = (d: Device, n = 2) => {
    select(d.id);
    navigate(n);
  };
  const openEdit = (d?: Device) => {
    setEdit(d);
    show("edit");
  };
  useEffect(() => {
    try {
      const a = JSON.parse(localStorage.getItem("frost-v1") || "null");
      if (a) {
        const migrated = a.list.some((v: Device) => v.id === "LAB");
        update(migrated ? a.list : [...a.list, labDevice]);
        select(migrated ? a.selected : "LAB");
        theme(a.twinTheme ?? true);
        interval(migrated ? a.rate : 30);
        rename(a.name);
        accept(a.ack);
        hideDemo(migrated ? a.realOnly : true);
      }
    } catch {}
    const time = Date.now();
    tick(time);
    setEnd(time);
    const t = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const ready = !!now;
  useEffect(() => {
    if (ready)
      try {
        localStorage.setItem(
          "frost-v1",
          JSON.stringify({
            list,
            selected,
            dark,
            twinTheme: dark,
            rate,
            name,
            ack,
            realOnly,
          }),
        );
      } catch {
        notify("ذخیره در مرورگر ممکن نشد.");
      }
  }, [list, selected, dark, rate, name, ack, realOnly, ready]);
  useEffect(() => {
    if (!ready) return;
    let cancel = false,
      running = false,
      queued = false;
    const sync = async () => {
      if (cancel) return;
      if (running) {
        queued = true;
        return;
      }
      running = true;
      spin(true);
      const time = Date.now();
      setEnd(time);
      setFeeds((old) => ({
        ...old,
        ...Object.fromEntries(
          list.flatMap((d, i) => (d.url ? [] : [[d.id, demo(i, time)]])),
        ),
      }));
      await Promise.all(
        list
          .filter((d) => d.url)
          .map(async (d) => {
            try {
              const result = await loadFeed(d.url!);
              if (!cancel) {
                if (
                  result.samples.at(-1)?.ts &&
                  result.samples.at(-1)!.ts > time
                )
                  setEnd(Date.now());
                setFeeds((old) => ({ ...old, [d.id]: result }));
              }
            } catch {
              if (!cancel)
                setFeeds((old) => ({
                  ...old,
                  [d.id]: {
                    ...old[d.id],
                    samples: old[d.id]?.samples ?? [],
                    error: true,
                  },
                }));
            }
          }),
      );
      running = false;
      if (!cancel) spin(false);
      if (queued && !cancel) {
        queued = false;
        void sync();
      }
    };
    sync();
    const resync = () => {
      if (!document.hidden) sync();
    };
    document.addEventListener("visibilitychange", resync);
    window.addEventListener("online", resync);
    const timer = setInterval(sync, rate * 1000);
    return () => {
      cancel = true;
      document.removeEventListener("visibilitychange", resync);
      window.removeEventListener("online", resync);
      clearInterval(timer);
    };
  }, [list, ready, refresh, rate]);
  useEffect(() => {
    if (message) {
      const t = setTimeout(() => notify(""), 3200);
      return () => clearTimeout(t);
    }
  }, [message]);
  const alerts = active.flatMap((d) => {
    const a = status(d, feeds[d.id], now);
    return a.code === "warning" || a.code === "offline"
      ? [
          {
            ...a,
            d,
            key: d.id + a.reason + (d.url ? (a.last?.ts ?? "") : "demo"),
          },
        ]
      : [];
  });
  const count = alerts.filter((a) => !ack.includes(a.key)).length;
  const inventory =
    page === 0
      ? active.filter((d) => Boolean(d.url) === Boolean(dev.url))
      : active;
  const shown = inventory.filter(
    (d) =>
      (filter === "all" || status(d, feeds[d.id], now).code === filter) &&
      [d.name, d.id, d.place]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const report = () => show("report");
  const syncNow = () => {
    request(refresh + 1);
  };
  const editButton = (d: Device) => (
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
      value: num(s.energy),
      unit: "kWh",
      color: "orange",
      values: day
        .slice(-126)
        .filter((a, i) => a.kw != null && i % 5 === 0)
        .map((a) => a.kw!),
      note: "در ۲۴ ساعت گذشته",
    },
  ];
  const lab = dev.id === "LAB";
  const simple = page === 9;
  const shownPoint = p ?? (last ? { ts: last.ts, t: last.t } : undefined);
  const [syncNote, setSyncNote] = useState(false);
  useEffect(() => {
    if (!syncNote || busy) return;
    const id = setTimeout(() => setSyncNote(false), 3200);
    return () => clearTimeout(id);
  }, [busy, syncNote]);
  const values = lab
    ? [
        {
          ...cards[0],
          title: p ? "دمای فعلی" : "آخرین دمای ثبت‌شده",
          value: num(last?.t),
          note: last ? stamp(last.ts) : "بدون ثبت",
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
          title: "بیشینه دما",
          value: num(s.max),
          unit: "°C",
          note: "کمینه " + num(s.min) + "°",
          icon: ChartSpline,
          values: day
            .slice(-95)
            .filter((_, i) => i % 4 === 0)
            .map((v) => v.t),
        },
      ]
    : cards;
  const table = (
    <section className="panel devices">
      <div className="panelTitle">
        <h2>
          <MonitorSmartphone />
          وضعیت دستگاه‌ها <small>{fa(inventory.length)}</small>
        </h2>
        {page === 0 ? (
          <button className="textBtn" onClick={() => navigate(1)}>
            مشاهده همه <ChevronLeft size={17} />
          </button>
        ) : (
          <button className="primary" onClick={() => openEdit()}>
            <Plus />
            افزودن دستگاه
          </button>
        )}
      </div>
      {page === 1 && (
        <div className="filters">
          <label>
            <Search />
            <input
              placeholder="جستجوی دستگاه یا محل نصب"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <select
            aria-label="وضعیت"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">همه وضعیت‌ها</option>
            <option value="ok">آنلاین</option>
            <option value="warning">هشدار</option>
            <option value="offline">آفلاین</option>
          </select>
        </div>
      )}
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {[
                "نام دستگاه",
                "محل نصب",
                "دما",
                "رطوبت",
                "کمپرسور",
                "وضعیت",
                "آخرین ثبت",
                "",
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, page === 1 ? undefined : 4).map((d) => {
              const a = status(d, feeds[d.id], now),
                v = a.current;
              return (
                <tr key={d.id} onClick={() => choose(d)}>
                  <td>
                    <button className="rowName">
                      <Refrigerator />
                      {d.name}
                      {!d.url && page === 1 && <small>دمو</small>}
                    </button>
                  </td>
                  <td>{d.place}</td>
                  <td>
                    <bdi dir="ltr">{v ? num(v.t) + "°C" : "—"}</bdi>
                  </td>
                  <td>{v?.rh != null ? num(v.rh, 0) + "٪" : "—"}</td>
                  <td>{v?.on == null ? "—" : v.on ? "روشن" : "خاموش"}</td>
                  <td>
                    <Badge code={a.code} />
                  </td>
                  <td>
                    {a.last
                      ? now - a.last.ts < 24 * hour
                        ? clock(a.last.ts)
                        : stamp(a.last.ts)
                      : "—"}
                  </td>
                  <td onClick={(e) => e.stopPropagation()}>{editButton(d)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!shown.length && (
        <p className="blank">دستگاهی با این مشخصات پیدا نشد.</p>
      )}
    </section>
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
            <div className="glassTools">
              <button
                className="glass round"
                title="تغییر پوسته"
                aria-label="تغییر پوسته"
                onClick={() => theme(!dark)}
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
                {!dev.url
                  ? "نمایشی"
                  : code === "offline"
                    ? data?.error
                      ? "ارتباط با سرور قطع است"
                      : "حسگر آفلاین"
                    : code === "ok"
                      ? "حسگر آنلاین"
                      : code === "warning"
                        ? reason
                        : "در حال دریافت…"}
              </div>
              <h1>
                <button onClick={() => show("pick")} title="انتخاب دستگاه">
                  {dev.name}
                  <ChevronDown />
                </button>
              </h1>
              <div className="showMeasure">
                <div className="showValue" dir="ltr">
                  {num(shownPoint?.t, Number.isInteger(shownPoint?.t) ? 0 : 1)}
                  <span>°C</span>
                </div>
                <div className="showStamp">
                  <Thermometer />
                  {p
                    ? "دمای کابین"
                    : last
                      ? "آخرین دمای ثبت‌شده"
                      : busy
                        ? "در حال دریافت"
                        : "بدون داده"}
                  {shownPoint && (
                    <>
                      <i />
                      <bdi>{stamp(shownPoint.ts)}</bdi>
                    </>
                  )}
                </div>
              </div>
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
              p={shownPoint}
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
              {[9, 2, 0, 7, 8, 1, 3, 4, 5, 6].map((i) => {
                const [title, Icon] = nav[i];
                return (
                  <button
                    title={title}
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
            </nav>
            <div className="sideEnd">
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
                  <em>مدیر سیستم</em>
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
                <button className="selector" onClick={() => show("pick")}>
                  <Refrigerator size={21} />
                  {dev.name}
                  <ChevronDown size={16} />
                </button>
                <Badge code={code} />
              </div>
              <div className="headerTools">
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
                  onClick={() => theme(!dark)}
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
                  {!dev.url && page !== 1 && (
                    <button
                      className="demo"
                      title="انتخاب منبع داده"
                      onClick={() => show("pick")}
                    >
                      داده نمایشی
                    </button>
                  )}
                </div>
                {![1, 5, 6].includes(page) && (
                  <div className="actions">
                    <span>
                      آخرین بررسی <bdi>{clock(end)}</bdi>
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
              {lab && [0, 2, 4, 7].includes(page) && (
                <MonitorLine
                  {...{ data, p, now, reason, busy, rate, end }}
                  edit={editButton(dev)}
                  tracker={() => navigate(8)}
                />
              )}
              {!lab && dev.url && [0, 2, 4].includes(page) && (
                <div className="panel source">
                  <Database />
                  <span>
                    {dev.place} · {reason}{" "}
                    {last &&
                      ` · آخرین ثبت ${stamp(last.ts)}، ${num(last.t, 2)}°C`}{" "}
                    {data?.estimated && " · وضعیت کمپرسور تخمینی است"}
                  </span>
                  {editButton(dev)}
                </div>
              )}

              {page === 0 && (
                <>
                  <div className="cards">
                    {values.map(
                      (
                        { title, icon: Icon, color, value, unit, values, note },
                        i,
                      ) => (
                        <section className={"panel kpi " + color} key={title}>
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
                          <Spark values={values} step={i === 2} />
                        </section>
                      ),
                    )}
                  </div>
                  <div className="mainGrid">
                    <Chart {...{ points, dev, end, range, set: setRange }} />
                    <Twin p={p} open={() => navigate(2)} />
                  </div>
                </>
              )}
              {page === 0 && <DayPanel {...{ day, end, dev, p }} />}
              {(page === 0 || page === 1) && table}
              {page === 2 && (
                <TwinDetail
                  key={dev.id}
                  {...{ dev, p, day, end, last, guard: data?.guard }}
                />
              )}
              {page === 2 && (
                <CycleSummary
                  points={day}
                  end={end}
                  range={24}
                  estimated={!!data?.estimated}
                  live={p}
                />
              )}
              {page === 7 && <Analysis feed={data} end={end} dev={dev} />}
              {page === 8 && <Tracker refresh={refresh} />}
              {lab && [0, 2, 7, 3].includes(page) && (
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
                      <button onClick={() => choose(a.d)}>
                        {a.d.name} {!a.d.url && " (دمو)"}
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
                      {dev.name} · {dev.place} {!dev.url && " · داده نمایشی"}
                    </h2>
                    <p>
                      {stamp(end - hour * range)} تا {stamp(end)} به وقت تهران ·{" "}
                      {fa(points.length)} نمونه · کارکرد کمپرسور{" "}
                      {num(stats(points, end).duty)}٪{" "}
                      {data?.estimated && " (تخمینی)"} · {reason} · حدود
                      تنظیم‌شده {num(dev.low)} تا {num(dev.high)} درجه
                    </p>
                  </div>
                  <Chart {...{ points, dev, end, range, set: setRange }} />
                  <CycleSummary
                    {...{ points, end, range }}
                    estimated={!!data?.estimated}
                    live={p}
                  />
                  <Hourly {...{ points, end, dev, range }} />
                  <Events {...{ points, end }} estimated={!!data?.estimated} />
                  <section className="panel devices">
                    <div className="panelTitle">
                      <h2>
                        <FileText />
                        سوابق سنسور
                      </h2>
                      <button
                        className="secondary"
                        disabled={!points.length}
                        onClick={() => download(points, dev)}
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
                              "توان (kW)",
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
                                <td>{num(v.kw, 3)}</td>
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
                </>
              )}
              {page === 5 && (
                <section className="panel content">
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
                      hideDemo(f.has("real"));
                      if (f.has("real") && !dev.url) select("LAB");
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
                        {[15, 30, 60, 120, 300].map((v) => (
                          <option key={v} value={v}>
                            {fa(v)} ثانیه
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="inline">
                      <input
                        name="real"
                        type="checkbox"
                        defaultChecked={realOnly}
                      />
                      فقط دستگاه‌های واقعی را نشان بده
                    </label>
                    <button className="primary">ذخیره تنظیمات</button>
                  </form>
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
                  <h3>اتصال به یخچال اصلی</h3>
                  <p>
                    یخچال آزمایشگاه از FridgeGuard خوانده می‌شود. در صفحه تحلیل،
                    زمان و دما از داده‌های همین دستگاه‌اند و وضعیت کمپرسور از
                    جهت تغییر دما تخمین زده می‌شود. «یخچال ورودی C» منبع مستقل
                    alirahimpour.ir است. داده‌های نمایشی شامل رطوبت، توان و درب
                    هستند. نبود این حسگرها در دستگاه واقعی با خط تیره نشان داده
                    می‌شود.
                  </p>
                  <button
                    className="primary"
                    onClick={() => choose(list.find((d) => d.id === "C")!)}
                  >
                    نمایش ورودی C
                  </button>
                  <h3>داده‌های یخچال آزمایشگاه</h3>
                  <p>
                    «زمان حسگر» از زمان دستگاه در آخرین خوانش ردیاب و «آخرین
                    بررسی مبدأ» از زمان استعلام سایت است. در صورت قطع دستگاه،
                    اعداد قدیمی روی مدل با برچسب آخرین ثبت نمایش داده می‌شوند.
                    دمای حسگر به همان واحد و مقیاس سایت مبدأ نمایش داده می‌شود.
                    بدون تأیید کالیبراسیون، صحت فیزیکی دما قابل تشخیص نیست.
                  </p>
                  <p>
                    دکمه اسکن، رنگ کابین را از یک دماسنج می‌گیرد. مدل قطعات و
                    قفسه‌ها شماتیک است. بازپخش فقط روی نمونه‌های موجود حرکت
                    می‌کند. در صفحه تحلیل، آمار برازش و کارکرد مبدأ از
                    FridgeGuard می‌آید. در صفحه دوقلو و گزارش، کارکرد از مدت
                    وضعیت‌های معلوم حساب می‌شود. در نتیجه درصدها هنگام وقفه
                    می‌توانند متفاوت باشند.
                  </p>
                  <h3>افزودن دستگاه</h3>
                  <p>
                    از بخش دستگاه‌ها یک نشانی HTTPS سازگار با قالب JSON فرم
                    اضافه کنید. هر ثبت باید ts به میلی‌ثانیه و t به درجه سلسیوس
                    داشته باشد. rh درصد رطوبت، kw توان به کیلووات، on روشن بودن
                    کمپرسور و door باز بودن درب را نشان می‌دهند. مقادیر دو مورد
                    آخر باید بولی باشند.
                  </p>
                  <h3>پایش و هشدار</h3>
                  <p>
                    بعد از ۱۵ دقیقه بدون نمونه، دستگاه آفلاین محسوب می‌شود.
                    میانگین دما بر اساس نمونه‌های موجود است. انرژی از توان و مدت
                    بین ثبت‌ها محاسبه می‌شود. وقفه‌های بیش از ۱۵ دقیقه از محاسبه
                    زمان کارکرد حذف می‌شوند. زمان‌ها به وقت تهران است.
                  </p>
                  <p>
                    هشدارها هنگام باز بودن پنل بررسی می‌شوند. تنظیمات و
                    دستگاه‌های افزوده‌شده در همین مرورگر می‌مانند. مدل سه‌بعدی
                    صرفاً برای بررسی بصری است و فرمانی برای تجهیزات ارسال
                    نمی‌کند.
                  </p>
                  <h3>نصب وب‌اپ</h3>
                  <InstallApp />
                  <p>
                    در منوی مرورگر گزینه نصب برنامه یا افزودن به صفحه اصلی را
                    انتخاب کنید.
                  </p>
                </section>
              )}
            </main>
          </div>
        </>
      )}
      {popup === "pick" && (
        <Dialog title="انتخاب دستگاه" close={close}>
          {active.map((d) => (
            <button
              className={"pick " + (d.id === dev.id ? "chosen" : "")}
              key={d.id}
              onClick={() =>
                choose(d, [0, 2, 4, 5, 9].includes(page) ? page : 2)
              }
            >
              <Refrigerator />
              <span>
                {d.name}
                <em>
                  {d.place} · {d.url ? "منبع واقعی" : "داده نمایشی"}
                </em>
              </span>
              <Badge code={status(d, feeds[d.id], now).code} />
            </button>
          ))}
          <button className="textBtn" onClick={() => openEdit()}>
            <Plus />
            افزودن دستگاه
          </button>
        </Dialog>
      )}
      {popup === "edit" && (
        <Dialog title={edit ? "ویرایش دستگاه" : "افزودن دستگاه"} close={close}>
          <Editor
            dev={edit}
            save={(d) => {
              update(
                edit ? list.map((a) => (a.id === d.id ? d : a)) : [...list, d],
              );
              if (d.url && d.url !== edit?.url)
                setFeeds((f) =>
                  Object.fromEntries(
                    Object.entries(f).filter(([id]) => id !== d.id),
                  ),
                );
              select(d.id);
              close();
              notify("دستگاه ذخیره شد.");
            }}
            remove={() => {
              update(list.filter((d) => d.id !== edit?.id));
              close();
              notify("دستگاه حذف شد.");
            }}
          />
        </Dialog>
      )}
      {popup === "report" && (
        <Dialog title="دریافت گزارش" close={close}>
          <div className="form">
            <p>
              {dev.name} · {fa(points.length)} نمونه {dev.url ? "" : "نمایشی"}
            </p>
            <Period range={range} set={setRange} />
            {points.length ? (
              <>
                <button
                  className="primary"
                  onClick={() => {
                    download(points, dev);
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
