import { demo, deviceId, historyUrl, latestUrl } from "./config.ts";
import { simulatedHistory, simulatedLatest } from "./demo.ts";
import {
  latest,
  unpack,
  validChannel,
  type Channel,
  type Packet,
} from "./device.ts";

async function read(url: string, signal: AbortSignal) {
  const r = await fetch(url.replaceAll("{id}", encodeURIComponent(deviceId)), {
    cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(8500)]),
  });
  if (!r.ok) throw Error("Unavailable");
  return (await r.json()) as Record<string, unknown>;
}

async function column(input: string, signal: AbortSignal) {
  const rows = (await read(historyUrl.replaceAll("{input}", input), signal))[
    input
  ];
  if (!Array.isArray(rows) || !rows.every((r) => typeof r === "string"))
    throw Error("Malformed");
  return rows as string[];
}

export const load = {
  async latest(signal: AbortSignal): Promise<Packet> {
    if (demo) return simulatedLatest(Date.now());
    return latest(await read(latestUrl, signal), Date.now(), deviceId);
  },
  async history(meter: string, signal: AbortSignal): Promise<Packet> {
    if (demo) return simulatedHistory(Date.now());
    const keys = new Set<Channel>(["C", "D", "E"]);
    if (validChannel(meter)) keys.add(meter);
    const columns: Partial<Record<Channel, string[]>> = {};
    const [time] = await Promise.all([
      column("TiME_DATE", signal),
      ...Array.from(keys, async (k) => {
        columns[k] = await column("input" + k, signal).catch(() => []);
      }),
    ]);
    const packet = unpack(time, columns, Date.now());
    if (!packet.rows.some((r) => r.inputs.C != null || r.inputs.D != null))
      throw Error("No history");
    return packet;
  },
};
