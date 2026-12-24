import assert from "node:assert/strict";
import { latest, unpack, tehran } from "../src/device.ts";
import {
  normalize,
  consumption,
  defaults,
  labDevice,
  analyze,
} from "../src/fridge.ts";
const now = tehran("2026-12-20 14:42:59");
assert.equal(now, 1797765179000);
assert.ok(Number.isNaN(tehran("2026-02-31 13:15:00")));
const raw = {
  clientID: "7",
  time_date: "2026-12-20 14:42:59",
  inputC: "450",
  inputD: "410",
  delay: 10,
};
assert.throws(() => latest({ ...raw, clientID: "other" }, now, "7"));
const l = latest(raw, now + 10000, "7");
const a = unpack(
  ["H:2026-12-20 14:38:00,14:40:00,14:42:00"],
  { C: ["400,430,440"], D: ["500,200"], F: ["200,300,100"] },
  now,
);
assert.deepEqual(a.missing, ["D"]);
const feed = normalize(l, a, defaults, labDevice);
assert.equal(feed.samples.at(-1).t, 4.5);
assert.equal(feed.samples.length, 4);
assert.equal(feed.power.length, 4);assert.equal(feed.power[0].kw,0.008);assert.equal(normalize(l,a,{...defaults,mode:"none"},labDevice).power.length,0);
assert.deepEqual(feed.guard.issues, []);
assert.deepEqual(
  normalize({ ...l, delay: 480 }, a, defaults, labDevice).guard.issues,
  ["device"],
);
assert.deepEqual(
  normalize({ ...l, checked: now + 301000 }, a, defaults, labDevice).guard
    .issues,
  ["device"],
);
assert.equal(
  normalize(latest({ ...raw, inputC: "" }, now, "7"), a, defaults, labDevice).guard
    .probes[0].fault,
  true,
);
assert.equal(
  normalize(l, a, { ...defaults, probe: "D" }, labDevice).samples.at(-1).t,
  4.1,
);
const hours = 3600000,
  zero = 0;
const watts = Array.from({ length: 31 }, (_, i) => ({
  ts: i * 120000,
  kw: 0.2,
}));
assert.ok(Math.abs(consumption(watts, 0, hours).kwh - 0.2) < 1e-10);
const ramp = [
  { ts: 0, kw: 0 },
  { ts: 120000, kw: 1 },
];
assert.equal(consumption(ramp, 0, 120000).kwh, 1 / 60);
assert.equal(consumption(ramp, 60000, 120000).kwh, 0.75 / 60);
assert.equal(
  consumption(
    [
      { ts: 0, kw: 0 },
      { ts: 120000, kw: 0 },
    ],
    0,
    hours,
  ).kwh,
  zero,
);
assert.equal(
  consumption(
    [
      { ts: 0, kw: 1 },
      { ts: 300000, kw: 1 },
    ],
    0,
    hours,
  ).kwh,
  null,
);
assert.equal(
  consumption([{ ts: 0, kw: 1 }, { ts: 60000 }], 0, hours).kwh,
  null,
);
const mode = (m) =>
  normalize(
    undefined,
    a,
    { ...defaults, mode: m, meter: "F", scale: 1, running: 200, idle: 10 },
    labDevice,
  );
assert.equal(mode("meter").power[1].kw, 0.3);
assert.equal(consumption(mode("counter").power, now - hours, now).kwh, 100);
assert.equal(consumption(mode("counter").power, now - hours, now).ms, 120000);
assert.equal(mode("estimate").power[0].kw, 0.01);
assert.equal(analyze(feed.samples, labDevice, feed.guard).cycles, 0);
console.log(
  "Timestamp, archive alignment, sensor, offline, energy, gap and reset checks passed",
);
