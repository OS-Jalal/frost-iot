import type { Packet, Raw } from "./device";

// Simulated device: one reading every 2 minutes, and the same time always gives the same reading.
const step = 120000,
  hour = 3600000;

/** Repeatable noise in [-1, 1]. */
function noise(slot: number, salt: number) {
  const v = Math.sin(slot * 12.9898 + salt * 78.233) * 43758.5453;
  return (v - Math.floor(v)) * 2 - 1;
}

function reading(slot: number): Raw | undefined {
  const ts = slot * step;
  if (ts % (17 * hour) < 0.25 * hour) return; // offline for 15 minutes every 17 hours

  // 40-minute compressor cycle: slow rise, fast drop. The door is left open every 9 hours.
  const u = (ts % (40 * 60000)) / (40 * 60000);
  const wave = u < 0.7 ? u / 0.7 : (1 - u) / 0.3;
  const door = (ts % (9 * hour)) / (40 * 60000);
  const open = door < 1 ? 3.2 * Math.sin(Math.PI * door) : 0;
  const cabin = 3 + 3.4 * wave + open + 0.02 * noise(slot, 1);
  return {
    ts,
    inputs: {
      A: Math.round(2300 + 40 * noise(slot, 2)),
      C: Math.round(cabin * 100),
      D: Math.round((cabin + 0.6 + 0.05 * noise(slot, 3)) * 100),
      E: Math.round((52 + 6 * wave + noise(slot, 4)) * 100),
      F: Math.round((u >= 0.7 ? 178 : 8) + 2 * noise(slot, 5)),
    },
  };
}

export function simulatedLatest(now: number): Packet {
  let slot = Math.floor(now / step);
  let row = reading(slot);
  while (!row) row = reading(--slot);
  return { rows: [row], checked: now, delay: 0 };
}

export function simulatedHistory(now: number): Packet {
  const rows: Raw[] = [];
  for (let t = now - 48 * hour; t <= now; t += step) {
    const row = reading(Math.floor(t / step));
    if (row) rows.push(row);
  }
  return { rows, checked: now, missing: [] };
}
