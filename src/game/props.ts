import * as THREE from 'three';
import { Batch, merge } from './geometry';
import { surf, type Surf } from './materials';
import { quality } from './quality';
import { glowTex, shadowTex, wireTex } from './textures';

const lazy = <T>(f: () => T) => {
  let v: T | undefined;
  return () => (v ??= f());
};

/* ---------- shared materials ---------- */
export const M = {
  chrome: lazy(() => surf({ color: '#c9d0d6', rough: 0.22, metal: 0.9 })),
  wire: lazy(() => surf({ map: wireTex(), color: '#dbe2e8', rough: 0.3, metal: 0.6, alphaTest: 0.4, side: THREE.DoubleSide })),
  red: lazy(() => surf({ color: '#e23b26', rough: 0.4 })),
  rubber: lazy(() => surf({ color: '#1e2023', rough: 0.85 })),
  glass: lazy(() => surf({ color: '#22313d', rough: 0.08, metal: 0.5 })),
  shadow: lazy(() => new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })),
  glow: lazy(() => glowTex()),
};

export function blobShadow(w: number, d: number) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), M.shadow());
  m.position.y = 0.015;
  m.renderOrder = 1;
  return m;
}

/* ---------- shopping cart: front is -z, length ~1.0 ---------- */
export const CART_LEN = 1.0;
const cartParts = lazy(() => {
  const b = new Batch();
  // tapered wire basket from 5 panels
  const panel = (pts: number[][], tu: number, tv: number) => {
    const g = new THREE.BufferGeometry();
    const [a, q, c, d] = pts;
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...q, ...c, ...a, ...c, ...d], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, tu, 0, tu, tv, 0, 0, tu, tv, 0, tv], 2));
    g.computeVertexNormals();
    return g;
  };
  const [bw, tw, y0, y1] = [0.21, 0.3, 0.5, 0.96];
  const [zf0, zf1, zb0, zb1] = [-0.42, -0.5, 0.3, 0.36];
  b.add('wire', panel([[-bw, y0, zb0], [-bw, y0, zf0], [-tw, y1, zf1], [-tw, y1, zb1]], 1.6, 1));
  b.add('wire', panel([[bw, y0, zf0], [bw, y0, zb0], [tw, y1, zb1], [tw, y1, zf1]], 1.6, 1));
  b.add('wire', panel([[-bw, y0, zf0], [bw, y0, zf0], [tw, y1, zf1], [-tw, y1, zf1]], 1, 1));
  b.add('wire', panel([[bw, y0, zb0], [-bw, y0, zb0], [-tw, y1, zb1], [tw, y1, zb1]], 1, 1));
  b.add('wire', panel([[-bw, y0, zf0], [-bw, y0, zb0], [bw, y0, zb0], [bw, y0, zf0]], 1.4, 0.8));
  const bar = (x1: number, y1b: number, z1: number, x2: number, y2: number, z2: number, r = 0.012, key = 'chrome') => {
    const v = new THREE.Vector3(x2 - x1, y2 - y1b, z2 - z1);
    const g = new THREE.CylinderGeometry(r, r, v.length(), 6);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize()));
    b.add(key, g, (x1 + x2) / 2, (y1b + y2) / 2, (z1 + z2) / 2);
  };
  for (const s of [-1, 1]) {
    bar(s * tw, y1, zf1, s * tw, y1, zb1);
    bar(s * 0.23, 0.14, -0.42, s * 0.25, 0.18, 0.4, 0.016);
    bar(s * 0.25, 0.18, 0.4, s * 0.27, 1.02, 0.47, 0.016);
    bar(s * bw, y0, zb0, s * 0.255, 0.45, 0.42);
    bar(s * bw, y0, zf0, s * 0.23, 0.16, -0.1);
  }
  bar(-tw, y1, zf1, tw, y1, zf1);
  bar(-0.23, 0.14, -0.42, 0.23, 0.14, -0.42, 0.016);
  bar(-0.3, 1.03, 0.47, 0.3, 1.03, 0.47, 0.024, 'red');
  b.box('red', 0, 0.86, zf1 - 0.012, 0.34, 0.11, 0.012);
  b.box('red', 0, 0.8, 0.31, 0.4, 0.2, 0.014);
  for (const x of [-0.23, 0.23])
    for (const z of [-0.4, 0.38]) {
      b.cyl('rubber', x, 0.065, z, 0.065, 0.035, 10, 0.065, 0, Math.PI / 2);
      b.box('chrome', x, 0.12, z, 0.05, 0.05, 0.05);
    }
  return (['wire', 'chrome', 'red', 'rubber'] as const).map((k) => ({ k, g: b.geometry(k) }));
});

