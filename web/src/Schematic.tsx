import type { Reading } from "./api";
import { useText } from "./text";

/** Flat view of the cabinet; also the fallback where WebGL is not available. */
export function Schematic({ reading, open }: { reading: Reading | null; open: boolean }) {
  const { num, t } = useText();
  const cooling = reading?.on === true;
  return (
    <svg className="schematic" viewBox="0 0 240 340" role="img" aria-label={t("flat")} data-cooling={cooling}>
      <rect className="body" x="30" y="10" width="180" height="320" rx="10" />
      <rect className="inside" x="44" y="50" width="152" height="210" />
      {[105, 160, 215].map((y) => <line key={y} x1="44" x2="196" y1={y} y2={y} />)}
      {open ? <path className="door" d="M196 50L232 30V282L196 260Z" /> : <rect className="door" x="44" y="50" width="152" height="210" />}
      <text x="120" y="35">{reading ? num(reading.t) + "°C" : "—"}</text>
      <rect className="compressor" x="70" y="275" width="56" height="40" rx="14" />
      <circle className="fan" cx="166" cy="295" r="20" />
      <text x="120" y="92">{reading?.on == null ? "" : t(cooling ? "cooling" : "resting")}</text>
    </svg>
  );
}
