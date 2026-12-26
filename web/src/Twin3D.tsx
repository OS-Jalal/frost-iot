import { useEffect, useRef, useState } from "react";
import { DoorOpen, Layers, ScanLine, RotateCcw, Square } from "lucide-react";
import { Schematic } from "./Schematic";
import type { createScene, MachineState } from "../../app/scene";
import type { Reading } from "./api";
import { useText } from "./text";

/** The single 3D cabinet used by the app. Loaded lazily; the page works without WebGL. */
export default function Twin3D({ reading, stale, low, high }: { reading: Reading | null; stale: boolean; low: number; high: number }) {
  const { t, num } = useText();
  const [open, door] = useState(false), [parts, inspect] = useState(false), [scan, thermal] = useState(false);
  const [failed, fail] = useState(false), [flat, flatten] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<ReturnType<typeof createScene> | null>(null);
  const ratio = reading ? Math.max(0, Math.min(1, (reading.t - low + (high - low) * 0.25) / ((high - low) * 1.5))) : 0;
  const state = useRef<MachineState>(null!);
  state.current = {
    reading: reading ? { ts: reading.ts * 1000, t: reading.t, on: reading.on ?? undefined } : undefined,
    open, parts, scan, stale, flat: false, hot: !!reading && reading.t > high,
    tone: "hsl(" + Math.round(235 - ratio * 235) + ",92%,53%)",
  };
  useEffect(() => {
    let dead = false;
    const node = host.current!;
    // The wheel scrolls the page instead of zooming the model; pinch still zooms.
    const wheel = (e: WheelEvent) => e.stopPropagation();
    node.addEventListener("wheel", wheel, { capture: true });
    import("../../app/scene").then(({ createScene }) => {
      if (dead) return;
      scene.current = createScene(node, state);
      const canvas = node.querySelector("canvas");
      if (canvas) canvas.style.touchAction = "pan-y";
    }).catch((e) => { console.error("3D view unavailable", e); fail(true); });
    return () => { dead = true; node.removeEventListener("wheel", wheel, { capture: true }); scene.current?.dispose(); scene.current = null; };
  }, []);
  if (failed) return <div className="twin"><Schematic reading={stale ? null : reading} open={false} /></div>;
  return (
    <div className="twin">
      {/* The scene links each label to its part, and expects all four anchors beside its host. */}
      {flat && <Schematic reading={stale ? null : reading} open={open} />}
      <div className="stageWrap" dir="ltr" hidden={flat}>
        <div className="stage" ref={host} />
        <svg className="leaders" aria-hidden="true">
          {["temperature", "compressor", "evaporator", "coolant"].map((k) => (
            <g key={k} data-joint={k}><path /><circle r="3" /></g>
          ))}
        </svg>
        <span className="tag3d temperature">{reading && !stale ? num(reading.t) + "°C" : "—"}</span>
        <span className="compressor" hidden /><span className="evaporator" hidden /><span className="coolant" hidden />
      </div>
      <div className="twinTools">
        <button aria-pressed={open} onClick={() => door(!open)}><DoorOpen />{t(open ? "closeDoor" : "openDoor")}</button>
        <button aria-pressed={parts} onClick={() => { inspect(!parts); thermal(false); }}><Layers />{t("parts")}</button>
        <button aria-pressed={scan} onClick={() => { thermal(!scan); inspect(false); }}><ScanLine />{t("thermal")}</button>
        <button aria-pressed={flat} onClick={() => flatten(!flat)}><Square />{t("flat")}</button>
        <button onClick={() => scene.current?.reset()} aria-label={t("reset")} title={t("reset")}><RotateCcw /></button>
      </div>
      <p className="hint">{t("modelNote")}</p>
    </div>
  );
}
