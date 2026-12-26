import * as T from "three";
import { makeCabinet } from "./cabinet";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { Point } from "./data";

export type MachineState = {
  reading?: Point;
  open: boolean;
  flat: boolean;
  hot: boolean;
  parts: boolean;
  scan: boolean;
  tone: string;
  stale?: boolean;
};
export function createScene(
  host: HTMLElement,
  state: { current: MachineState },
  thumbnail = false,
) {
  const renderer = new T.WebGLRenderer({
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  const canvas = renderer.domElement;
  host.appendChild(canvas);
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(26, 1, 0.05, 60);
  const controls = new OrbitControls(camera, canvas);
  controls.enabled = !thumbnail;
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.15;
  controls.minPolarAngle = 0.5;
  controls.maxPolarAngle = 2.28;
  controls.rotateSpeed = 0.75;
  const root = new T.Group();
  scene.add(root);
  const neon = (color:number)=>new T.MeshBasicMaterial({color});
  const ice=neon(0xacf5ff);
  const V = T.Vector3;
  function mesh(
    geo: T.BufferGeometry,
    m: T.Material,
    x: number,
    y: number,
    z: number,
    parent: T.Object3D = root,
  ) {
    const obj = new T.Mesh(geo, m);
    obj.position.set(x, y, z);
    parent.add(obj);
    return obj;
  }
  const box = (
    w: number,
    h: number,
    d: number,
    m: T.Material,
    x: number,
    y: number,
    z: number,
    parent: T.Object3D = root,
  ) => mesh(new T.BoxGeometry(w,h,d),m,x,y,z,parent);
  const ring = (
    r: number,
    w: number,
    m: T.Material,
    x: number,
    y: number,
    z: number,
  ) => mesh(new T.TorusGeometry(r, w, 8, 64), m, x, y, z);
  const dc = document.createElement("canvas");
  dc.width = 512;
  dc.height = 180;
  const tex = new T.CanvasTexture(dc);
  tex.colorSpace = T.SRGBColorSpace;
  const {hinges,load,fan,indicator,curves,glass,strip}=makeCabinet(root,tex);
  let lastText = "";
  function drawText() {
    const { reading, hot, stale } = state.current;
    const str = reading ? reading.t.toFixed(2) + " °C" : "— °C";
    if (lastText === str + hot + stale) return;
    lastText = str + hot + stale;
    const c = dc.getContext("2d")!;
    c.fillStyle = "#061525";
    c.fillRect(0, 0, 512, 180);
    c.font = stale ? "bold 94px Arial" : "bold 99px Arial";
    c.textAlign = "center";
    c.fillStyle = hot ? "#ff9867" : "#79f8ff";
    c.fillText(str, 256, stale ? 100 : 132);
    if (stale) {
      c.font = "bold 44px Arial";
      c.fillStyle = "#ffba59";
      c.fillText(reading ? "REPLAY" : "OFFLINE", 256, 157);
    }
    tex.needsUpdate = true;
  }
  const glowMat = new T.MeshBasicMaterial({
    transparent: true,
    opacity: 0.39,
    depthWrite: false,
    side: T.DoubleSide,
  });
  const region = box(1.71, 2.38, 1.015, glowMat, 0, 0.19, 0.02);
  const scanMat = new T.MeshBasicMaterial({
    transparent: true,
    opacity: 0.45,
    side: T.DoubleSide,
    depthWrite: false,
  });
  const sheet = box(1.735, 0.015, 1.04, scanMat, 0, 0.18, 0.025);
  const flows = curves.flatMap((curve) =>
    Array.from({ length: 7 }, (_, i) => ({
      curve,
      i,
      drop: mesh(new T.SphereGeometry(0.029, 8, 6), ice, 0, 0, 0),
    })),
  );
  const particles = new Float32Array(360);
  for (let i = 0; i < particles.length; i += 3) {
    particles[i] = (Math.random() - 0.5) * 1.57;
    particles[i + 1] = Math.random() * 2.15 - 0.95;
    particles[i + 2] = Math.random() * 0.77 - 0.29;
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.BufferAttribute(particles, 3));
  const frost = new T.Points(
    geo,
    new T.PointsMaterial({
      color: 0xa2edff,
      size: 0.018,
      transparent: true,
      opacity: 0.85,
    }),
  );
  root.add(frost);
  const glow = new T.PointLight(0x20caff, 3, 3);
  glow.position.set(0, 0.64, 0.28);
  root.add(glow);
  const grid = new T.GridHelper(12, 34, 0x14648a, 0x226685);
  grid.position.y = -1.9;
  grid.material.transparent = true;
  grid.material.opacity = 0.32;
  grid.visible = !thumbnail;
  scene.add(grid);
  for (const r of [1.23, 1.34, 1.53]) {
    const hoop = ring(
      r,
      r === 1.34 ? 0.009 : 0.004,
      neon(r === 1.34 ? 0x259ddb : 0x286485),
      0,
      -1.891,
      0,
    );
    hoop.rotation.x = -Math.PI / 2;
    hoop.visible = !thumbnail;
    scene.add(hoop);
  }
  let distance = 10,
    previous = 0;
  function reset() {
    camera.position
      .set(-0.42, 0.235, 0.89)
      .normalize()
      .multiplyScalar(distance);
    controls.target.set(0, -0.08, 0);
    controls.update();
  }
  function resize() {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const old = distance;
    distance = (thumbnail ? 9.55 : 10.4) * Math.max(1, 0.77 / camera.aspect);
    controls.minDistance = distance * 0.49;
    controls.maxDistance = distance * 1.65;
    camera.position.multiplyScalar(distance / old);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  reset();
  const joints = thumbnail ? [] : [
    { key: "temperature", pos: new V(0.648, 0.85, 0.39), right: true },
    { key: "compressor", pos: new V(-0.485, -1.29, -0.194), right: false },
    { key: "evaporator", pos: new V(-0.42, 1.50, -0.43), right: false },
    { key: "coolant", pos: new V(0.78, -0.4, -0.64), right: true },
  ].map((j) => ({
    ...j,
    group: host.parentElement!.querySelector<SVGGElement>(
      '[data-joint="' + j.key + '"]',
    )!,
    label: host.parentElement!.querySelector<HTMLElement>("." + j.key)!,
  }));
  const anchor = new V();
  let dirty = true;
  const invalidate = () => {
    dirty = true;
  };
  controls.addEventListener("change", invalidate);
  const tagObserver = new ResizeObserver(invalidate);
  for (const j of joints) tagObserver.observe(j.label);
  tagObserver.observe(host);
  function connect() {
    const w = host.clientWidth,
      h = host.clientHeight;
    for (const { pos, label, group, right } of joints) {
      anchor.copy(pos).project(camera);
      const x = ((anchor.x + 1) * w) / 2,
        y = ((1 - anchor.y) * h) / 2;
      const show =
        !!label.offsetWidth && x > 3 && x < w - 3 && y > 3 && y < h - 3;
      group.style.visibility = show ? "visible" : "hidden";
      if (!show) continue;
      const cx = label.offsetLeft + (right ? 0 : label.offsetWidth),
        cy = label.offsetTop + label.offsetHeight / 2;
      const elbow =
        cx + (right ? -1 : 1) * Math.min(18, Math.abs(cx - x) * 0.5);
      group.firstElementChild!.setAttribute(
        "d",
        "M" + cx + " " + cy + " H" + elbow + " L" + x + " " + y,
      );
      for (const c of group.querySelectorAll("circle")) {
        c.setAttribute("cx", String(x));
        c.setAttribute("cy", String(y));
      }
    }
  }
  let t = 0,
    f = 0,
    wasFlat = false,
    prevParts = false;
  function loop(now: number) {
    f = requestAnimationFrame(loop);
    if (document.hidden || now - previous < 25) return;
    const dt = Math.min(0.07, (now - previous) / 1000);
    previous = now;
    t += dt;
    const { open, reading, flat, hot, scan, stale, parts } = state.current;
    load.visible = !parts && !(scan && reading);
    region.visible = sheet.visible = scan && !!reading;
    sheet.position.y = 0.17 + 1.145 * Math.sin(t * 1.52);
    const tone = state.current.tone;
    glowMat.color.set(tone);
    scanMat.color.set(tone);
    indicator.color.set(
      !reading ? 0x68788a : stale ? 0xffbc41 : hot ? 0xff5333 : 0x30ddbc,
    );
    glow.color.set(scan && reading ? tone : 0x20caff);
    glass.opacity = scan ? 0.016 : 0.035;
    if (flat) {
      wasFlat = true;
      return;
    }
    if (wasFlat || prevParts !== state.current.parts) {
      dirty = true;
      wasFlat = false;
      prevParts = state.current.parts;
    }
    for (const h of hinges) h.visible = !state.current.parts || open;
    const on = reading?.on === true;
    strip.color.set(reading?.on == null ? 0x7d91a5 : on ? 0x8bfaff : 0x438db8);
    glow.intensity =
      scan && reading ? 4.5 : on ? 3.5 : reading?.on == null ? 0.38 : 0.55;
    frost.visible = on;
    if (on) {
      fan.rotation.z -= dt * 11;
      for (let i = 1; i < particles.length; i += 3) {
        particles[i] -= dt * (0.24 + 0.12 * Math.sin(i));
        if (particles[i] < -0.96) particles[i] = 1.2;
      }
      geo.attributes.position.needsUpdate = true;
    }
    for (const d of flows) {
      d.drop.visible = on;
      if (on) d.curve.getPointAt((t * 0.21 + d.i / 7) % 1, d.drop.position);
    }
    hinges.forEach((pivot, i) => {
      pivot.rotation.y +=
        ((open ? (i ? 1.66 : -1.66) : 0) - pivot.rotation.y) *
        (1 - Math.exp(-7 * dt));
    });
    drawText();
    controls.update();
    renderer.render(scene, camera);
    if (dirty) {
      connect();
      dirty = false;
    }
  }
  f = requestAnimationFrame(loop);
  return {
    reset,
    zoom(factor: number) {
      camera.position
        .sub(controls.target)
        .multiplyScalar(factor)
        .add(controls.target);
      controls.update();
    },
    dispose() {
      cancelAnimationFrame(f);
      observer.disconnect();
      tagObserver.disconnect();
      controls.dispose();
      scene.traverse((o) => {
        if (
          o instanceof T.Mesh ||
          o instanceof T.Points ||
          o instanceof T.Line
        ) {
          o.geometry.dispose();
          for (const m of [o.material].flat()) m.dispose();
        }
      });
      tex.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
