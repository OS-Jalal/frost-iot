import assert from "node:assert/strict";
import { normalize, normalizeRuns, waveform } from "../app/fridge.ts";
const now = 1780000000;
const graph = {
  meta: { now, fridge: "c", names: { a: "A", b: "B", c: "C" }, min: 2, max: 8 },
  readings: [
    [now - 240, 30, 31, 5, 0],
    [now - 100, 30, 31, 4, 0],
  ],
  analysis: {
    segments: [[now - 240, now - 100, "fall", 5, 4]],
    compressor: "on",
  },
  status: { incidents: [], last_at: now },
};
let res = normalize(graph, null);
assert.equal(res.samples.at(-1).t, 4);
assert.equal(res.samples.at(-1).ts, (now - 100) * 1000);
assert.equal(res.samples[0].on, true);
assert.equal(res.samples.at(-1).on, true);
assert.equal(res.estimated, true);
const tracker = {
  meta: { now },
  stats: {},
  runs: [
    {
      start: now,
      job: "check",
      status: "ok",
      sum: { ts: now - 5, temp: 3.75 },
      steps: [{ n: "fetch", s: "ok", ms: 10, d: "private field" }],
    },
  ],
};
assert.equal(normalize(graph, tracker).samples.at(-1).t, 3.75);
assert(!JSON.stringify(normalizeRuns(tracker)).includes("private field"));
graph.status.incidents = ["device", "stuck_a"];
assert.equal(normalize(graph, tracker).samples.at(-1).t, 4);
assert.equal(normalize(graph, tracker).guard.probes[0].fixed, true);
graph.readings[1][4] = 4;
assert.equal(normalize(graph, null).samples.length, 1);
assert.equal(normalize(graph, null).guard.probes[2].fault, true);
graph.readings = [
  [now - 5000, 30, 31, 5, 0],
  [now, 30, 31, 3, 0],
];
assert(normalize(graph, null).samples.every((s) => s.on == null));
graph.meta.fridge = "b";
assert.equal(normalize(graph, null).samples[0].t, 31);
graph.meta.fridge = "x";
assert.throws(() => normalize(graph, null));
const f = { c: 4, A: 2, T: 100, r: 0.8, t0: 0 };
assert.equal(waveform(f, 0), 2);
assert.equal(waveform(f, 80), 6);
assert.equal(waveform(f, 100), 2);
console.log(
  "Passed source, timestamp, incident, probe, compressor, privacy and sawtooth assertions",
);
