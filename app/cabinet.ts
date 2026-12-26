import * as T from "three";

// Geometry only. Frost owns camera, overlays, telemetry and animation.
export function makeCabinet(parent:T.Group, display:T.Texture) {
  const root=new T.Group();
  root.position.y=-1.89;
  root.scale.setScalar(1.94);
  parent.add(root);
  const W = 1.0, H = 1.8, D = .85, t = .05, B = .09, M = .42;

  const opacity = {base:.55, shell:.75, item:.38, cold:.5, mech:.6, hot:.5};
  type Part = keyof typeof opacity;
  const materials = new Map<Part,T.LineBasicMaterial>();
  const panels = [0.035,0.08].map(value=>new T.MeshBasicMaterial({
    color:0x0a4a7a,transparent:true,opacity:value,depthWrite:false,side:T.DoubleSide
  }));
  function solid(g:T.BufferGeometry,tag:Part,x:number,y:number,z:number,group=root){
    let material=materials.get(tag);
    if(!material){
      material=new T.LineBasicMaterial({color:0x2fa8e8,transparent:true,opacity:opacity[tag],blending:T.AdditiveBlending,depthWrite:false});
      materials.set(tag,material);
    }
    const mesh=new T.Mesh(g,panels[tag==='shell'?0:1]);
    const edges=g instanceof T.TubeGeometry ? new T.WireframeGeometry(g) : new T.EdgesGeometry(g,g instanceof T.BoxGeometry?1:8);
    mesh.add(new T.LineSegments(edges,material));
    mesh.position.set(x,y,z);
    group.add(mesh);
    return mesh;
  }
  const box=(w:number,h:number,d:number,tag:Part,x:number,y:number,z:number,group=root)=>
    solid(new T.BoxGeometry(w,h,d),tag,x,y,z,group);
  [[-.4, -.33], [.4, -.33], [-.4, .33], [.4, .33]].forEach(([x, z]) => solid(new T.CylinderGeometry(.03, .035, B, 12), 'base', x, B / 2, z));

  // بدنه
  [[t, H, D, -W / 2 + t / 2, B + H / 2, 0], [t, H, D, W / 2 - t / 2, B + H / 2, 0], [W, H, t, 0, B + H / 2, -D / 2 + t / 2],
   [W, t, D, 0, B + H - t / 2, 0], [W, t, D, 0, B + t / 2, 0]].forEach(a => box(a[0], a[1], a[2], 'shell', a[3], a[4], a[5]));
  box(W - 2 * t, .02, D - t, 'shell', 0, B + M, -t / 2);
  for (let i = 0; i < 6; i++) box(W - 2 * t - .06, .02, .02, 'base', 0, B + t + .05 + i * .056, D / 2 - .012);   // گریل موتورخانه

  // Keep the paired Frost hinges.
  const dh=H-M-.03,dy=B+M+.015+dh/2;
  const hinges=[-1,1].map(side=>{
    const pivot=new T.Group();
    root.add(pivot);
    pivot.position.set(side*W/2,0,D/2);
    box((W-.01)/2,dh,.04,'shell',-side*W/4,dy,.02,pivot);
    return pivot;
  });
  // The readout stays on the cabinet as both glass doors swing out.
  const panel=new T.Mesh(new T.PlaneGeometry(.62,.22),new T.MeshBasicMaterial({map:display}));
  panel.position.set(0,B+H-.3,D/2-.015);
  root.add(panel);
  box(.028,.55,.028,'base',-.09,dy+.05,.07,hinges[1]);
  const load=new T.Group();
  root.add(load);
  // قفسه‌ها و وسایل
  const shelfY = [B + M + .4, B + M + .78, B + M + 1.14];
  shelfY.forEach(y => box(W - 2 * t - .02, .015, D - t - .12, 'shell', 0, y, -.03));
  const bottle = (x:number,y:number,z:number,r:number,h:number) => { solid(new T.CylinderGeometry(r, r, h, 14), 'item', x, y + h / 2, z,load); solid(new T.CylinderGeometry(r * .45, r * .55, h * .28, 10), 'item', x, y + h * 1.14,z,load); };
  const crate = (x:number,y:number,z:number,w:number,h:number,d:number) => box(w, h, d, 'item', x, y + h / 2,z,load);
  let y0 = shelfY[0] + .008;
  bottle(-.32, y0, 0, .04, .22); bottle(-.2, y0, .05, .035, .19); bottle(-.1, y0, -.03, .04, .22); crate(.17, y0, 0, .2, .15, .22); solid(new T.CylinderGeometry(.07, .07, .12, 18), 'item', .36, y0 + .06,.02,load);
  y0 = shelfY[1] + .008;
  crate(-.3, y0, .02, .16, .26, .16); crate(-.1, y0, 0, .1, .22, .1); crate(.12, y0, .03, .24, .1, .2); crate(.34, y0, -.02, .16, .17, .16);
  y0 = shelfY[2] + .008;
  crate(-.18, y0, 0, .34, .18, .26); crate(.24, y0, .02, .26, .14, .22); bottle(.4, y0, -.1, .035, .2);

  // اواپراتور
  const evap = new T.Group(); evap.position.set(0, B + H - t - .09, -.22); root.add(evap);
  box(W - 2 * t - .2, .05, .16, 'cold', 0, 0, 0, evap);
  for (let i = 0; i < 9; i++) box(.012, .06, .15, 'cold', -.33 + i * .082, -.04, 0, evap);
  // موتورخانه: کمپرسور، فن، کندانسور
  const comp = new T.Group(); comp.position.set(-.25, B + t + .17, -.1); root.add(comp);
  solid(new T.CylinderGeometry(.12, .13, .3, 24), 'mech', 0, 0, 0, comp);
  solid(new T.CylinderGeometry(.07, .09, .05, 20), 'mech', 0, .17, 0, comp);
  box(.06, .04, .05, 'mech', .07, .12, .1, comp);
  const fan = new T.Group(); fan.position.set(.22, B + t + .19, D / 2 - .17); root.add(fan);
  for (let i = 0; i < 5; i++) { const b = box(.1, .05, .006, 'mech', Math.cos(i / 5 * Math.PI * 2) * .075, Math.sin(i / 5 * Math.PI * 2) * .075, 0, fan); b.rotation.z = i / 5 * Math.PI * 2 + .5; b.rotation.x = .5; }
  solid(new T.CylinderGeometry(.03, .03, .03, 12).rotateX(Math.PI / 2), 'mech', 0, 0, 0, fan);
  solid(new T.TorusGeometry(.15, .008, 6, 36), 'mech', fan.position.x, fan.position.y, fan.position.z);
  const zig = []; for (let i = 0; i < 8; i++) zig.push(new T.Vector3((i % 2 ? .4 : -.4), B + t + .04 + i * .045, -D / 2 + t + .05));
  solid(new T.TubeGeometry(new T.CatmullRomCurve3(zig, false, 'catmullrom', .15), 90, .009, 5), 'hot', 0, 0, 0);

  // لوله‌های مبرد و ذرات جریان
  const supply = new T.CatmullRomCurve3([new T.Vector3(-.25, B + t + .34, -.1), new T.Vector3(-.25, B + M + .04, -.2), new T.Vector3(-.4, B + M + .25, -.33), new T.Vector3(-.4, B + H - .3, -.33), new T.Vector3(-.2, B + H - .14, -.28)]);
  const retn = new T.CatmullRomCurve3([new T.Vector3(.2, B + H - .14, -.28), new T.Vector3(.4, B + H - .3, -.33), new T.Vector3(.4, B + M + .25, -.33), new T.Vector3(.36, B + M + .04, -.3), new T.Vector3(.3, B + t + .2, -.33)]);
  solid(new T.TubeGeometry(supply, 48, .011, 5), 'cold', 0, 0, 0); solid(new T.TubeGeometry(retn, 48, .011, 5), 'hot', 0, 0, 0);

  const indicator=new T.MeshBasicMaterial();
  const led=new T.Mesh(new T.SphereGeometry(.022,16,16),indicator);
  led.position.set(W/2-.09,B+M-.05,D/2+.005);
  root.add(led);
  const curves=[supply,retn].map(curve=>new T.CatmullRomCurve3(curve.points.map(v=>v.clone().multiplyScalar(root.scale.x).add(root.position))));
  return {hinges,load,fan,indicator,curves,glass:panels[0],strip:materials.get('cold')!};
}