export function makeCart(): THREE.Group {
  const g = new THREE.Group();
  for (const { k, g: geo } of cartParts()) {
    const m = new THREE.Mesh(geo, M[k]());
    m.castShadow = k !== 'wire';
    g.add(m);
  }
  g.add(blobShadow(0.95, 1.35));
  return g;
}

/* ---------- cart mule: ride-on tug ---------- */
export function makeMule() {
  const g = new THREE.Group();
  const yellow = surf({ color: '#ffc21a', rough: 0.35 });
  const beaconMat = surf({ color: '#ff8a1c', glow: '#ff7a00', glowI: 2 });
  const lamp = surf({ color: '#fff', glow: '#fff3cf', glowI: 1.4 });
  const b = new Batch();
  const hull = new THREE.Shape();
  hull.moveTo(-0.42, 0.75);
  hull.lineTo(0.42, 0.75);
  hull.quadraticCurveTo(0.5, 0.1, 0.36, -0.75);
  hull.lineTo(-0.36, -0.75);
  hull.quadraticCurveTo(-0.5, 0.1, -0.42, 0.75);
  const hg = new THREE.ExtrudeGeometry(hull, { depth: 0.2, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 }).rotateX(Math.PI / 2);
  b.add('yellow', hg, 0, 0.42, 0);
  b.box('yellow', 0, 0.68, -0.52, 0.56, 0.56, 0.28);
  b.box('rubber', 0, 0.5, 0.2, 0.7, 0.03, 0.9);
  b.box('rubber', 0, 0.26, -0.86, 0.86, 0.16, 0.12);
  b.cyl('chrome', 0, 1.15, -0.42, 0.028, 0.5, 8, 0.028, 0.25);
  b.add('rubber', new THREE.TorusGeometry(0.19, 0.022, 6, 18), 0, 1.38, -0.34, 0, -Math.PI / 2 + 0.6);
  for (const x of [-0.4, 0.4]) for (const z of [-0.5, 0.52]) b.cyl('rubber', x, 0.16, z, 0.16, 0.13, 14, 0.16, 0, Math.PI / 2);
  b.box('chrome', 0, 0.3, 0.92, 0.07, 0.05, 0.3);
  b.cyl('chrome', 0.3, 1.1, 0.68, 0.016, 1.3, 6);
  for (const x of [-0.18, 0.18]) b.box('lamp', x, 0.74, -0.67, 0.12, 0.09, 0.03);
  for (const m of b.build({ yellow, rubber: M.rubber(), chrome: M.chrome(), lamp }, { cast: ['yellow', 'rubber'] })) g.add(m);
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.12, 10), beaconMat);
  beacon.position.set(0.3, 1.8, 0.68);
  g.add(beacon, blobShadow(1.5, 2.3));
  const rider = makePerson({ shirt: '#2f8f4e', pants: '#2c3444', skin: '#c98d62', hair: '#2a1a12', vest: true });
  rider.root.position.set(0, 0.42, 0.22);
  rider.armL.rotation.x = rider.armR.rotation.x = -1.05;
  g.add(rider.root);
  return { root: g, beacon: beaconMat, rider };
}

