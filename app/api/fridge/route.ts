import { normalize, normalizeRuns } from "../../fridge";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, max-age=0" };
async function read(path: "graph_data" | "tracker_data", hours: number) {
  const res = await fetch(
    `https://fridge.aliasgharjalalieh.ir/${path}.php?hours=${hours}`,
    {
      cache: "no-store",
      signal: AbortSignal.timeout(10500),
      redirect: "manual",
    },
  );
  if (!res.ok) throw Error();
  return res.json();
}
export async function GET(req: Request) {
  const query = new URL(req.url).searchParams,
    hours = Number(query.get("hours"));
  try {
    if (query.get("view") === "runs") {
      return Response.json(
        normalizeRuns(
          await read("tracker_data", [6, 24, 48].includes(hours) ? hours : 24),
        ),
        { headers },
      );
    }
    const [graph, tracker] = await Promise.all([
      read("graph_data", [2, 6, 24].includes(hours) ? hours : 24),
      read("tracker_data", 6).catch(() => null),
    ]);
    return Response.json(normalize(graph, tracker), { headers });
  } catch {
    return Response.json({ error: "unavailable" }, { headers, status: 502 });
  }
}
