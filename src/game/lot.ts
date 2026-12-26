import * as THREE from 'three';
import { Batch } from './geometry';
import { surf } from './materials';
import { DOOR_X, HALF_W, type Rect } from './market';
import { CAR_COLORS, makeCar, parkedCars, type CarKind } from './props';
import { quality } from './quality';
import { asphaltTex, bannerSign, brickTex, concreteTex, grassTex, rng } from './textures';

export const LOT = { x0: -36, x1: 36, z0: 5, z1: 58 };
/** Glowing drop zone in front of the doors. */
export const BAY: Rect = { x0: -6.4, x1: -1.4, z0: 1, z1: 5.6 };

export interface Pole {
  x: number;
  z: number;
  r: number;
}
interface Car {
  root: THREE.Group;
  brake: (v: number) => void;
  loop: number;
  s: number;
  v: number;
  max: number;
  stuck: number;
  honk: number;
  b: number;
}

export interface Obstacle {
  x: number;
  z: number;
  r: number;
}

/** Rounded rectangle circuit sampled at even spacing. */
class Loop {
  pts: THREE.Vector2[] = [];
  length: number;
  static STEP = 0.5;
  constructor(corners: [number, number][], radius: number) {
    const path = new THREE.CurvePath<THREE.Vector2>();
    const n = corners.length;
    const v = corners.map(([x, z]) => new THREE.Vector2(x, z));
    const cut = (a: THREE.Vector2, b: THREE.Vector2) => a.clone().add(b.clone().sub(a).setLength(radius));
    for (let i = 0; i < n; i++) {
      const p = v[i];
      const a = cut(p, v[(i + n - 1) % n]);
      const b = cut(p, v[(i + 1) % n]);
      path.add(new THREE.QuadraticBezierCurve(a, p, b));
      path.add(new THREE.LineCurve(b, cut(v[(i + 1) % n], p)));
    }
    this.length = path.getLength();
    const k = Math.round(this.length / Loop.STEP);
    this.pts = path.getSpacedPoints(k).slice(0, k);
  }
  at(s: number, out: THREE.Vector2) {
    const n = this.pts.length;
    const f = (((s / this.length) % 1) + 1) % 1 * n;
    const i = Math.floor(f);
    return out.lerpVectors(this.pts[i % n], this.pts[(i + 1) % n], f - i);
  }
}

export class Lot {
  root = new THREE.Group();
  /** curbs and islands: hard for the mule */
  curbs: Rect[] = [];
  parked: Rect[] = [];
  poles: Pole[] = [];
  /** good places for stray carts */
  spots: THREE.Vector2[] = [];
  cars: Car[] = [];
  private loops: Loop[] = [];
  private tmp = new THREE.Vector2();
  private tmp2 = new THREE.Vector2();

  constructor() {
    this.build();
  }

