import { latest, unpack, validChannel, type Channel } from "../../hiva";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store, max-age=0" };
async function read(path: string) {
  const response = await fetch("https://hivaindbackup.ir/wil/" + path, {
    cache: "no-store",
    redirect: "manual",
    signal: AbortSignal.timeout(8500),
  });
  if (!response.ok) throw Error("Hiva");
  return (await response.json()) as Record<string, unknown>;
}
async function column(key: string) {
  const data = await read(
    "arrayjsonv4.php?tname=test81mini&row=50&id=1112&in=" + key,
  );
  const rows = data[key];
  if (
    !Array.isArray(rows) ||
    rows.length > 50 ||
    !rows.every((r) => typeof r === "string")
  )
    throw Error("Archive");
  return rows as string[];
}
export async function GET(req: Request) {
  const query = new URL(req.url).searchParams;
  try {
    if (query.get("view") !== "history") {
      return Response.json(
        latest(await read("loglastjson81.php?id=1112"), Date.now()),
        { headers },
      );
    }
    const meter = query.get("meter") || "";
    const keys = new Set<Channel>(["C", "D", "E"]);
    if (validChannel(meter)) keys.add(meter);
    const columns: Partial<Record<Channel, string[]>> = {};
    const [time] = await Promise.all([
      column("TiME_DATE"),
      ...Array.from(keys, async (k) => {
        columns[k] = await column("input" + k).catch(() => []);
      }),
    ]);
    // Hourly blocks are newest-first. If a new hour rolled over, never shift an entire channel.
    const packet = unpack(time, columns, Date.now());
    if (
      !packet.rows.length ||
      !packet.rows.some((r) => r.inputs.C != null || r.inputs.D != null)
    )
      throw Error("No archive");
    return Response.json(packet, { headers });
  } catch {
    return Response.json({ error: "unavailable" }, { headers, status: 502 });
  }
}