/* ---------- people ---------- */
export interface PersonLook {
  shirt: string;
  pants: string;
  skin: string;
  hair: string;
  vest?: boolean;
  apron?: string;
}
export interface Person {
  root: THREE.Group;
  legL: THREE.Object3D;
  legR: THREE.Object3D;
  armL: THREE.Object3D;
  armR: THREE.Object3D;
  head: THREE.Object3D;
  walk: (phase: number, amp: number) => void;
}
const personMats = new Map<string, Surf>();
const pm = (c: string, rough = 0.8) => {
  let m = personMats.get(c);
  if (!m) personMats.set(c, (m = surf({ color: c, rough })));
  return m;
};
const limbGeo = lazy(() => ({
  leg: new THREE.CapsuleGeometry(0.085, 0.62, 3, 8).translate(0, -0.38, 0),
  shoe: new THREE.BoxGeometry(0.13, 0.09, 0.27).translate(0, -0.79, -0.05),
  arm: new THREE.CapsuleGeometry(0.056, 0.42, 3, 8).translate(0, -0.25, 0),
  hand: new THREE.SphereGeometry(0.062, 8, 6).translate(0, -0.55, 0),
  torso: new THREE.CapsuleGeometry(0.19, 0.34, 4, 12).scale(1.08, 1, 0.72),
  vest: new THREE.CapsuleGeometry(0.2, 0.26, 4, 12).scale(1.1, 1, 0.78),
  stripe: new THREE.CylinderGeometry(0.226, 0.226, 0.05, 14).scale(1, 1, 0.74),
  apron: new THREE.BoxGeometry(0.34, 0.62, 0.03),
  head: new THREE.SphereGeometry(0.135, 14, 11).scale(0.95, 1.12, 1),
  hair: new THREE.SphereGeometry(0.147, 14, 8, 0, Math.PI * 2, 0, 1.7).scale(0.97, 1.05, 1.02),
  nose: new THREE.SphereGeometry(0.022, 6, 5),
  eye: new THREE.SphereGeometry(0.016, 6, 5),
}));
/** Faces -z. */
export function makePerson(l: PersonLook): Person {
  const G = limbGeo();
  const root = new THREE.Group();
  const add = (p: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = true;
    p.add(o);
    return o;
  };
  const limb = (x: number, y: number) => {
    const o = new THREE.Group();
    o.position.set(x, y, 0);
    root.add(o);
    return o;
  };
  const legL = limb(-0.1, 0.84);
  const legR = limb(0.1, 0.84);
  for (const lg of [legL, legR]) {
    add(lg, G.leg, pm(l.pants));
    add(lg, G.shoe, pm('#f2efe8'));
  }
  add(root, G.torso, pm(l.shirt), 0, 1.13, 0);
  if (l.vest) {
    add(root, G.vest, pm('#ff6b12', 0.6), 0, 1.15, 0);
    const st = surf({ color: '#e8ff6a', glow: '#c9ff2e', glowI: 0.35 });
    add(root, G.stripe, st, 0, 1.08, 0);
    add(root, G.stripe, st, 0, 1.22, 0);
  }
  if (l.apron) add(root, G.apron, pm(l.apron), 0, 1.02, -0.155);
  const armL = limb(-0.255, 1.36);
  const armR = limb(0.255, 1.36);
  for (const a of [armL, armR]) {
    add(a, G.arm, pm(l.shirt));
    add(a, G.hand, pm(l.skin));
  }
  armL.rotation.z = -0.1;
  armR.rotation.z = 0.1;
  const head = limb(0, 1.62);
  add(head, G.head, pm(l.skin));
  add(head, G.hair, pm(l.hair), 0, 0.022, 0.014).rotation.x = 0.35;
  add(head, G.nose, pm(l.skin), 0, -0.01, -0.137);
  for (const x of [-0.048, 0.048]) add(head, G.eye, pm('#1b1512'), x, 0.022, -0.122);
  root.add(blobShadow(0.8, 0.8));
  return {
    root, legL, legR, armL, armR, head,
    walk(ph, amp) {
      const s = Math.sin(ph) * amp;
      legL.rotation.x = s;
      legR.rotation.x = -s;
    },
  };
}
export const LOOKS: PersonLook[] = [
  { shirt: '#e0563a', pants: '#34405a', skin: '#f0c3a0', hair: '#4b2a17' },
  { shirt: '#3b78c2', pants: '#5a5148', skin: '#8a5a3b', hair: '#17110e' },
  { shirt: '#f0b72f', pants: '#2b3b33', skin: '#c98d62', hair: '#20150f' },
  { shirt: '#7d5bb5', pants: '#23262e', skin: '#f3d0b4', hair: '#b06a2c' },
  { shirt: '#e9e4d8', pants: '#46618a', skin: '#5f3c28', hair: '#0f0c0b' },
  { shirt: '#3c9a78', pants: '#7a6a58', skin: '#e2ab84', hair: '#8e8b86' },
];

