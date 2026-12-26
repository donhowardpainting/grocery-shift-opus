import * as THREE from 'three';
import { DEPTS, PRODUCT, productsInAisle, type DeptId, type Product } from './catalog';
import { Batch } from './geometry';
import { productGeo, productMat, surf } from './materials';
import { LOOKS, makeCart, makePerson, type Person } from './props';
import { quality } from './quality';
import { aisleSign, bannerSign, beltTex, brickTex, deptBanner, floorTex, railTex, rng, woodTex } from './textures';

/** Interior footprint: x -24..24, z -34..0. The lot begins at z = 0. */
export const HALF_W = 24;
export const DEPTH = 34;
export const CEIL = 5.4;
export const DOOR_X = -12;
export const STAGING = new THREE.Vector3(-20.4, 0, -4.6);
export const BIN = new THREE.Vector3(14, 0, -6.6);
export const HERO_LANE_X = 2;

export interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export interface Slot {
  id: number;
  product: Product;
  /** centre of the facing */
  pos: THREE.Vector3;
  normal: THREE.Vector3;
  box: THREE.Box3;
  stand: THREE.Vector3;
  inst: number[];
  taken: number;
}

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

export const AISLES: { n: number; dept: DeptId; x: number; z: number; lines: string[] }[] = [
  { n: 1, dept: 'produce', x: -16.5, z: -11.2, lines: ['Fruit · Greens', 'Roots · Citrus'] },
  { n: 2, dept: 'bakery', x: -10.4, z: -11.2, lines: ['Bread · Bagels', 'Cakes · Muffins'] },
  { n: 3, dept: 'dry', x: -5.8, z: -11.2, lines: ['Soup · Beans', 'Sauce · Rice'] },
  { n: 4, dept: 'dry', x: -1.4, z: -11.2, lines: ['Cereal · Pasta', 'Chips · Flour'] },
  { n: 5, dept: 'beverage', x: 3, z: -11.2, lines: ['Soda · Water', 'Juice · Coffee'] },
  { n: 6, dept: 'household', x: 7.4, z: -11.2, lines: ['Cleaners · Soap', 'Paper Goods'] },
  { n: 7, dept: 'frozen', x: 20.2, z: -11.2, lines: ['Ice Cream · Pizza', 'Veggies · Waffles'] },
  { n: 8, dept: 'dairy', x: 6, z: -31.6, lines: ['Milk · Eggs', 'Yogurt · Cheese'] },
];

export class Market {
  root = new THREE.Group();
  slots: Slot[] = [];
  colliders: Rect[] = [];
  beltMap: THREE.CanvasTexture;
  heroBelt: THREE.CanvasTexture;
  private meshes = new Map<string, THREE.InstancedMesh>();
  private pending = new Map<string, THREE.Matrix4[]>();
  private original = new Map<string, THREE.Matrix4[]>();
  private doors: THREE.Object3D[] = [];
  private doorOpen = 0;
  private shoppers: { p: Person; path: THREE.Vector2[]; i: number; phase: number; speed: number; pause: number }[] = [];
  private staff: Person[] = [];
  private r = rng(77);

  constructor() {
    this.beltMap = beltTex();
    this.beltMap.repeat.set(1, 4);
    this.heroBelt = beltTex();
    this.heroBelt.repeat.set(2, 6);
    this.build();
  }

  private collide(cx: number, cz: number, w: number, d: number) {
    this.colliders.push({ x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2 });
  }

  /** Queue product instances and register an interactive slot. */
  private slot(product: Product, at: THREE.Vector3[], center: THREE.Vector3, normal: THREE.Vector3, w: number, h: number, jitter = 0.05) {
    const list = this.pending.get(product.id) ?? [];
    this.pending.set(product.id, list);
    const o = new THREE.Object3D();
    const face = Math.atan2(normal.x, normal.z);
    const inst: number[] = [];
    for (const p of at) {
      o.position.copy(p);
      o.rotation.set(0, face + (this.r() - 0.5) * jitter * 2, 0);
      o.updateMatrix();
      inst.push(list.length);
      list.push(o.matrix.clone());
    }
    const side = Math.abs(normal.x) > 0.5;
    const half = new THREE.Vector3(side ? 0.32 : w / 2, h / 2, side ? w / 2 : 0.32);
    const stand = center.clone().addScaledVector(normal, 1.25).setY(0);
    this.slots.push({
      id: this.slots.length, product, pos: center, normal, inst, taken: 0, stand,
      box: new THREE.Box3(center.clone().sub(half), center.clone().add(half)),
    });
  }

  /** One shelf facing: a run of the same product along `along`. */
  private shelfRun(product: Product, left: THREE.Vector3, along: THREE.Vector3, normal: THREE.Vector3, width: number, height: number, rows: number) {
    const [w, h, d] = product.dim;
    const pitch = w + 0.022;
    const n = Math.max(1, Math.floor(width / pitch));
    const pad = (width - n * pitch) / 2 + pitch / 2;
    const at: THREE.Vector3[] = [];
    const stack = Math.max(1, Math.min(2, Math.floor((height - 0.03) / h)));
    const deep = d > 0.24 ? 1 : rows;
    for (let k = 0; k < deep; k++)
      for (let i = 0; i < n; i++)
        for (let s = 0; s < stack; s++)
          at.push(left.clone().addScaledVector(along, pad + i * pitch).addScaledVector(normal, -d / 2 - 0.02 - k * (d + 0.015)).setY(left.y + s * (h + 0.002)));
    const c = left.clone().addScaledVector(along, width / 2).addScaledVector(normal, -0.12);
    c.y += height * 0.45;
    this.slot(product, at, c, normal, width, height * 0.95);
  }