  private build() {
    const r = rng(41);
    const b = new Batch();
    const trees: [number, number, number][] = [];
    const curbBox = (x0: number, x1: number, z0: number, z1: number, fill: string | null = 'grass') => {
      b.box('curb', (x0 + x1) / 2, 0.08, (z0 + z1) / 2, x1 - x0, 0.17, z1 - z0);
      if (fill) b.box(fill, (x0 + x1) / 2, 0.13, (z0 + z1) / 2, x1 - x0 - 0.36, 0.12, z1 - z0 - 0.36, 4);
      this.curbs.push({ x0, x1, z0, z1 });
    };

    /* ground */
    const asphalt = asphaltTex();
    asphalt.repeat.set(9, 7);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(74, 55).rotateX(-Math.PI / 2), surf({ map: asphalt, rough: 0.95 }));
    ground.position.set(0, -0.005, 32.5);
    ground.receiveShadow = true;
    this.root.add(ground);
    const conc = concreteTex();
    conc.repeat.set(24, 2.5);
    const walk = new THREE.Mesh(new THREE.PlaneGeometry(74, 5).rotateX(-Math.PI / 2), surf({ map: conc, rough: 0.9 }));
    walk.position.set(0, 0, 2.5);
    walk.receiveShadow = true;
    this.root.add(walk);
    const grass = grassTex();
    grass.repeat.set(24, 24);
    const gm = surf({ map: grass, rough: 1 });
    for (const [x, z, w, d] of [[0, 130, 300, 140], [-93, 10, 112, 100], [93, 10, 112, 100], [0, -80, 300, 91]]) {
      const g = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), gm);
      g.position.set(x, -0.03, z);
      this.root.add(g);
    }

    /* kerb line along the storefront, open at the crosswalk and bay */
    b.box('yellow', -30.5, 0.08, 5, 13, 0.17, 0.26);
    b.box('yellow', 17.5, 0.08, 5, 37, 0.17, 0.26);
    this.curbs.push({ x0: -37, x1: -24, z0: 4.8, z1: 5.2 }, { x0: -1, x1: 36, z0: 4.8, z1: 5.2 });
    this.curbs.push({ x0: -24, x1: -17, z0: 4.8, z1: 5.2 });
    b.box('yellow', -20.5, 0.08, 5, 7, 0.17, 0.26);

    /* parking rows: double loaded at x = -20, 0, 20 */
    const stall = 2.95;
    const zA = 16;
    const n = 10;
    const cars: { x: number; z: number; ry: number; kind: CarKind; color: string }[] = [];
    const corrals: [number, number, number][] = [[-20, 5, -1], [0, 3, 1], [20, 6, -1]];
    for (const cx of [-20, 0, 20]) {
      b.quad('paint', cx, 0.012, zA + (n * stall) / 2, 0.12, n * stall, 0, -Math.PI / 2);
      for (let i = 0; i <= n; i++) b.quad('paint', cx, 0.012, zA + i * stall, 10.2, 0.12, 0, -Math.PI / 2);
      curbBox(cx - 5, cx + 5, zA - 2.6, zA - 0.4);
      curbBox(cx - 5, cx + 5, zA + n * stall + 0.4, zA + n * stall + 2.6);
      trees.push([cx - 3, zA - 1.5, 1], [cx + 3, zA - 1.5, 0.85], [cx - 3, zA + n * stall + 1.5, 0.9], [cx + 3, zA + n * stall + 1.5, 1.05]);
      this.poles.push({ x: cx, z: zA - 1.5, r: 0.3 }, { x: cx, z: zA + n * stall + 1.5, r: 0.3 });
      for (let i = 0; i < n; i++)
        for (const s of [-1, 1]) {
          const x = cx + s * 2.55;
          const z = zA + (i + 0.5) * stall;
          const corral = corrals.find((c) => c[0] === cx && c[1] === i && c[2] === s);
          if (corral) {
            this.corral(b, x, z, s);
            this.spots.push(new THREE.Vector2(x + s * 0.8, z), new THREE.Vector2(x - s * 0.7, z));
            continue;
          }
          const near = i < 5 ? 0.66 : 0.4;
          if (r() < near) {
            cars.push({
              x: x + (r() - 0.5) * 0.3, z: z + (r() - 0.5) * 0.2,
              ry: (s * Math.PI) / 2 + (r() < 0.75 ? 0 : Math.PI) + (r() - 0.5) * 0.05,
              kind: r() < 0.5 ? 'sedan' : 'suv', color: CAR_COLORS[Math.floor(r() * CAR_COLORS.length)],
            });
            this.parked.push({ x0: x - 2.25, x1: x + 2.25, z0: z - 0.95, z1: z + 0.95 });
          } else this.spots.push(new THREE.Vector2(x + s * (r() * 1.4 - 0.2), z));
        }
    }
    this.root.add(...parkedCars(cars));
    for (const [x, z] of [[-34, 14], [-33.8, 27], [-34, 43], [34, 20], [33.8, 34], [34, 47], [-12, 53.5], [11, 11.5], [-10, 14], [10, 30], [-10, 38], [16, 8]]) this.spots.push(new THREE.Vector2(x, z));

    /* lot perimeter */
    curbBox(-38, -36, 5, 60);
    curbBox(36, 38, 5, 60);
    curbBox(-38, 38, 58, 60.4);
    for (let z = 12; z < 58; z += 8.5) trees.push([-37.6 - r() * 2, z, 0.9 + r() * 0.5], [38 + r() * 2, z + 2, 0.9 + r() * 0.5]);
    for (let x = -34; x < 36; x += 6.5) trees.push([x + r() * 2, 62 + r() * 3, 1 + r() * 0.6]);
    for (let i = 0; i < 26; i++) trees.push([(r() - 0.5) * 130, 72 + r() * 30, 1.2 + r()]);

    /* markings */
    const arrow = new THREE.Shape([[-0.16, -1.4], [0.16, -1.4], [0.16, 0.3], [0.55, 0.3], [0, 1.4], [-0.55, 0.3], [-0.16, 0.3]].map(([x, y]) => new THREE.Vector2(x, y)));
    const ag = new THREE.ShapeGeometry(arrow).rotateX(-Math.PI / 2);
    for (const x of [-30, -10, 10, 30]) for (const z of [21, 38]) b.add('paint', ag, x - 2.2, 0.012, z, Math.PI).add('paint', ag, x + 2.2, 0.012, z);
    for (const x of [-30, -10, 10, 30]) for (let z = 17; z < 46; z += 3) b.quad('yellowPaint', x, 0.012, z, 0.1, 1.5, 0, -Math.PI / 2);
    for (let i = 0; i < 8; i++) b.quad('paint', DOOR_X - 2.45 + i * 0.7, 0.013, 9, 0.42, 7.6, 0, -Math.PI / 2);
    for (let x = -34; x < 35; x += 3.4) if (Math.abs(x - DOOR_X) > 4) b.quad('yellowPaint', x, 0.012, 9.2, 1.7, 0.11, 0, -Math.PI / 2);

    /* light poles */
    for (const p of this.poles) {
      b.cyl('pole', p.x, 3.6, p.z, 0.07, 7.2, 8, 0.1);
      b.cyl('curb', p.x, 0.35, p.z, 0.24, 0.7, 10);
      b.box('pole', p.x, 7.15, p.z, 2.6, 0.08, 0.1);
      for (const s of [-1, 1]) b.box('lamp', p.x + s * 1.15, 7.08, p.z, 0.6, 0.08, 0.28);
    }

    /* storefront */
    b.quad('brick', -HALF_W - 3.6, 3.4, 0.05, 7.2, 6.8, 0, 0, 3.6, 3.4);
    b.quad('brick', HALF_W + 3.6, 3.4, 0.05, 7.2, 6.8, 0, 0, 3.6, 3.4);
    b.box('stucco', 0, 5.05, 0.28, HALF_W * 2, 3.5, 0.3);
    b.box('trim', 0, 6.9, 0.3, HALF_W * 2 + 14.6, 0.26, 0.7);
    b.box('stucco', DOOR_X, 5.9, 0.7, 11, 4.4, 0.9);
    b.box('trim', DOOR_X, 8.15, 0.7, 11.4, 0.26, 1.2);
    for (const s of [-1, 1]) b.box('brickBox', DOOR_X + s * 4.9, 1.85, 1.0, 1.1, 3.7, 1.1, 2);
    for (let i = 0; i < 26; i++) b.box(i % 2 ? 'awnG' : 'awnW', -5.4 + i * 1.12, 3.5, 1.0, 1.12, 0.09, 1.6);
    for (let i = 0; i < 6; i++) b.box(i % 2 ? 'awnG' : 'awnW', -23.4 + i * 1.12, 3.5, 1.0, 1.12, 0.09, 1.6);
    b.box('stucco', 0, 5.55, -17, HALF_W * 2 + 0.2, 0.2, 34);
    for (const x of [-HALF_W - 0.1, HALF_W + 0.1]) b.box('stucco', x, 2.75, -17, 0.16, 5.5, 34);
    b.box('stucco', 0, 2.75, -34.12, HALF_W * 2 + 0.3, 5.5, 0.16);
    // planters + bollards
    for (const x of [-22, -19, 2, 8, 14, 20]) {
      b.box('curb', x, 0.32, 1.2, 1.5, 0.64, 0.7);
      for (let k = 0; k < 4; k++) b.add('leaf', new THREE.IcosahedronGeometry(0.3, 1), x - 0.5 + k * 0.33, 0.78, 1.2);
    }
    for (const x of [-16.4, -15, -9.4]) b.cyl('yellow', x, 0.5, 4.6, 0.09, 1.0, 10);
    // produce stand outside
    b.box('woodish', 11, 0.45, 2.2, 3.4, 0.9, 0.9);
    for (let i = 0; i < 24; i++) b.add('pumpkin', new THREE.SphereGeometry(0.17, 9, 7), 9.6 + (i % 8) * 0.4, 1.02 + Math.floor(i / 16) * 0.2, 1.95 + (Math.floor(i / 8) % 2) * 0.4);

    const signTex = bannerSign('Fresh Fields Market', '#1d6b42', '#fff7dc', 1024, 256, 'Open today · Pickup inside');
    const sign = new THREE.Mesh(new THREE.BoxGeometry(9.6, 2.4, 0.2), surf({ map: signTex, glow: '#ffffff', glowI: 0.35, glowMap: signTex }));
    sign.position.set(DOOR_X, 6.1, 1.25);
    this.root.add(sign);

    const mats: Record<string, THREE.Material> = {
      curb: surf({ color: '#c9c5bb', rough: 0.9 }),
      grass: surf({ color: '#69a344', rough: 1 }),
      yellow: surf({ color: '#f1c22b', rough: 0.7 }),
      paint: surf({ color: '#f4f4ee', rough: 0.8 }),
      yellowPaint: surf({ color: '#f0bf2a', rough: 0.8 }),
      pole: surf({ color: '#4b5157', rough: 0.4, metal: 0.5 }),
      lamp: surf({ color: '#eef3f6' }),
      brick: surf({ map: brickTex(), rough: 0.9 }),
      brickBox: surf({ map: brickTex(), rough: 0.9 }),
      stucco: surf({ color: '#ece0c8', rough: 0.95 }),
      trim: surf({ color: '#275a41', rough: 0.6 }),
      awnG: surf({ color: '#2b8a4d', rough: 0.8 }),
      awnW: surf({ color: '#fbf6e8', rough: 0.8 }),
      leaf: surf({ color: '#4d9440', rough: 1 }),
      woodish: surf({ color: '#a26e3f', rough: 0.8 }),
      pumpkin: surf({ color: '#f07f1a', rough: 0.6 }),
      rail: surf({ color: '#3a72c4', rough: 0.4, metal: 0.3 }),
      corralSign: surf({ map: bannerSign('Cart Return', '#1f5fae', '#fff', 512, 192) }),
    };
    for (const m of b.build(mats, { cast: ['curb', 'pole', 'stucco', 'trim', 'awnG', 'awnW', 'brickBox', 'leaf', 'woodish', 'rail', 'yellow'] })) this.root.add(m);

    /* trees */
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.17, 2.2, 7).translate(0, 1.1, 0), surf({ color: '#6e4e35', rough: 1 }), trees.length);
    const blobs = 4;
    const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, quality.tier === 'low' ? 1 : 2), surf({ color: '#ffffff', rough: 1 }), trees.length * blobs);
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    trees.forEach(([x, z, s], i) => {
      o.position.set(x, 0, z);
      o.rotation.set(0, r() * 6, 0);
      o.scale.setScalar(s);
      o.updateMatrix();
      trunk.setMatrixAt(i, o.matrix);
      for (let k = 0; k < blobs; k++) {
        const a = (k * Math.PI * 2) / 3 + r();
        const top = k === 3;
        o.position.set(x + (top ? 0 : Math.cos(a) * 0.62 * s), (top ? 3.6 : 2.6 + r() * 0.4) * s, z + (top ? 0 : Math.sin(a) * 0.62 * s));
        o.scale.setScalar((top ? 0.95 : 1.05 + r() * 0.2) * s);
        o.updateMatrix();
        crown.setMatrixAt(i * blobs + k, o.matrix);
        crown.setColorAt(i * blobs + k, c.setHSL(0.26 + r() * 0.06, 0.45, 0.33 + r() * 0.1 + (top ? 0.05 : 0)));
      }
    });
    trunk.castShadow = crown.castShadow = true;
    this.root.add(trunk, crown);

    /* traffic circuits, keep-right */
    this.loops = [
      new Loop([[-32.2, 7.8], [-32.2, 54], [-7.8, 54], [-7.8, 7.8]], 4),
      new Loop([[12.2, 7.8], [-12.2, 7.8], [-12.2, 54], [12.2, 54]], 4),
      new Loop([[7.8, 7.8], [7.8, 54], [32.2, 54], [32.2, 7.8]], 4),
      new Loop([[-27.8, 11], [27.8, 11], [27.8, 50.6], [-27.8, 50.6]], 4),
    ];
    const plan: [number, number][] = [[0, 0.1], [0, 0.6], [1, 0.3], [1, 0.8], [2, 0.15], [2, 0.65], [3, 0.05], [3, 0.4], [3, 0.75]];
    plan.forEach(([loop, f], i) => {
      const car = makeCar(i % 2 ? 'suv' : 'sedan', CAR_COLORS[(i * 4 + 1) % CAR_COLORS.length]);
      this.root.add(car.root);
      this.cars.push({ root: car.root, brake: car.brake, loop, s: f * this.loops[loop].length, v: 4, max: 4.6 + (i % 3) * 0.9, stuck: 0, honk: 0, b: 0 });
    });
    this.update(0, []);
  }

  private corral(b: Batch, x: number, z: number, s: number) {
    for (const e of [-1, 1]) {
      for (const y of [0.45, 0.95]) b.box('rail', x - s * 0.1, y, z + e * 1.25, 4.4, 0.06, 0.06);
      for (const q of [-2.2, 0, 2.2]) b.cyl('rail', x - s * 0.1 + q, 0.5, z + e * 1.25, 0.04, 1.0, 8);
      this.curbs.push({ x0: x - 2.3, x1: x + 2.2, z0: z + e * 1.25 - 0.06, z1: z + e * 1.25 + 0.06 });
    }
    b.cyl('rail', x - s * 2.2, 1.4, z, 0.04, 2.8, 8);
    b.quad('corralSign', x - s * 2.16, 2.5, z, 1.6, 0.6, (s * Math.PI) / 2);
    b.quad('corralSign', x - s * 2.24, 2.5, z, 1.6, 0.6, (-s * Math.PI) / 2);
  }

  /** Advance traffic. Returns cars that just honked. */
  update(dt: number, obstacles: Obstacle[]): Car[] {
    const honked: Car[] = [];
    for (let ci = 0; ci < this.cars.length; ci++) {
      const c = this.cars[ci];
      const loop = this.loops[c.loop];
      let gap = 99;
      let blockedByPlayer = false;
      for (let d = 2.6; d < 11; d += 1) {
        loop.at(c.s + d, this.tmp2);
        for (const o of obstacles)
          if (Math.hypot(o.x - this.tmp2.x, o.z - this.tmp2.y) < 1.15 + o.r) {
            gap = Math.min(gap, d - 2.6);
            blockedByPlayer = true;
          }
        for (let j = 0; j < this.cars.length; j++) {
          if (j === ci) continue;
          // yield, but let the lower index through after a stand-off
          if (c.stuck > 1.6 && ci < j) continue;
          const p = this.cars[j].root.position;
          if (Math.hypot(p.x - this.tmp2.x, p.z - this.tmp2.y) < 2.7) gap = Math.min(gap, d - 2.6);
        }
        if (gap < 99) break;
      }
      const want = gap > 90 ? c.max : gap < 1.4 ? 0 : Math.min(c.max, gap * 0.62);
      const acc = want < c.v ? 9 : 2.4;
      const prev = c.v;
      c.v += THREE.MathUtils.clamp(want - c.v, -acc * dt, acc * dt);
      c.stuck = c.v < 0.2 ? c.stuck + dt : 0;
      if (c.stuck > 5) c.stuck = 0;
      c.honk -= dt;
      if (blockedByPlayer && c.honk <= 0 && (prev > 2 || c.stuck > 1)) {
        c.honk = 4 + Math.random() * 2;
        honked.push(c);
      }
      c.s += c.v * dt;
      const braking = want < prev - 0.15 || c.v < 0.2 ? 1 : 0;
      c.b += (braking - c.b) * Math.min(1, dt * 12);
      c.brake(c.b);
      loop.at(c.s - 1.3, this.tmp);
      const bx = this.tmp.x;
      const bz = this.tmp.y;
      loop.at(c.s + 1.3, this.tmp2);
      c.root.position.set((bx + this.tmp2.x) / 2, 0, (bz + this.tmp2.y) / 2);
      c.root.rotation.y = Math.atan2(-(this.tmp2.x - bx), -(this.tmp2.y - bz));
    }
    return honked;
  }
}
