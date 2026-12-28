// Public demo only: answers the app's api.php calls in the browser with made-up data.
// Nothing here is used by the real server. State lives in localStorage, so tabs share it.
(() => {
  const KEY = "frost-demo-v2";
  const root = new URL(".", document.currentScript.src);
  const realFetch = window.fetch.bind(window);
  const now = () => Math.floor(Date.now() / 1000);

  const DEFAULTS = {
    low: 2, high: 8, critical_margin: 3, alert_delay: 300, reminder: 1800, channel: "c", divisor: 100, humidity: false,
    running_w: 180, idle_w: 8, periodic_report: true, duty_limit: 60, no_cycle_minutes: 120, jump_rise: 2,
  };
  const fresh = () => ({
    session: null,
    nextUser: 4,
    users: [
      { id: 1, username: "admin", password: "demo-admin-pass", role: "admin", devices: [] },
      { id: 2, username: "user1", password: "demo-user1-pass", role: "viewer", devices: ["101", "102"] },
      { id: 3, username: "user2", password: "demo-user2-pass", role: "viewer", devices: ["201"] },
    ],
    devices: {
      101: { ...DEFAULTS, name: "یخچال آزمایشگاه", place: "کاربر ۱ · طبقهٔ همکف" },
      102: { ...DEFAULTS, name: "یخچال دارو", place: "کاربر ۱ · داروخانه" },
      201: { ...DEFAULTS, name: "سردخانهٔ انبار", place: "کاربر ۲ · انبار" },
    },
    acks: {},
  });
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && s.users && s.devices) return s;
    } catch { /* first visit or private mode */ }
    return fresh();
  }
  const save = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } };

  // A compressor-like sawtooth; device 201 warms up now and then so that alerts exist.
  function temperature(id, ts) {
    const n = Number(id) || 1;
    const period = 1500 + (n % 7) * 120;
    const phase = ((ts + n * 97) % period) / period;
    const wave = phase < 0.4 ? 1 - phase / 0.4 : (phase - 0.4) / 0.6;
    let t = 2.9 + (n % 3) * 0.6 + wave * 2.6;
    if (String(id) === "201") {
      const k = (ts + 1200) % 21600;
      if (k < 3000) t += 5.5 * Math.sin((Math.PI * k) / 3000);
    }
    return Math.round(t * 100) / 100;
  }

  const STEP = 120, GAP = 180;
  function series(id, from, to) {
    const out = [];
    for (let ts = Math.ceil(from / STEP) * STEP; ts <= to; ts += STEP) {
      const t = temperature(id, ts), diff = temperature(id, ts + STEP) - t;
      out.push({ ts, t, rh: null, on: diff <= -0.12 ? true : diff >= 0.05 ? false : null });
    }
    return out;
  }
  function stats(rows, s) {
    let covered = 0, running = 0, observed = 0, outside = 0, starts = 0, ws = 0;
    rows.forEach((p, i) => {
      const next = rows[i + 1];
      if (!next || next.ts - p.ts > GAP) return;
      const dt = next.ts - p.ts;
      observed += dt;
      if (p.t < s.low || p.t > s.high) outside += dt;
      if (p.on === null) return;
      covered += dt;
      ws += dt * (p.on ? s.running_w : s.idle_w);
      if (p.on) running += dt; else if (next.on === true) starts++;
    });
    const t = rows.map((p) => p.t);
    return {
      samples: t.length,
      min: t.length ? Math.min(...t) : null, max: t.length ? Math.max(...t) : null,
      avg: t.length ? t.reduce((a, b) => a + b, 0) / t.length : null,
      covered, observed, outside: observed ? outside : null, running, starts,
      duty: covered ? (running * 100) / covered : null, kwh: covered ? ws / 3600000 : null,
    };
  }
  function events(state, id) {
    const s = state.devices[id], rows = series(id, now() - 86400, now()), list = [];
    let open = null;
    for (const p of rows) {
      if (p.t > s.high) {
        if (!open) open = { id: p.ts, type: "high", started: p.ts, ended: null, worst: p.t, critical: 0 };
        open.worst = Math.max(open.worst, p.t);
        if (p.t > s.high + s.critical_margin) open.critical = 1;
      } else if (open) { list.push({ ...open, ended: p.ts }); open = null; }
    }
    if (open) list.push(open);
    return list.reverse().map((e) => ({ ack_by: null, ack_at: null, note: null, ...e, ...state.acks[id + ":" + e.id] }));
  }

  const ok = (body) => [200, body];
  const fail = (status, error) => [status, { error }];

  function handle(method, route, q, body) {
    const state = load();
    const user = state.users.find((u) => u.id === state.session) || null;
    const me = user && { id: user.id, username: user.username, role: user.role };
    if (route === "setup") return fail(409, "already_set_up");
    if (route === "login") {
      const found = state.users.find((u) => u.username === String(body.username || "").toLowerCase() && u.password === body.password);
      if (!found) return fail(401, "bad_login");
      state.session = found.id; save(state);
      return ok({ user: { id: found.id, username: found.username, role: found.role } });
    }
    if (route === "logout") { state.session = null; save(state); return ok({ ok: true }); }
    if (!user) return fail(401, "login_required");

    const admin = user.role === "admin";
    const all = Object.keys(state.devices);
    const visible = admin ? all : all.filter((d) => user.devices.includes(d));
    const needsAdmin = ["users", "health", "inventory"].includes(route)
      || (route === "settings" && method !== "GET") || (route === "devices" && method !== "GET");
    if (needsAdmin && !admin) return fail(403, "admin_only");

    if (route === "me") return ok({ user: me });
    if (route === "password") return ok({ allowed: false });
    if (route === "backfill") return ok({ added: 0, skipped: 0, next: null });
    if (route === "push") return fail(400, "endpoint");
    if (route === "doors") return ok({ events: [] });
    if (route === "inventory") return ok({ ids: [] });
    if (route === "users") {
      if (method === "GET") return ok({ users: state.users.map((u) => ({ id: u.id, username: u.username, role: u.role, devices: u.role === "admin" ? all : u.devices.filter((d) => all.includes(d)) })) });
      if (method === "PUT") {
        const target = state.users.find((u) => u.id === body.id);
        if (!target || target.role !== "viewer") return fail(400, "role");
        target.devices = (body.devices || []).filter((d) => all.includes(d));
      } else if (method === "POST") {
        const name = String(body.username || "").toLowerCase();
        if (!/^[a-z0-9_.-]{2,32}$/.test(name) || state.users.some((u) => u.username === name)) return fail(400, "username");
        if (String(body.password || "").length < 10) return fail(400, "password");
        state.users.push({ id: state.nextUser++, username: name, password: body.password, role: body.role === "admin" ? "admin" : "viewer", devices: [] });
      } else {
        const id = Number(q.get("id"));
        const target = state.users.find((u) => u.id === id);
        if (!target) return fail(404, "no_user");
        if (target.role === "admin" && state.users.filter((u) => u.role === "admin").length < 2) return fail(409, "last_admin");
        state.users = state.users.filter((u) => u.id !== id);
      }
      save(state); return ok({ saved: true, created: true, deleted: true });
    }
    if (route === "devices") {
      if (method === "GET") return ok({ devices: visible.map((id) => ({ id, name: state.devices[id].name })) });
      if (method === "POST") {
        const id = String(body.id || "");
        if (!/^\d{1,8}$/.test(id) || all.includes(id) || all.length >= 10) return fail(400, "device");
        state.devices[id] = { ...DEFAULTS, name: "دستگاه " + id, place: "Demo · " + id };
      } else {
        const id = q.get("id");
        if (id === all[0] || !all.includes(id)) return fail(409, "primary_device");
        delete state.devices[id];
        state.users.forEach((u) => { u.devices = u.devices.filter((d) => d !== id); });
      }
      save(state); return ok({ created: true, removed: true });
    }

    const id = q.get("device") || visible[0];
    if (!visible.includes(id)) return fail(404, "no_device");
    const s = state.devices[id];
    const to = Number(q.get("to")) || now();
    const from = Math.max(Number(q.get("from")) || to - 86400, to - 40 * 86400);

    if (route === "settings") {
      if (method === "GET") return ok({ settings: s });
      const next = { ...s, ...body };
      if (next.low >= next.high) return fail(400, "range");
      state.devices[id] = next; save(state); return ok({ settings: next });
    }
    if (route === "glass") {
      const history = q.get("view") === "history";
      const points = history ? series(id, now() - 50 * 3600, now()) : [{ ts: now(), t: temperature(id, now()) }];
      return ok({ rows: points.map((p) => ({ ts: p.ts * 1000, inputs: { C: Math.round(p.t * 100), D: null, A: null, B: null, E: null } })), checked: Date.now(), delay: null });
    }
    if (route === "live") {
      const rows = series(id, now() - 86400, now());
      const last = rows[rows.length - 1];
      return ok({
        now: now(), state: last.t > s.high ? "high" : last.t < s.low ? "low" : "ok", current: last, last,
        today: stats(rows, s), open: events(state, id).filter((e) => e.ended === null),
        device: { name: s.name, place: s.place, low: s.low, high: s.high },
      });
    }
    if (route === "history") {
      const bucket = Math.max(STEP, Math.ceil((to - from) / 500));
      const rows = series(id, from, to), points = [];
      for (let start = from, i = 0; start <= to; start += bucket) {
        const t = [], on = [];
        while (i < rows.length && rows[i].ts < start + bucket) { t.push(rows[i].t); if (rows[i].on !== null) on.push(rows[i].on); i++; }
        points.push({
          ts: start, avg: t.length ? t.reduce((a, b) => a + b, 0) / t.length : null,
          min: t.length ? Math.min(...t) : null, max: t.length ? Math.max(...t) : null, rh: null,
          duty: on.length ? (on.filter(Boolean).length * 100) / on.length : null,
        });
      }
      return ok({ from, to, bucket, points });
    }
    if (route === "stats") return ok({ from, to, stats: stats(series(id, from, to), s) });
    if (route === "report") {
      const length = { day: 1, week: 7, month: 30 }[q.get("period") || "day"] || 1;
      const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
      const start = midnight.getTime() / 1000 - (length - 1) * 86400;
      const found = events(state, id);
      const days = Array.from({ length }, (_, i) => {
        const a = start + i * 86400, b = Math.min(a + 86399, now());
        return { date: a, events: found.filter((e) => e.started >= a && e.started <= b).length, ...stats(series(id, a, b), s) };
      });
      return ok({ days, total: stats(series(id, start, now()), s) });
    }
    if (route === "samples") return ok({ samples: series(id, from, to) });
    if (route === "hourly") return ok({ hours: [] });
    if (route === "events") return ok({ events: events(state, id).filter((e) => q.get("status") !== "open" || e.ended === null) });
    if (route === "ack") {
      state.acks[id + ":" + body.id] = { ack_by: user.username, ack_at: now(), note: String(body.note || "").slice(0, 500) };
      save(state); return ok({ acknowledged: true });
    }
    if (route === "health") return ok({ runs: { total: 1440, ok: 1440 }, lastError: null, lastSample: now() - 20, samples: series(id, now() - 7 * 86400, now()).length, subscribers: 0 });
    return fail(404, "not_found");
  }

  window.fetch = (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url || input, location.href);
    if (!url.pathname.endsWith("/api.php")) return realFetch(input, init);
    let body = {};
    try { body = init.body ? JSON.parse(init.body) : {}; } catch { /* not JSON */ }
    const [status, out] = handle((init.method || "GET").toUpperCase(), url.searchParams.get("r"), url.searchParams, body);
    return Promise.resolve(new Response(JSON.stringify(out), { status, headers: { "Content-Type": "application/json" } }));
  };

  // Downloads are plain links in the app, so they need their own answer.
  const click = HTMLAnchorElement.prototype.click;
  function download(href, name) {
    const a = document.createElement("a");
    a.href = href; a.download = name; click.call(a);
  }
  function exportFile(anchor) {
    const url = new URL(anchor.href, location.href);
    if (!url.pathname.endsWith("/api.php") || !["export", "overview"].includes(url.searchParams.get("r"))) return false;
    const state = load(), user = state.users.find((u) => u.id === state.session);
    if (!user) return true;
    const visible = Object.keys(state.devices).filter((d) => user.role === "admin" || user.devices.includes(d));
    if (url.searchParams.get("r") === "overview") {
      // One prepared workbook with all sample devices.
      download(new URL("samples/frost-all.xlsx", root).href, "frost-all.xlsx");
      return true;
    }
    const id = url.searchParams.get("device") || visible[0];
    if (!visible.includes(id)) return true;
    if (url.searchParams.get("format") === "xlsx") {
      // Sample workbooks are built by the real PHP report code when the demo is deployed.
      const file = ["101", "102", "201"].includes(id) ? id : "101";
      download(new URL("samples/frost-" + file + ".xlsx", root).href, "frost-" + id + ".xlsx");
    } else {
      const from = Number(url.searchParams.get("from")) || now() - 86400;
      const rows = series(id, Math.max(from, now() - 30 * 86400), now()).map((p) => new Date(p.ts * 1000).toISOString() + "," + p.t);
      download(URL.createObjectURL(new Blob(["\uFEFFtimestamp_utc,temp_C\r\n" + rows.join("\r\n")], { type: "text/csv" })), "frost-" + id + ".csv");
    }
    return true;
  }
  HTMLAnchorElement.prototype.click = function () { if (!exportFile(this)) click.call(this); };
  document.addEventListener("click", (e) => {
    const anchor = e.target.closest && e.target.closest("a[href]");
    if (anchor && exportFile(anchor)) e.preventDefault();
  }, true);

  // The demo switcher, only in the outer page.
  if (window.top !== window) return;
  addEventListener("DOMContentLoaded", () => {
    const box = document.createElement("div");
    box.dir = "rtl";
    box.style.cssText = "position:fixed;bottom:12px;right:12px;z-index:9999;display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end;max-width:calc(100vw - 24px);font:13px Vazirmatn,Tahoma,sans-serif";
    const style = "border:1px solid #3b82c4;border-radius:999px;padding:7px 12px;background:#0e2233ee;color:#eaf4f9;cursor:pointer;font:inherit";
    const button = (label, run) => {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = label; b.style.cssText = style; b.onclick = run;
      return b;
    };
    const enter = (uid) => () => { const s = load(); s.session = uid; save(s); location.hash = ""; location.reload(); };
    const items = [button("ورود مدیر کل", enter(1)), button("ورود کاربر ۱", enter(2)), button("ورود کاربر ۲", enter(3)),
      button("بازنشانی", () => { save(fresh()); location.hash = ""; location.reload(); })];
    // On a phone the bottom is taken by the app's own buttons, so sit on the side instead.
    const narrow = innerWidth < 640;
    if (narrow) { box.style.bottom = "auto"; box.style.top = "46%"; box.style.right = "4px"; }
    const toggle = button(narrow ? "دمو" : "نسخهٔ نمایشی · داده‌ها ساختگی‌اند", () => show(items[0].style.display === "none"));
    // The app styles buttons itself, so the hidden attribute would not be enough.
    const show = (open) => items.forEach((b) => { b.style.display = open ? "" : "none"; });
    show(!load().session);
    box.append(...items, toggle);
    document.body.append(box);
  });
})();