  private build() {
    const b = new Batch();
    const X = new THREE.Vector3(1, 0, 0);
    const Z = new THREE.Vector3(0, 0, 1);
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

    /* ----- gondolas ----- */
    const gondolas = [-8, -3.6, 0.8, 5.2, 9.6];
    const faces: [number, number][] = [[2, 3], [3, 4], [4, 5], [5, 6], [6, 6]];
    const z0 = -27;
    const z1 = -11;
    const secs = 10;
    const secW = (z1 - z0) / secs;
    const tiers = [0.2, 0.68, 1.16, 1.64];
    gondolas.forEach((gx, gi) => {
      const len = z1 - z0;
      const cz = (z0 + z1) / 2;
      b.box('steel', gx, 0.08, cz, 1.12, 0.16, len);
      b.box('back', gx, 1.05, cz, 0.05, 2.1, len);
      for (const s of [-1, 1]) {
        for (const y of tiers) {
          b.box('steel', gx + s * 0.29, y - 0.02, cz, 0.54, 0.035, len);
          b.quad('rail', gx + s * 0.566, y - 0.022, cz, len, 0.075, (s * Math.PI) / 2, 0, len / 0.8, 1);
        }
        const aisle = faces[gi][s < 0 ? 0 : 1];
        const prods = productsInAisle(aisle);
        const normal = V(s, 0, 0);
        for (let sec = 0; sec < secs; sec++)
          tiers.forEach((y, t) => {
            const p = prods[(sec + t * 3 + (s > 0 ? 0 : 4) + gi) % prods.length];
            this.shelfRun(p, V(gx + s * 0.55, y, z0 + sec * secW), Z, normal, secW - 0.05, 0.46, t === 3 ? 2 : 1);
          });
        for (let k = 0; k <= secs; k += 2) b.box('steel', gx + s * 0.05, 1.05, z0 + k * secW, 0.05, 2.1, 0.05);
      }
      // end caps with promo stacks
      for (const [ez, dir] of [[z1, 1], [z0, -1]] as const) {
        b.box('accent', gx, 1.08, ez + dir * 0.03, 1.16, 2.16, 0.05);
        const promo = productsInAisle(faces[gi][1])[(gi * 2 + (dir > 0 ? 0 : 3)) % productsInAisle(faces[gi][1]).length];
        for (const y of [0.2, 0.74, 1.28]) {
          b.box('steel', gx, y - 0.02, ez + dir * 0.27, 1.1, 0.035, 0.44);
          b.quad('rail', gx, y - 0.022, ez + dir * 0.496, 1.1, 0.075, dir > 0 ? 0 : Math.PI, 0, 1.4, 1);
          this.shelfRun(promo, V(gx - 0.52, y, ez + dir * 0.48), X, V(0, 0, dir), 1.04, 0.48, 1);
        }
      }
      this.collide(gx, cz, 1.16, len + 1.0);
    });

    /* ----- dairy wall ----- */
    const dairy = productsInAisle(8);
    const dx0 = -10.4;
    const dSecs = 20;
    b.box('white', dx0 + 16, 0.12, -33.45, 32, 0.24, 1.1);
    b.box('white', dx0 + 16, 2.56, -33.45, 32, 0.3, 1.1);
    b.box('coldBack', dx0 + 16, 1.4, -33.92, 32, 2.3, 0.06);
    b.box('coldLed', dx0 + 16, 2.385, -33.0, 31.8, 0.04, 0.08);
    b.quad('dairyBand', dx0 + 16, 2.56, -32.89, 32, 0.26);
    [0.3, 0.82, 1.34, 1.86].forEach((y, t) => {
      b.box('coldShelf', dx0 + 16, y - 0.02, -33.4, 31.9, 0.03, 0.9);
      b.quad('rail', dx0 + 16, y - 0.02, -32.945, 31.9, 0.07, 0, 0, 40, 1);
      for (let i = 0; i < dSecs; i++) this.shelfRun(dairy[(Math.floor(i / 2) * 3 + t * 5 + (i % 2)) % dairy.length], V(dx0 + i * 1.6 + 0.03, y, -32.97), X, Z, 1.52, 0.49, 1);
    });
    for (let i = 0; i <= dSecs; i += 2) b.box('white', dx0 + i * 1.6, 1.36, -33.3, 0.05, 2.2, 0.7);
    // glass doors on the right half of the dairy run
    for (let i = 10; i < 20; i++) {
      b.box('glass', dx0 + i * 1.6 + 0.8, 1.35, -32.86, 1.5, 2.1, 0.02);
      b.box('steelDark', dx0 + i * 1.6 + 0.06, 1.35, -32.85, 0.06, 2.12, 0.05);
      b.box('chrome', dx0 + i * 1.6 + 0.2, 1.35, -32.8, 0.03, 0.7, 0.05);
    }
    this.collide(dx0 + 16, -33.4, 32, 1.4);

    /* ----- frozen wall + island freezers ----- */
    const frozen = productsInAisle(7);
    const fz0 = -31.4;
    const fSecs = 13;
    const fLen = fSecs * 1.6;
    const fcz = fz0 + fLen / 2;
    b.box('navy', 23.4, 0.14, fcz, 1.2, 0.28, fLen);
    b.box('navy', 23.4, 2.66, fcz, 1.2, 0.44, fLen);
    b.box('coldBack', 23.94, 1.4, fcz, 0.06, 2.3, fLen);
    b.quad('frozenBand', 22.79, 2.66, fcz, fLen, 0.3, -Math.PI / 2);
    [0.34, 0.86, 1.38, 1.9].forEach((y, t) => {
      b.box('coldShelf', 23.45, y - 0.02, fcz, 0.85, 0.03, fLen);
      b.quad('rail', 23.02, y - 0.02, fcz, fLen, 0.07, -Math.PI / 2, 0, 26, 1);
      for (let i = 0; i < fSecs; i++) this.shelfRun(frozen[(i + t * 2) % frozen.length], V(23.05, y, fz0 + (i + 1) * 1.6 - 0.05), V(0, 0, -1), V(-1, 0, 0), 1.5, 0.49, 1);
    });
    for (let i = 0; i <= fSecs; i++) {
      b.box('steelDark', 22.84, 1.4, fz0 + i * 1.6, 0.07, 2.2, 0.09);
      b.box('coldLed', 22.93, 1.4, fz0 + i * 1.6, 0.04, 2.1, 0.05);
      if (i < fSecs) {
        b.box('glass', 22.82, 1.4, fz0 + i * 1.6 + 0.8, 0.02, 2.16, 1.5);
        b.box('chrome', 22.77, 1.4, fz0 + i * 1.6 + 0.2, 0.05, 0.8, 0.03);
      }
    }
    this.collide(23.4, fcz, 1.4, fLen);
    for (const iz of [-23, -16]) {
      const len = 5.6;
      b.box('navy', 16.4, 0.36, iz, 1.9, 0.72, len);
      b.box('white', 16.4, 0.74, iz, 2.0, 0.06, len + 0.1);
      b.box('coldLed', 16.4, 0.778, iz, 1.72, 0.012, len - 0.2);
      for (const s of [-1, 1]) {
        b.box('glass', 16.4 + s * 0.96, 0.93, iz, 0.02, 0.34, len);
        for (let k = 0; k < 4; k++) {
          const p = frozen[(k + (s > 0 ? 3 : 0) + (iz < -20 ? 1 : 0)) % frozen.length];
          this.shelfRun(p, V(16.4 + s * 0.9, 0.785, iz - len / 2 + k * 1.4 + 0.05), Z, V(s, 0, 0), 1.3, 0.42, 2);
        }
      }
      b.box('chrome', 16.4, 1.2, iz, 0.04, 0.03, len);
      this.collide(16.4, iz, 2.1, len + 0.2);
    }

    /* ----- produce ----- */
    const produce = productsInAisle(1);
    const crate = (cx: number, y: number, cz: number, s: number, w: number, p: Product) => {
      // sloped bin: s = facing along x
      b.box('wood', cx, y - 0.03, cz, 0.62, 0.05, w, 0.9);
      b.box('wood', cx + s * 0.31, y + 0.06, cz, 0.03, 0.2, w, 0.9);
      for (const e of [-1, 1]) b.box('wood', cx, y + 0.06, cz + (e * w) / 2, 0.62, 0.2, 0.025, 0.9);
      const [pw, ph, pd] = p.dim;
      const at: THREE.Vector3[] = [];
      const nz = Math.max(2, Math.floor((w - 0.06) / (pw * 1.02)));
      const nx = Math.max(2, Math.floor(0.6 / (pd * 1.02)));
      for (let L = 0; L < 2; L++)
        for (let i = 0; i < nz - L; i++)
          for (let j = 0; j < nx - L; j++)
            at.push(V(
              cx + (j - (nx - 1 - L) / 2) * pd * 1.02 + (this.r() - 0.5) * 0.02,
              y + L * ph * 0.72 - 0.005 + (nx - j) * 0,
              cz + (i - (nz - 1 - L) / 2) * pw * 1.02 + (this.r() - 0.5) * 0.02,
            ));
      // front items first so grabbing removes visible ones
      at.sort((q, k) => k.y - q.y || (k.x - q.x) * s);
      this.slot(p, at, V(cx + s * 0.1, y + 0.18, cz), V(s, 0, 0), w * 0.96, 0.5, p.shape === 'carrot' ? 0.12 : 1.4);
    };
    let pi = 0;
    for (const ix of [-14, -19.2])
      for (const iz of [-23, -15]) {
        b.box('wood', ix, 0.3, iz, 1.5, 0.6, 5.9, 1.4);
        b.box('woodDark', ix, 0.05, iz, 1.62, 0.1, 6.0);
        b.box('wood', ix, 0.95, iz, 0.1, 0.7, 5.9, 1.4);
        for (const s of [-1, 1])
          for (let k = 0; k < 4; k++) {
            crate(ix + s * 0.62, 0.66, iz - 2.2 + k * 1.47, s, 1.42, produce[pi++ % produce.length]);
            if (k % 2 === 0) crate(ix + s * 0.33, 1.12, iz - 1.47 + k * 1.47, s, 2.8, produce[(pi + 4) % produce.length]);
          }
        this.collide(ix, iz, 2.0, 6.1);
      }
    for (let k = 0; k < 9; k++) {
      const cz = -28 + k * 1.9;
      b.box('woodDark', -23.5, 0.34, cz, 1, 0.68, 1.86);
      crate(-23.25, 0.78, cz, 1, 1.8, produce[(k * 2 + 3) % produce.length]);
      crate(-23.6, 1.24, cz, 1, 1.8, produce[(k * 2 + 6) % produce.length]);
    }
    b.box('mist', -23.85, 2.0, -20.4, 0.1, 0.9, 17);
    b.box('awning', -23.3, 2.62, -20.4, 1.3, 0.09, 17.2);
    this.collide(-23.4, -20.4, 1.3, 17.2);

    /* ----- bakery ----- */
    const bakery = productsInAisle(2);
    b.box('woodDark', -17.3, 1.3, -33.9, 11.2, 2.6, 0.1);
    [0.42, 0.98, 1.54].forEach((y, t) => {
      b.box('wood', -17.3, y - 0.03, -33.4, 11.2, 0.05, 0.92, 1.2);
      b.quad('rail', -17.3, y - 0.03, -32.935, 11.2, 0.07, 0, 0, 14, 1);
      for (let i = 0; i < 7; i++) this.shelfRun(bakery[(i + t * 2) % bakery.length], V(-22.88 + i * 1.6, y, -32.96), X, Z, 1.5, 0.5, 1);
    });
    for (let i = 0; i <= 7; i++) b.box('wood', -22.9 + i * 1.6, 1.05, -33.4, 0.05, 2.1, 0.9, 1);
    b.box('awningB', -17.3, 2.7, -33.2, 11.5, 0.1, 1.5);
    b.box('warmLed', -17.3, 2.62, -33.0, 11, 0.03, 0.1);
    this.collide(-17.3, -33.4, 11.3, 1.4);

    /* ----- checkout lanes ----- */
    const laneSigns: THREE.Mesh[] = [];
    [-2, 2, 6, 10].forEach((x, i) => {
      const hero = x === HERO_LANE_X;
      b.box('counter', x, 0.42, -6.6, 1.0, 0.84, 3.9);
      b.box('steelDark', x, 0.86, -6.6, 1.06, 0.06, 3.94);
      b.box('steel', x - 0.46, 0.93, -7.0, 0.06, 0.1, 3.1);
      b.box('steel', x + 0.46, 0.93, -7.0, 0.06, 0.1, 3.1);
      b.quad(hero ? 'beltHero' : 'belt', x, 0.9, -7.0, 0.84, 3.1, 0, -Math.PI / 2);
      b.box('scanGlass', x, 0.9, -5.15, 0.5, 0.02, 0.4);
      // register
      if (!hero) {
        b.box('steelDark', x - 0.55, 1.18, -5.2, 0.1, 0.5, 0.1);
        b.box('steelDark', x - 0.5, 1.5, -5.2, 0.06, 0.3, 0.42);
        b.box('screen', x - 0.465, 1.5, -5.2, 0.01, 0.25, 0.37);
        b.box('counter', x, 0.36, -4.25, 1.0, 0.72, 0.8);
        b.box('steelDark', x, 0.735, -4.25, 1.04, 0.03, 0.84);
        for (const o of [-0.24, 0.24]) {
          b.box('paper', x + o, 0.95, -4.2, 0.36, 0.42, 0.24);
          b.cyl('chrome', x + o, 1.1, -4.4, 0.012, 0.7, 6);
        }
        // impulse rack
        b.box('accent', x + 0.75, 0.5, -8.2, 0.34, 1.0, 0.5);
        this.shelfRun(PRODUCT[i % 2 ? 'cookies' : 'granola'], V(x + 0.6, 1.01, -7.96), X, Z, 0.34, 0.45, 1);
      }
      b.cyl('steelDark', x - 0.62, 1.7, -8.3, 0.03, 3.4, 8);
      const tex = bannerSign(String(i + 1), i === 3 ? '#8a8f96' : '#1f8a4c', '#fff', 256, 256);
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.52, 0.16), surf({ map: tex, glow: '#ffffff', glowI: i === 3 ? 0.05 : 0.65, glowMap: tex }));
      sign.position.set(x - 0.62, 3.5, -8.3);
      laneSigns.push(sign);
      this.collide(x, -6.2, 1.2, 4.9);
      if (!hero && i !== 3) {
        const c = makePerson({ ...LOOKS[(i + 2) % LOOKS.length], shirt: '#f4f1e8', apron: '#1f7a4a' });
        c.root.position.set(x - 1.05, 0, -5.3);
        c.root.rotation.y = -Math.PI / 2;
        this.staff.push(c);
        this.root.add(c.root);
      }
    });

    /* ----- service desk + go-backs bin ----- */
    b.box('desk', 18.4, 0.52, -4.4, 6.4, 1.04, 0.8);
    b.box('desk', 21.3, 0.52, -2.4, 0.8, 1.04, 3.2);
    b.box('wood', 18.4, 1.07, -4.4, 6.6, 0.06, 1.0, 1.4);
    b.box('wood', 21.3, 1.07, -2.4, 1.0, 0.06, 3.3, 1.4);
    b.box('warmLed', 18.4, 0.14, -4.82, 6.2, 0.05, 0.03);
    for (const x of [16.6, 19.4]) {
      b.box('steelDark', x, 1.36, -4.3, 0.5, 0.34, 0.04);
      b.box('screen', x, 1.36, -4.27, 0.46, 0.3, 0.01);
      b.box('steelDark', x, 1.14, -4.3, 0.06, 0.12, 0.06);
    }
    this.collide(18.4, -4.4, 6.6, 1.1);
    this.collide(21.3, -2.2, 1.0, 3.4);
    const clerk = makePerson({ ...LOOKS[1], shirt: '#f4f1e8', apron: '#c23b2a' });
    clerk.root.position.set(18, 0, -3.4);
    this.staff.push(clerk);
    this.root.add(clerk.root);
    // bin: open wooden hopper on casters
    const { x: bx, z: bz } = BIN;
    b.box('red', bx, 0.16, bz, 1.5, 0.08, 1.1);
    for (const s of [-1, 1]) {
      b.box('red', bx + s * 0.75, 0.52, bz, 0.05, 0.72, 1.14);
      b.box('red', bx, 0.52, bz + s * 0.55, 1.5, 0.72, 0.05);
      b.box('chrome', bx + s * 0.75, 0.9, bz, 0.07, 0.05, 1.2);
      b.box('chrome', bx, 0.9, bz + s * 0.55, 1.56, 0.05, 0.07);
      for (const t of [-1, 1]) b.cyl('steelDark', bx + s * 0.65, 0.06, bz + t * 0.45, 0.06, 0.05, 8, 0.06, 0, Math.PI / 2);
    }
    this.collide(bx, bz, 1.6, 1.2);

    /* ----- pickup staging ----- */
    for (const z of [-7.6, -4.6, -1.8]) {
      for (const y of [0.12, 0.78, 1.44, 2.1]) b.box('steel', -23.45, y, z, 0.9, 0.05, 2.4);
      for (const e of [-1, 1]) for (const q of [-1, 1]) b.box('steelDark', -23.45 + q * 0.42, 1.06, z + e * 1.18, 0.05, 2.12, 0.05);
      for (const y of [0.15, 0.81, 1.47])
        for (let k = 0; k < 3; k++) {
          if (this.r() < 0.2) continue;
          b.box(['toteG', 'toteB', 'paper'][Math.floor(this.r() * 3)], -23.42, y + 0.2, z - 0.76 + k * 0.76, 0.6, 0.38, 0.56);
        }
    }
    this.collide(-23.45, -4.7, 1.0, 8.4);

    /* ----- shell ----- */
    b.quad('wall', 0, CEIL / 2, -DEPTH, HALF_W * 2, CEIL);
    b.quad('wall', -HALF_W, CEIL / 2, -DEPTH / 2, DEPTH, CEIL, Math.PI / 2);
    b.quad('wall', HALF_W, CEIL / 2, -DEPTH / 2, DEPTH, CEIL, -Math.PI / 2);
    b.box('green', 0, 3.05, -DEPTH + 0.04, HALF_W * 2, 0.12, 0.05);
    for (const s of [-1, 1]) b.box('green', s * (HALF_W - 0.04), 3.05, -DEPTH / 2, 0.05, 0.12, DEPTH);
    // ceiling: seen from below only
    b.quad('ceiling', 0, CEIL, -DEPTH / 2, HALF_W * 2, DEPTH, 0, Math.PI / 2);
    for (let x = -22; x <= 22; x += 4.4) {
      b.box('truss', x + 2.2, CEIL - 0.22, -DEPTH / 2, 0.1, 0.2, DEPTH);
      for (let z = -31; z <= -4; z += 5.4) b.box('led', x, CEIL - 0.3, z, 0.26, 0.05, 4.1);
    }
    for (let z = -28; z <= -2; z += 6.4) b.box('truss', 0, CEIL - 0.12, z, HALF_W * 2, 0.14, 0.12);
    b.cyl('duct', -10.7, CEIL - 0.6, -DEPTH / 2, 0.28, DEPTH, 14, 0.28, Math.PI / 2);
    b.cyl('duct', 12.8, CEIL - 0.6, -DEPTH / 2, 0.28, DEPTH, 14, 0.28, Math.PI / 2);
    // pendants
    const pend: [number, number][] = [];
    for (const z of [-25, -21, -17, -13]) pend.push([-14, z], [-19.2, z]);
    for (const x of [-21, -17.3, -13.6]) pend.push([x, -31.6]);
    for (const x of [-2, 2, 6, 10]) pend.push([x, -6.4]);
    for (const x of [16, 18.4, 20.8]) pend.push([x, -4.4]);
    for (const [x, z] of pend) {
      b.cyl('steelDark', x, (CEIL + 3.3) / 2, z, 0.012, CEIL - 3.3, 5);
      b.add('pendant', new THREE.ConeGeometry(0.34, 0.3, 16, 1, true), x, 3.2, z);
      b.add('bulb', new THREE.SphereGeometry(0.13, 10, 8), x, 3.08, z);
    }
    // front glazing, door gap at DOOR_X +- 2
    const glassRun = (a: number, c: number) => {
      const w = c - a;
      const mid = (a + c) / 2;
      b.box('brickIn', mid, 0.3, 0, w, 0.6, 0.24, 2);
      b.box('window', mid, 1.95, 0, w, 2.7, 0.03);
      const n = Math.round(w / 2.4);
      for (let i = 0; i <= n; i++) b.box('frame', a + (w * i) / n, 1.95, 0, 0.09, 2.7, 0.14);
      b.box('frame', mid, 0.63, 0, w, 0.08, 0.16);
    };
    glassRun(-HALF_W, DOOR_X - 2);
    glassRun(DOOR_X + 2, HALF_W);
    b.box('white', 0, 4.35, 0, HALF_W * 2, 2.1, 0.24);
    b.box('frame', 0, 3.32, 0, HALF_W * 2, 0.1, 0.2);
    for (const s of [-1, 1]) b.box('frame', DOOR_X + s * 2, 1.65, 0, 0.14, 3.3, 0.2);
    b.box('rubber', DOOR_X, 0.012, -1.4, 3.6, 0.02, 2.2);
    this.colliders.push({ x0: -HALF_W, x1: HALF_W, z0: -0.2, z1: 4 });

    const cold = '#dff4ff';
    const mats: Record<string, THREE.Material> = {
      steel: surf({ color: '#e8e6df', rough: 0.45, metal: 0.15 }),
      back: surf({ color: '#b9beb9', rough: 0.7 }),
      steelDark: surf({ color: '#4a4f55', rough: 0.5, metal: 0.3 }),
      chrome: surf({ color: '#cdd4da', rough: 0.2, metal: 0.9 }),
      accent: surf({ color: '#e2472f', rough: 0.5 }),
      red: surf({ color: '#d63c28', rough: 0.45 }),
      rail: surf({ map: railTex(), rough: 0.5 }),
      white: surf({ color: '#f6f4ee', rough: 0.5 }),
      coldBack: surf({ color: '#e6f3fa', glow: '#bfe4fb', glowI: 0.35 }),
      coldShelf: surf({ color: '#dfeaf0', glow: '#bfe4fb', glowI: 0.12, rough: 0.4 }),
      coldLed: surf({ color: '#fff', glow: cold, glowI: 1.5 }),
      warmLed: surf({ color: '#fff', glow: '#ffd694', glowI: 1.3 }),
      glass: surf({ color: '#c8ebff', rough: 0.04, metal: 0.1, opacity: 0.14, env: 1.6 }),
      window: surf({ color: '#cfe9f5', rough: 0.03, metal: 0.1, opacity: 0.12, env: 1.4 }),
      navy: surf({ color: '#1d3e6e', rough: 0.4 }),
      dairyBand: surf({ map: bannerSign('MILK  ·  EGGS  ·  CHEESE  ·  YOGURT  ·  BUTTER  ·  JUICE', '#d99a12', '#fff', 2048, 40), glow: '#7a5200', glowI: 0.3 }),
      frozenBand: surf({ map: bannerSign('ICE CREAM  ·  PIZZA  ·  VEGGIES  ·  BREAKFAST', '#2a6fd0', '#fff', 2048, 46), glow: '#0b3a80', glowI: 0.4 }),
      wood: surf({ map: woodTex('#c08a52'), rough: 0.6 }),
      woodDark: surf({ map: woodTex('#7d5232', 8), rough: 0.6 }),
      mist: surf({ color: '#355e2c', rough: 0.9 }),
      awning: surf({ color: '#3f8f35', rough: 0.7 }),
      awningB: surf({ color: '#c9772b', rough: 0.7 }),
      counter: surf({ color: '#2f7f55', rough: 0.45 }),
      belt: surf({ map: this.beltMap, rough: 0.75 }),
      beltHero: surf({ map: this.heroBelt, rough: 0.75 }),
      scanGlass: surf({ color: '#0b1a1c', rough: 0.05, metal: 0.4, glow: '#c2140a', glowI: 0.3 }),
      screen: surf({ color: '#0e2b33', glow: '#3fd0c4', glowI: 0.55 }),
      paper: surf({ color: '#c99a62', rough: 0.9 }),
      toteG: surf({ color: '#2e9e58', rough: 0.5 }),
      toteB: surf({ color: '#2f6fc2', rough: 0.5 }),
      desk: surf({ color: '#b93a2a', rough: 0.45 }),
      wall: surf({ color: '#efe6d3', rough: 0.9, side: THREE.DoubleSide }),
      green: surf({ color: '#2b8a4d', rough: 0.6 }),
      ceiling: surf({ color: '#e9e6de', rough: 1, glow: '#efe9dc', glowI: 0.24 }),
      truss: surf({ color: '#b9b6ae', rough: 0.8 }),
      duct: surf({ color: '#c4c8cb', rough: 0.35, metal: 0.6 }),
      led: surf({ color: '#fff', glow: '#fff3dc', glowI: 2.0 }),
      pendant: surf({ color: '#23503b', rough: 0.4, side: THREE.DoubleSide }),
      bulb: surf({ color: '#fff', glow: '#ffdf9e', glowI: 2.2 }),
      frame: surf({ color: '#2b3034', rough: 0.4, metal: 0.4 }),
      brickIn: surf({ map: brickTex(), rough: 0.9 }),
      rubber: surf({ color: '#2a2c2f', rough: 0.95 }),
    };
    const cast = ['steel', 'steelDark', 'accent', 'red', 'white', 'navy', 'wood', 'woodDark', 'counter', 'paper', 'desk', 'toteG', 'toteB'];
    const fixtures = b.build(mats, { cast });
    for (const m of fixtures) {
      if (m.name === 'glass' || m.name === 'window') m.renderOrder = 3;
      this.root.add(m);
    }
    for (const s of laneSigns) this.root.add(s);

    /* ----- products ----- */
    const productMeshes: THREE.InstancedMesh[] = [];
    for (const [id, mats4] of this.pending) {
      const p = PRODUCT[id];
      const im = new THREE.InstancedMesh(productGeo(p), productMat(p), mats4.length);
      mats4.forEach((m, i) => im.setMatrixAt(i, m));
      im.receiveShadow = true;
      im.name = p.dept;
      im.computeBoundingSphere();
      this.meshes.set(id, im);
      this.original.set(id, mats4);
      productMeshes.push(im);
      this.root.add(im);
    }
    this.pending.clear();

    /* ----- signs ----- */
    const signs: THREE.Mesh[] = [];
    const twoSided = (tex: THREE.Texture, w: number, h: number, x: number, y: number, z: number) => {
      const mat = surf({ map: tex, rough: 0.5, glow: '#ffffff', glowI: quality.pbr ? 0.12 : 0.28, glowMap: tex });
      for (const ry of [0, Math.PI]) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
        m.position.set(x, y, z + (ry ? -0.03 : 0.03));
        m.rotation.y = ry;
        signs.push(m);
      }
      for (const s of [-1, 1]) {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, CEIL - y - h / 2, 5), mats.steelDark);
        rod.position.set(x + s * w * 0.4, (CEIL + y + h / 2) / 2, z);
        this.root.add(rod);
      }
    };
    for (const a of AISLES) {
      const d = DEPTS[a.dept];
      const tex = aisleSign(String(a.n), d.name, a.lines, d.color);
      twoSided(tex, 2.5, 1.25, a.x, 3.55, a.z);
      if (a.n < 8) twoSided(tex, 2.5, 1.25, a.x, 3.55, -27.4);
    }
    twoSided(bannerSign('Checkout Lanes', '#1f8a4c', '#fff', 1024, 160), 6.4, 1.0, 4, 4.25, -9.0);
    twoSided(bannerSign('Service Desk', '#c23b2a', '#fff', 1024, 256, 'Returns · Go-Backs · Help'), 4.8, 1.2, 18.4, 3.9, -5.0);
    twoSided(bannerSign('Pickup Staging', '#12805c', '#fff', 1024, 256, 'Online orders land here'), 4.4, 1.1, -20.4, 3.7, -7.6);
    const wallSign = (d: DeptId, w: number, x: number, z: number, ry: number) => {
      const tex = deptBanner(DEPTS[d]);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 8), surf({ map: tex, glow: '#ffffff', glowI: 0.35, glowMap: tex }));
      m.position.set(x, 3.95, z);
      m.rotation.y = ry;
      signs.push(m);
    };
    wallSign('dairy', 10, 6, -DEPTH + 0.08, 0);
    wallSign('bakery', 9, -17.3, -DEPTH + 0.08, 0);
    wallSign('frozen', 10, HALF_W - 0.08, -21, -Math.PI / 2);
    wallSign('produce', 10, -HALF_W + 0.08, -20.4, Math.PI / 2);
    for (const s of signs) this.root.add(s);

    /* ----- automatic doors ----- */
    for (const s of [-1, 1]) {
      const leaf = new THREE.Group();
      const g = new THREE.Mesh(new THREE.BoxGeometry(1.9, 3.1, 0.03), mats.window);
      g.position.y = 1.6;
      g.renderOrder = 3;
      leaf.add(g);
      const fb = new Batch();
      for (const e of [-1, 1]) fb.box('frame', e * 0.94, 1.6, 0, 0.07, 3.16, 0.07);
      fb.box('frame', 0, 0.06, 0, 1.9, 0.1, 0.07).box('frame', 0, 3.14, 0, 1.9, 0.1, 0.07);
      fb.box('sticker', 0, 1.55, 0.02, 0.5, 0.18, 0.01);
      leaf.add(...fb.build({ frame: mats.frame, sticker: surf({ color: '#2b8a4d' }) }));
      leaf.position.set(DOOR_X + s * 0.96, 0, -0.16);
      this.doors.push(leaf);
      this.root.add(leaf);
    }

    /* ----- floor + mirrored world for the polish ----- */
    const ft = floorTex();
    ft.repeat.set(HALF_W / 2, DEPTH / 4);
    const floorMat = surf({ map: ft, rough: 0.32, env: 0.5, opacity: quality.mirror ? 0.86 : 1 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, DEPTH).rotateX(-Math.PI / 2), floorMat);
    floor.position.z = -DEPTH / 2;
    floor.receiveShadow = true;
    floor.renderOrder = -1;
    this.root.add(floor);
    const zone = (x: number, z: number, w: number, d: number, seed: number) => {
      const t = woodTex('#b57f4c', seed);
      t.repeat.set(w / 2.4, d / 2.4);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), surf({ map: t, rough: 0.35, env: 0.5, opacity: quality.mirror ? 0.88 : 1 }));
      m.position.set(x, 0.004, z);
      m.receiveShadow = true;
      m.renderOrder = 0;
      this.root.add(m);
    };
    zone(-17, -20.6, 13, 25.4, 31);
    if (quality.mirror) {
      const mir = new THREE.Group();
      mir.scale.y = -1;
      const keep = new Set(['steel', 'steelDark', 'back', 'accent', 'red', 'white', 'coldBack', 'coldLed', 'navy', 'wood', 'woodDark', 'counter', 'desk', 'wall', 'ceiling', 'led', 'bulb', 'pendant', 'warmLed', 'frozenBand', 'awning', 'awningB', 'brickIn', 'frame', 'green']);
      for (const m of [...fixtures.filter((f) => keep.has(f.name)), ...signs, ...laneSigns]) {
        const c = new THREE.Mesh(m.geometry, m.material);
        c.position.copy(m.position);
        c.rotation.copy(m.rotation);
        mir.add(c);
      }
      for (const p of productMeshes) {
        if (p.name === 'produce') continue;
        const c = new THREE.InstancedMesh(p.geometry, p.material, p.count);
        c.instanceMatrix = p.instanceMatrix;
        c.boundingSphere = p.boundingSphere;
        mir.add(c);
      }
      this.root.add(mir);
    }

    this.spawnShoppers();
  }

  private spawnShoppers() {
    const loops: [number, number][][] = [
      [[-5.8, -28.6], [-5.8, -9.4], [-1.4, -9.4], [-1.4, -28.6]],
      [[3.2, -9.4], [3.2, -28.8], [7.2, -28.8], [7.2, -9.4]],
      [[-11.4, -10], [-11.4, -29.6], [-16.6, -29.6], [-16.6, -10]],
      [[12.6, -28.9], [12.6, -10.4], [20, -10.4], [20, -28.9]],
      [[-9, -31.2], [18, -31.2], [18, -29.2], [-9, -29.2]],
      [[-7, -2.2], [-7.2, -9.4], [-16.5, -9.2], [-16.5, -2.2]],
    ];
    loops.forEach((l, i) => {
      const p = makePerson(LOOKS[i % LOOKS.length]);
      p.armL.rotation.set(-0.95, 0, 0.12);
      p.armR.rotation.set(-0.95, 0, -0.12);
      const cart = makeCart();
      cart.position.z = -0.9;
      p.root.add(cart);
      const path = l.map(([x, z]) => new THREE.Vector2(x, z));
      p.root.position.set(path[0].x, 0, path[0].y);
      this.root.add(p.root);
      this.shoppers.push({ p, path, i: 1, phase: i, speed: 0.85 + (i % 3) * 0.16, pause: 0 });
    });
  }

  update(dt: number, t: number, player: THREE.Vector3 | null, belts: boolean) {
    if (belts) this.beltMap.offset.y += dt * 0.35;
    let near = player ? Math.hypot(player.x - DOOR_X, player.z) < 5 : false;
    for (const s of this.shoppers) {
      const pos = s.p.root.position;
      // never fill the player's whole view
      s.p.root.visible = !player || Math.hypot(player.x - pos.x, player.z - pos.z) > 1.3;
      if (Math.hypot(pos.x - DOOR_X, pos.z) < 3.6) near = true;
      const goal = s.path[s.i];
      const dx = goal.x - pos.x;
      const dz = goal.y - pos.z;
      const d = Math.hypot(dx, dz);
      const want = Math.atan2(-dx, -dz);
      let da = want - s.p.root.rotation.y;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      s.p.root.rotation.y += da * Math.min(1, dt * 4);
      if (s.pause > 0) {
        s.pause -= dt;
        s.p.walk(0, 0);
        s.p.head.rotation.y = Math.sin(t * 1.2 + s.phase) * 0.8;
        continue;
      }
      s.p.head.rotation.y *= 0.9;
      if (player && Math.hypot(player.x - pos.x, player.z - pos.z) < 2.0) {
        s.p.walk(0, 0);
        continue;
      }
      if (d < 0.3) {
        s.i = (s.i + 1) % s.path.length;
        if (Math.random() < 0.4) s.pause = 1.5 + Math.random() * 2.5;
        continue;
      }
      const v = Math.abs(da) > 0.8 ? 0.25 : s.speed;
      pos.x += (dx / d) * v * dt;
      pos.z += (dz / d) * v * dt;
      s.phase += dt * v * 5.4;
      s.p.walk(s.phase, 0.42);
    }
    this.staff.forEach((s, i) => {
      s.armL.rotation.x = -0.9 + Math.sin(t * 2.4 + i * 2) * 0.35;
      s.armR.rotation.x = -0.9 + Math.cos(t * 2.1 + i) * 0.35;
      s.head.rotation.y = Math.sin(t * 0.6 + i * 1.7) * 0.5;
    });
    this.doorOpen += ((near ? 1 : 0) - this.doorOpen) * Math.min(1, dt * 4);
    this.doors[0].position.x = DOOR_X - 0.96 - this.doorOpen * 1.65;
    this.doors[1].position.x = DOOR_X + 0.96 + this.doorOpen * 1.65;
  }

  /* ----- stock control ----- */
  private write(id: string, i: number, m: THREE.Matrix4) {
    const mesh = this.meshes.get(id)!;
    mesh.setMatrixAt(i, m);
    mesh.instanceMatrix.needsUpdate = true;
  }
  /** Remove the front item; returns its world position. */
  take(s: Slot): THREE.Vector3 {
    const i = s.inst[s.taken % s.inst.length];
    const pos = new THREE.Vector3().setFromMatrixPosition(this.original.get(s.product.id)![i]);
    if (s.taken < s.inst.length - 1) {
      this.write(s.product.id, i, HIDDEN);
      s.taken++;
    }
    return pos;
  }
  /** Leave a gap on the shelf so a go-back has somewhere to land. */
  gap(s: Slot): THREE.Vector3 {
    this.write(s.product.id, s.inst[0], HIDDEN);
    s.taken = 1;
    return new THREE.Vector3().setFromMatrixPosition(this.original.get(s.product.id)![s.inst[0]]);
  }
  refill(s: Slot) {
    this.write(s.product.id, s.inst[0], this.original.get(s.product.id)![s.inst[0]]);
    s.taken = 0;
  }
  sellOut(id: string) {
    for (const s of this.slots) if (s.product.id === id) for (const i of s.inst) this.write(id, i, HIDDEN);
  }
  restock() {
    for (const [id, mats] of this.original) {
      const mesh = this.meshes.get(id)!;
      mats.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (const s of this.slots) s.taken = 0;
  }
}