/* ---------- cars: front is -z ---------- */
export type CarKind = 'sedan' | 'suv';
interface CarGeo {
  body: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  dark: THREE.BufferGeometry;
  chrome: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
}
function carGeo(kind: CarKind): CarGeo {
  const suv = kind === 'suv';
  const W = suv ? 1.92 : 1.84;
  const L = 4.5;
  // side profile: x = towards the front, y = up
  const side = (pts: [number, number][], width: number, bevel: number) => {
    const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: quality.tier === 'low' ? 1 : 3 });
    return g.translate(0, 0, -(width - bevel * 2) / 2).rotateY(Math.PI / 2);
  };
  const h = suv ? 0.18 : 0;
  const body = side(
    [[-2.12, 0.34], [2.1, 0.34], [2.16, 0.56 + h * 0.5], [2.02, 0.74 + h], [0.95, 0.9 + h], [-1.7, 0.94 + h], [-2.14, 0.86 + h], [-2.2, 0.6]],
    W, 0.08,
  );
  const cabin: [number, number][] = suv
    ? [[1.0, 1.05], [0.28, 1.62], [-1.75, 1.64], [-2.05, 1.06]]
    : [[0.95, 0.88], [0.12, 1.38], [-0.98, 1.38], [-1.72, 0.92]];
  const roofPts: [number, number][] = suv
    ? [[0.3, 1.6], [0.2, 1.68], [-1.72, 1.7], [-1.84, 1.6]]
    : [[0.14, 1.36], [0.02, 1.43], [-0.92, 1.43], [-1.06, 1.36]];
  const glass = side(cabin, W - 0.22, 0.07);
  const roof = side(roofPts, W - 0.24, 0.05);
  const b = new Batch();
  const top = suv ? 1.62 : 1.38;
  const base = suv ? 1.08 : 0.9;
  for (const s of [-1, 1]) {
    b.box('body', s * (W / 2 - 0.115), (top + base) / 2, 0.42, 0.045, top - base, 0.09);
    b.box('body', s * (W / 2 + 0.09), base + 0.08, -0.72, 0.2, 0.13, 0.12);
    b.box('chrome', s * (W / 2 + 0.004), 0.76 + h, -0.05, 0.02, 0.03, 0.18);
    b.box('chrome', s * (W / 2 + 0.004), 0.76 + h, 0.95, 0.02, 0.03, 0.18);
    b.box('dark', s * (W / 2 - 0.01), 0.36, 0, 0.06, 0.12, 2.0);
    for (const z of [-1.36, 1.34]) {
      b.cyl('dark', s * (W / 2 - 0.12), 0.34, z, 0.34, 0.24, 18, 0.34, 0, Math.PI / 2);
      b.cyl('chrome', s * (W / 2 + 0.005), 0.34, z, 0.2, 0.02, 10, 0.2, 0, Math.PI / 2);
      b.add('dark', new THREE.TorusGeometry(0.38, 0.05, 5, 14, Math.PI), s * (W / 2 - 0.0), 0.36, z, Math.PI / 2);
    }
    b.box('head', s * 0.66, 0.68 + h * 0.8, -L / 2 + 0.06, 0.36, 0.13, 0.12);
    b.box('tail', s * 0.7, 0.76 + h, L / 2 + 0.005, 0.34, 0.13, 0.06);
  }
  b.box('dark', 0, 0.52, -L / 2 - 0.0, 1.0, 0.2, 0.1);
  b.box('chrome', 0, 0.56, L / 2 + 0.02, 0.44, 0.13, 0.03);
  return {
    body: merge([body, roof, b.geometry('body')]),
    glass,
    dark: b.geometry('dark'),
    chrome: b.geometry('chrome'),
    head: b.geometry('head'),
    tail: b.geometry('tail'),
  };
}
const carGeos: Record<CarKind, () => CarGeo> = { sedan: lazy(() => carGeo('sedan')), suv: lazy(() => carGeo('suv')) };
export const CAR_COLORS = ['#c8262b', '#1f5fae', '#f2f2ee', '#23262b', '#8b9aa6', '#2f7a57', '#e8a31c', '#5b2f77', '#d5d9dc'];
const paint = (color: string) => surf({ color, rough: 0.25, metal: 0.35 });

