// Read-only bridge. The upstream does not expose a browser CORS header.
export const dynamic = "force-dynamic";
async function read(query: string) {
  const response = await fetch("https://alirahimpour.ir/?api=1&" + query, {
    cache: "no-store",
    signal: AbortSignal.timeout(10500),
  });
  if (!response.ok) throw Error("Upstream");
  const data = (await response.json()) as {
    ok: boolean;
    last?: { ts: number; temp: number };
    samples?: { ts: number; t: number; on: boolean }[];
    source?: string;
  };
  if (!data.ok) throw Error("Upstream");
  return data;
}
export async function GET() {
  const [raw, summary] = await Promise.all([
    read("twin=1").catch(() => null),
    read("ch=c").catch(() => null),
  ]);
  if (!raw && !summary)
    return Response.json({ error: "unavailable" }, { status: 502 });
  const samples: { ts: number; t: number; on?: boolean }[] = (
    raw?.samples ?? []
  ).map(({ ts, t, on }) => ({ ts, t, on }));
  const last = summary?.last;
  if (last && !samples.some((p) => p.ts === last.ts))
    samples.push({ ts: last.ts, t: last.temp });
  return Response.json(
    { samples, estimated: raw?.source !== "sensor" },
    { headers: { "Cache-Control": "no-store" } },
  );
}
