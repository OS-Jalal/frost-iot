import assert from "node:assert/strict";
import { demo } from "../src/config.ts";
import { status } from "../src/data.ts";
import { load } from "../src/source.ts";
import { simulatedHistory, simulatedLatest } from "../src/demo.ts";
import { analyze, consumption, defaults, labDevice, normalize } from "../src/fridge.ts";

const hour = 3600000;
assert.equal(demo, true, "without settings the app must use simulated data");
assert.ok((await load.latest(new AbortController().signal)).rows.length);

// A quiet moment: online, no door event.
const now = Date.UTC(2026, 11, 20, 12);
assert.deepEqual(simulatedHistory(now), simulatedHistory(now));
const feed = normalize(simulatedLatest(now), simulatedHistory(now), defaults, labDevice);
const day = feed.samples.filter((s) => s.ts >= now - 24 * hour);
assert.ok(day.length > 690 && day.length <= 721);
assert.notEqual(status(labDevice, feed, now).code, "loading");

const guard = analyze(day, labDevice, feed.guard);
assert.ok(Math.abs(guard.fit.period_min - 40) <= 2, "fit finds the 40-minute cycle");
assert.ok(guard.duty > 0.2 && guard.duty < 0.4, "compressor runs about 30% of the time");
assert.ok(day.some((s) => s.t > labDevice.high), "the open door shows up as a warm spell");
assert.ok(consumption(feed.power, now - 24 * hour, now).kwh > 0.5);
console.log("Demo data checks passed");