export function makeCar(kind: CarKind, color: string) {
  const g = carGeos[kind]();
  const root = new THREE.Group();
  const head = surf({ color: '#fff', glow: '#fff6da', glowI: 1.6 });
  const tail = surf({ color: '#8c1010', glow: '#ff1a10', glowI: 0.25 });
  const mats: [keyof CarGeo, THREE.Material][] = [['body', paint(color)], ['glass', M.glass()], ['dark', M.rubber()], ['chrome', M.chrome()], ['head', head], ['tail', tail]];
  for (const [k, m] of mats) {
    const o = new THREE.Mesh(g[k], m);
    o.castShadow = k === 'body' || k === 'glass';
    root.add(o);
  }
  root.add(blobShadow(2.9, 5.6));
  const halo = new THREE.SpriteMaterial({ map: M.glow(), color: '#ff2a18', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  for (const x of [-0.7, 0.7]) {
    const s = new THREE.Sprite(halo);
    s.scale.setScalar(1.1);
    s.position.set(x, 0.82, 2.36);
    root.add(s);
    const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: M.glow(), color: '#fff2c4', transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }));
    f.scale.setScalar(0.8);
    f.position.set(x * 0.94, 0.72, -2.4);
    root.add(f);
  }
  return {
    root,
    brake(v: number) {
      tail.emissiveIntensity = 0.25 + v * 3.2;
      halo.opacity = v * 0.75;
    },
  };
}

/** Static parked cars as instances. */
export function parkedCars(list: { x: number; z: number; ry: number; kind: CarKind; color: string }[]): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  const o = new THREE.Object3D();
  for (const kind of ['sedan', 'suv'] as const) {
    const mine = list.filter((c) => c.kind === kind);
    if (!mine.length) continue;
    const g = carGeos[kind]();
    const mats: [keyof CarGeo, THREE.Material][] = [
      ['body', paint('#ffffff')], ['glass', M.glass()], ['dark', M.rubber()], ['chrome', M.chrome()],
      ['head', surf({ color: '#e9eef2', rough: 0.2 })], ['tail', surf({ color: '#8c1010', rough: 0.3 })],
    ];
    for (const [k, m] of mats) {
      const im = new THREE.InstancedMesh(g[k], m, mine.length);
      mine.forEach((c, i) => {
        o.position.set(c.x, 0, c.z);
        o.rotation.set(0, c.ry, 0);
        o.updateMatrix();
        im.setMatrixAt(i, o.matrix);
        if (k === 'body') im.setColorAt(i, new THREE.Color(c.color));
      });
      im.castShadow = k === 'body' || k === 'glass';
      out.push(im);
    }
  }
  const sh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.9, 5.6).rotateX(-Math.PI / 2), M.shadow(), list.length);
  list.forEach((c, i) => {
    o.position.set(c.x, 0.015, c.z);
    o.rotation.set(0, c.ry, 0);
    o.updateMatrix();
    sh.setMatrixAt(i, o.matrix);
  });
  out.push(sh);
  return out;
}

/* ---------- paper bag, open top ---------- */
export const BAG = { w: 0.42, h: 0.46, d: 0.28 };
const bagGeo = lazy(() => {
  const g = new THREE.BoxGeometry(BAG.w, BAG.h, BAG.d, 4, 4, 2);
  // drop the lid
  const idx = Array.from(g.index!.array as ArrayLike<number>);
  const top = g.groups[2];
  idx.splice(top.start, top.count);
  g.clearGroups();
  g.setIndex(idx);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / BAG.h + 0.5;
    const k = 0.93 + y * 0.1;
    pos.setX(i, pos.getX(i) * k + Math.sin(y * 9 + pos.getZ(i) * 20) * 0.004);
    pos.setZ(i, pos.getZ(i) * k + Math.sin(y * 11 + pos.getX(i) * 14) * 0.005);
  }
  g.computeVertexNormals();
  return g.translate(0, BAG.h / 2, 0);
});
export function makeBag(map: THREE.Texture) {
  const mat = surf({ map, rough: 0.9, side: THREE.DoubleSide });
  const m = new THREE.Mesh(bagGeo(), mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return { mesh: m, mat };
}
