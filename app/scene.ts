import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { Point } from "./data";

export type MachineState = {
  reading?: Point;
  open: boolean;
  flat: boolean;
  hot: boolean;
  parts: boolean;
};
export function createScene(
  host: HTMLDivElement,
  state: { current: MachineState },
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
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.15;
  controls.minPolarAngle = 0.5;
  controls.maxPolarAngle = 2.28;
  controls.rotateSpeed = 0.75;
  const root = new T.Group();
  scene.add(root);
  const mat = (color: number, metalness = 0.13, roughness = 0.45) =>
    new T.MeshStandardMaterial({ color, metalness, roughness });
  const neon = (color: number) => new T.MeshBasicMaterial({ color });
  const frame = mat(0x7196bc, 0.42),
    edge = mat(0xc0e2ff, 0.45),
    steel = mat(0x354e6b, 0.35),
    wall = mat(0x183953),
    black = mat(0x081525),
    rubber = mat(0x030a14),
    aluminum = mat(0x98acc4, 0.55),
    copper = mat(0xf28143, 0.39);
  const blue = neon(0x28c5ff),
    ice = neon(0xacf5ff),
    orange = neon(0xff9859),
    strip = neon(0x77edff);
  const glass = new T.MeshPhongMaterial({
    color: 0x469dd0,
    transparent: true,
    opacity: 0.145,
    shininess: 90,
    depthWrite: false,
    side: T.DoubleSide,
  });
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
    r = 0,
  ) =>
    mesh(
      r ? new RoundedBoxGeometry(w, h, d, 2, r) : new T.BoxGeometry(w, h, d),
      m,
      x,
      y,
      z,
      parent,
    );
  const tube = (
    coords: number[][],
    m: T.Material,
    r = 0.022,
    parent: T.Object3D = root,
  ) => {
    const spline = new T.CatmullRomCurve3(
      coords.map((p) => new V(...p)),
      false,
      "catmullrom",
      0.28,
    );
    mesh(new T.TubeGeometry(spline, 80, r, 8), m, 0, 0, 0, parent);
    return spline;
  };
  const ring = (
    r: number,
    w: number,
    m: T.Material,
    x: number,
    y: number,
    z: number,
  ) => mesh(new T.TorusGeometry(r, w, 8, 64), m, x, y, z);
  const light = (
    color: number,
    intensity: number,
    x: number,
    y: number,
    z: number,
  ) => {
    const l = new T.DirectionalLight(color, intensity);
    l.position.set(x, y, z);
    scene.add(l);
  };
  scene.add(new T.HemisphereLight(0xdceeff, 0x709bce, 1.3));
  light(0xfffaff, 2.4, -5, 7, 5);
  light(0x50caff, 2.2, 4, 2, 2);
  light(0x84b9ff, 3, -2, 3, -5);
  // Brushed-steel outer shell and insulated liner
  box(1.94, 3.54, 0.12, wall, 0, 0, -0.56, root, 0.055);
  for (const side of [-1, 1]) {
    const x = side * 0.937;
    box(0.12, 3.52, 1.2, steel, x, 0, 0, root, 0.045);
    box(0.018, 3.29, 1.05, frame, x + side * 0.06, 0, 0, root, 0.009);
    for (const z of [-0.54, 0.54])
      box(0.024, 3.36, 0.018, edge, x + side * 0.063, 0, z);
    box(0.056, 3.35, 0.04, edge, side * 0.95, 0, 0.597);
    box(0.026, 2.48, 0.04, strip, side * 0.858, 0.23, 0.49);
    for (const z of [-0.4, 0.4])
      mesh(
        new T.CylinderGeometry(0.085, 0.095, 0.135, 24),
        black,
        x * 0.9,
        -1.81,
        z,
      );
    for (let i = 0; i < 8; i++)
      box(0.026, 0.024, 0.52, black, side * 1.012, -1.04 - i * 0.065, -0.16);
  }
  for (const y of [1.71, -1.708, -1.055])
    box(2, 0.125, 1.26, frame, 0, y, 0, root, 0.04);
  box(1.97, 0.31, 1.23, steel, 0, 1.59, 0, root, 0.05);
  box(1.89, 0.245, 0.06, black, 0, 1.593, 0.623, root, 0.03);
  for (let i = 0; i < 17; i++)
    box(0.024, 0.135, 0.02, frame, -0.83 + i * 0.047, 1.59, 0.66);
  const dc = document.createElement("canvas");
  dc.width = 512;
  dc.height = 180;
  const tex = new T.CanvasTexture(dc);
  tex.colorSpace = T.SRGBColorSpace;
  mesh(
    new T.PlaneGeometry(0.58, 0.195),
    new T.MeshBasicMaterial({ map: tex }),
    0.52,
    1.59,
    0.66,
  );
  let lastText = "";
  function drawText() {
    const { reading, hot } = state.current;
    const str = reading ? reading.t.toFixed(1) + " °C" : "— °C";
    if (lastText === str + hot) return;
    lastText = str + hot;
    const c = dc.getContext("2d")!;
    c.fillStyle = "#061525";
    c.fillRect(0, 0, 512, 180);
    c.font = "bold 112px Arial";
    c.textAlign = "center";
    c.fillStyle = hot ? "#ff9867" : "#79f8ff";
    c.fillText(str, 256, 132);
    tex.needsUpdate = true;
  }
  // Evaporator and wire shelves
  box(1.59, 0.18, 0.51, black, 0, 1.325, -0.2, root, 0.04);
  for (let k = 0; k < 23; k++)
    box(0.033, 0.115, 0.45, aluminum, (k - 11) * 0.064, 1.296, -0.154);
  box(1.47, 0.026, 0.057, ice, 0, 1.224, 0.076);
  for (let i = 0; i < 10; i++)
    box(0.025, 2.1, 0.035, steel, (i - 4.5) * 0.136, 0.122, -0.49);
  for (let j = 0; j < 4; j++) {
    const y = -0.9 + j * 0.525;
    box(1.735, 0.035, 0.94, glass, 0, y, 0.009);
    box(1.748, 0.046, 0.039, edge, 0, y, 0.476);
    box(1.728, 0.009, 0.012, blue, 0, y + 0.021, 0.499);
    for (let i = 0; i < 15; i++)
      box(0.01, 0.012, 0.88, frame, (i - 7) * 0.105, y, 0.016);
    for (const x of [-0.85, 0.85])
      box(0.04, 0.053, 0.91, steel, x, y - 0.02, 0);
  }
  // Separate glass doors on actual hinges
  const hinges = [-1, 1].map((side) => {
    const pivot = new T.Group();
    pivot.position.set(0.9 * side, 0.193, 0.635);
    root.add(pivot);
    box(0.86, 2.31, 0.016, glass, -side * 0.448, 0, 0, pivot);
    for (const x of [0.027, 0.873])
      box(0.054, 2.45, 0.09, steel, -side * x, 0, 0, pivot, 0.014);
    for (const y of [1.185, -1.185])
      box(0.88, 0.082, 0.09, frame, -side * 0.45, y, 0.002, pivot, 0.01);
    box(0.022, 2.28, 0.018, ice, -side * 0.058, 0, 0.032, pivot);
    for (const y of [-0.29, 0.29])
      box(0.05, 0.04, 0.125, black, -side * 0.79, y, 0.082, pivot);
    box(0.048, 0.643, 0.067, aluminum, -side * 0.79, 0, 0.15, pivot, 0.019);
    return pivot;
  });
  // Compressor, copper manifold, fan and fan guard
  box(1.73, 0.54, 0.32, black, 0, -1.38, -0.31);
  for (let i = 0; i < 8; i++)
    box(1.63, 0.023, 0.043, copper, 0, -1.57 + i * 0.058, -0.12);
  const motor = mesh(
    new T.CapsuleGeometry(0.181, 0.153, 8, 32),
    steel,
    -0.435,
    -1.385,
    0.285,
  );
  motor.scale.y = 0.94;
  for (const y of [-1.456, -1.32])
    mesh(
      new T.CylinderGeometry(0.19, 0.19, 0.02, 36),
      aluminum,
      -0.435,
      y,
      0.285,
    );
  box(0.24, 0.065, 0.1, black, -0.435, -1.353, 0.451);
  box(0.14, 0.02, 0.02, strip, -0.435, -1.35, 0.51);
  tube(
    [
      [-0.35, -1.2, 0.3],
      [-0.21, -1.2, 0.3],
      [-0.16, -1.29, 0.32],
      [-0.16, -1.54, 0.36],
      [-0.08, -1.58, 0.36],
      [0.66, -1.58, -0.06],
    ],
    copper,
    0.026,
  );
  const fan = new T.Group();
  root.add(fan);
  fan.position.set(0.409, -1.38, 0.41);
  mesh(
    new T.CylinderGeometry(0.25, 0.25, 0.07, 48),
    rubber,
    0.409,
    -1.38,
    0.332,
  ).rotation.x = Math.PI / 2;
  ring(0.247, 0.017, frame, 0.409, -1.38, 0.43);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * 2 * Math.PI;
    const blade = mesh(
      new T.SphereGeometry(1, 14, 10),
      aluminum,
      0.132 * Math.cos(a),
      0.132 * Math.sin(a),
      0,
      fan,
    );
    blade.scale.set(0.101, 0.044, 0.014);
    blade.rotation.z = a + 0.5;
  }
  mesh(
    new T.CylinderGeometry(0.056, 0.056, 0.02, 32),
    blue,
    0.409,
    -1.38,
    0.439,
  ).rotation.x = Math.PI / 2;
  for (const radius of [0.109, 0.18, 0.222])
    ring(radius, 0.004, steel, 0.409, -1.38, 0.465);
  for (const i of [-1, 1])
    box(0.014, 0.49, 0.01, steel, 0.409, -1.38, 0.47).rotation.z = i * 0.78;
  // Refrigerant circulation
  const supply = tube(
    [
      [-0.51, -1.26, 0.32],
      [-0.78, -1.27, 0.33],
      [-0.82, -1.08, 0.32],
      [-0.82, 1.14, -0.16],
      [-0.68, 1.24, -0.16],
    ],
    blue,
    0.023,
  );
  const back = tube(
    [
      [0.7, 1.24, -0.19],
      [0.82, 1.12, -0.2],
      [0.82, -1.19, 0.25],
      [0.78, -1.49, 0.22],
      [0.72, -1.51, -0.1],
    ],
    orange,
    0.023,
  );
  const flows = [supply, back].flatMap((curve) =>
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
    distance = 10.4 * Math.max(1, 0.77 / camera.aspect);
    controls.minDistance = distance * 0.49;
    controls.maxDistance = distance * 1.65;
    camera.position.multiplyScalar(distance / old);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  reset();
  const joints = [
    { key: "temperature", pos: new V(0.648, 0.85, 0.39), right: true },
    { key: "compressor", pos: new V(-0.435, -1.35, 0.51), right: false },
    { key: "evaporator", pos: new V(-0.42, 1.22, 0.04), right: false },
    { key: "coolant", pos: new V(0.82, -0.4, 0.06), right: true },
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
    const { open, reading, flat } = state.current;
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
    glow.intensity = on ? 3.5 : reading?.on == null ? 0.04 : 0.55;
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
