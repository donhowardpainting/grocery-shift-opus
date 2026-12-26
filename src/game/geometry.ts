import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Product } from './catalog';
import { quality } from './quality';

type G = THREE.BufferGeometry;

export const plain = (g: G): G => {
  const o = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(o.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') o.deleteAttribute(k);
  o.morphAttributes = {};
  return o;
};
export const merge = (gs: G[]): G => mergeGeometries(gs.map(plain), false)!;

/** Collects static geometry per material key and emits one mesh per key. */
export class Batch {
  private parts = new Map<string, G[]>();
  private m = new THREE.Matrix4();
  private e = new THREE.Euler();

  add(key: string, g: G, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
    const o = plain(g.clone());
    this.m.makeRotationFromEuler(this.e.set(rx, ry, rz, 'YXZ')).setPosition(x, y, z);
    o.applyMatrix4(this.m);
    const list = this.parts.get(key);
    if (list) list.push(o);
    else this.parts.set(key, [o]);
    return this;
  }
  /** Box by centre; `tile` maps UVs to metres / tile */
  box(key: string, x: number, y: number, z: number, w: number, h: number, d: number, tile = 0, ry = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (tile) {
      const uv = g.attributes.uv;
      const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
      for (let f = 0; f < 6; f++)
        for (let i = 0; i < 4; i++) uv.setXY(f * 4 + i, (uv.getX(f * 4 + i) * dims[f][0]) / tile, (uv.getY(f * 4 + i) * dims[f][1]) / tile);
    }
    return this.add(key, g, x, y, z, ry);
  }
  /** Flat quad facing +z before rotation */
  quad(key: string, x: number, y: number, z: number, w: number, h: number, ry = 0, rx = 0, tu = 1, tv = 1) {
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * tu, uv.getY(i) * tv);
    return this.add(key, g, x, y, z, ry, rx);
  }
  cyl(key: string, x: number, y: number, z: number, r: number, h: number, seg = 10, r2 = r, rx = 0, rz = 0) {
    return this.add(key, new THREE.CylinderGeometry(r, r2, h, seg), x, y, z, 0, rx, rz);
  }
  geometry(key: string) {
    return merge(this.parts.get(key) ?? []);
  }
  build(mats: Record<string, THREE.Material>, opts: { cast?: string[]; receive?: boolean } = {}): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const [key, list] of this.parts) {
      const mat = mats[key];
      if (!mat) throw new Error(`Batch: missing material "${key}"`);
      const mesh = new THREE.Mesh(merge(list), mat);
      mesh.name = key;
      mesh.castShadow = opts.cast ? opts.cast.includes(key) : false;
      mesh.receiveShadow = opts.receive ?? true;
      out.push(mesh);
    }
    this.parts.clear();
    return out;
  }
}

/* ---------- product shapes: origin at bottom centre, front faces +z ---------- */

const LABEL = 0.897;
type Region = 'label' | 'cap' | 'body';

function region(g: G, r: Region): G {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    if (r === 'label') uv.setY(i, 0.003 + uv.getY(i) * (LABEL - 0.006));
    else uv.setXY(i, r === 'cap' ? 0.25 : 0.75, 0.95);
  }
  return g;
}

function labelBox(w: number, h: number, d: number, topRegion: Region = 'body'): G {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const f = Math.floor(i / 4);
    if (f === 2 || f === 3) uv.setXY(i, topRegion === 'cap' ? 0.25 : 0.75, 0.95);
    else uv.setY(i, 0.003 + uv.getY(i) * (LABEL - 0.006));
  }
  return g.translate(0, h / 2, 0);
}

const seg = () => (quality.tier === 'low' ? 10 : quality.tier === 'mid' ? 12 : 16);

function tube(r1: number, r2: number, h: number, y: number, r: Region, open = false, s = seg()): G {
  // rotate so a label centre (u = .25/.75) faces +z
  return region(new THREE.CylinderGeometry(r1, r2, h, s, 1, open), r).rotateY(-Math.PI / 2).translate(0, y + h / 2, 0);
}

function lathe(pts: [number, number][], r: Region): G {
  const g = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg());
  return region(g, r).rotateY(Math.PI / 2);
}

function pillow(w: number, h: number, d: number): G {
  const n = quality.tier === 'low' ? 5 : 8;
  const g = new THREE.BoxGeometry(w, h, d, n, n, 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / (w / 2);
    const y = pos.getY(i) / (h / 2);
    const bulge = Math.pow(Math.max(0, 1 - x * x), 0.45) * Math.pow(Math.max(0, 1 - y * y), 0.4);
    pos.setZ(i, pos.getZ(i) * (0.08 + 0.92 * bulge));
    pos.setX(i, pos.getX(i) * (0.92 + 0.08 * Math.abs(y)));
  }
  g.computeVertexNormals();
  return region(g, 'label').translate(0, h / 2, 0);
}

function blob(r: number, sy: number, bumps: number, seed: number, reg: Region = 'label', s = quality.tier === 'high' ? 11 : 8): G {
  const g = new THREE.SphereGeometry(r, s, Math.max(5, Math.round(s * 0.62)));
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = Math.atan2(z, x);
    const k = 1 + bumps * Math.sin(a * 5 + seed + (y / r) * 3) * Math.max(0, 1 - Math.abs(y / r));
    pos.setXYZ(i, x * k, y * sy * k, z * k);
  }
  g.computeVertexNormals();
  return region(g, reg);
}

export function productGeometry(p: Product): G {
  const [w, h, d] = p.dim;
  const r = w / 2;
  switch (p.shape) {
    case 'box':
      return labelBox(w, h, d);
    case 'pack':
      return labelBox(w, h, d, 'cap');
    case 'flat':
      return labelBox(w, h, d, 'body');
    case 'can':
      return merge([
        tube(r, r, h * 0.92, h * 0.04, 'label', true),
        tube(r * 0.97, r * 1.02, h * 0.04, h * 0.96, 'cap'),
        tube(r * 1.02, r * 0.97, h * 0.04, 0, 'cap'),
        tube(r * 0.98, r * 0.98, 0.002, h * 0.965, 'cap'),
      ]);
    case 'jar':
      return merge([
        tube(r, r, h * 0.62, h * 0.08, 'label', true),
        lathe([[0, 0], [r * 0.9, 0], [r, h * 0.08]], 'body'),
        lathe([[r, h * 0.7], [r * 0.95, h * 0.78], [r * 0.72, h * 0.83]], 'body'),
        tube(r * 0.78, r * 0.78, h * 0.16, h * 0.83, 'cap'),
      ]);
    case 'bottle':
      return merge([
        tube(r, r, h * 0.52, h * 0.1, 'label', true),
        lathe([[0, 0], [r * 0.85, 0], [r, h * 0.1]], 'body'),
        lathe([[r, h * 0.62], [r * 0.88, h * 0.72], [r * 0.42, h * 0.86], [r * 0.34, h * 0.93]], 'body'),
        tube(r * 0.4, r * 0.4, h * 0.09, h * 0.91, 'cap'),
      ]);
    case 'jug': {
      const s = 4;
      const body = region(new THREE.CylinderGeometry(r * 1.2, r * 1.28, h * 0.62, s, 1), 'label').rotateY(Math.PI / 4).translate(0, h * 0.31, 0);
      const neck = region(new THREE.CylinderGeometry(r * 0.36, r * 1.2, h * 0.27, s, 1, true), 'body').rotateY(Math.PI / 4).translate(0, h * 0.755, 0);
      const handle = region(new THREE.TorusGeometry(h * 0.13, h * 0.032, 6, 10, Math.PI), 'body').rotateZ(-Math.PI / 2).translate(r * 0.3, h * 0.72, 0);
      return merge([body, neck, handle, tube(r * 0.34, r * 0.34, h * 0.09, h * 0.88, 'cap')]);
    }
    case 'carton': {
      const body = labelBox(w, h * 0.76, d);
      const roof = region(new THREE.CylinderGeometry(0.02, w * 0.707, h * 0.2, 4, 1), 'body').rotateY(Math.PI / 4).translate(0, h * 0.86, 0);
      const fin = region(new THREE.BoxGeometry(w * 0.9, h * 0.1, 0.012), 'cap').translate(0, h * 0.95, 0);
      return merge([body, roof, fin, region(new THREE.CylinderGeometry(w * 0.14, w * 0.14, 0.03, 10), 'cap').rotateX(0.8).translate(0, h * 0.86, d * 0.26)]);
    }
    case 'bag':
      return pillow(w, h, d);
    case 'loaf': {
      const s = new THREE.Shape();
      const hw = w * 0.42;
      s.moveTo(-hw, 0);
      s.lineTo(hw, 0);
      s.lineTo(hw, h * 0.55);
      s.bezierCurveTo(w * 0.62, h * 0.7, hw, h, 0, h);
      s.bezierCurveTo(-hw, h, -w * 0.62, h * 0.7, -hw, h * 0.55);
      const L = d * 0.86;
      const g = new THREE.ExtrudeGeometry(s, { depth: L, bevelEnabled: false, curveSegments: 5 });
      const pos = g.attributes.position;
      const nor = g.attributes.normal;
      const uv = g.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        const end = Math.abs(nor.getZ(i)) > 0.5;
        if (end) uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h);
        else uv.setXY(i, pos.getZ(i) / L, Math.min(1, pos.getY(i) / h));
      }
      region(g, 'label').translate(0, 0, -d / 2);
      const twist = region(new THREE.ConeGeometry(w * 0.3, d * 0.16, 7), 'cap').rotateX(-Math.PI / 2).translate(0, h * 0.5, d * 0.43);
      return merge([g, twist]);
    }
    case 'tub':
      return merge([
        tube(r, r * 0.84, h * 0.82, 0, 'label', true),
        tube(r * 0.84, r * 0.84, 0.004, 0, 'body'),
        tube(r * 1.05, r * 1.05, h * 0.18, h * 0.82, 'cap'),
      ]);
    case 'eggs': {
      const parts = [labelBox(w, h * 0.62, d)];
      for (let i = 0; i < 6; i++)
        for (const z of [-1, 1])
          parts.push(region(new THREE.SphereGeometry(w / 12.5, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), 'body').scale(1, 1.5, 1).translate(((i - 2.5) * w) / 6.2, h * 0.6, (z * d) / 4.4));
      return merge(parts);
    }
    case 'spray':
      return merge([
        tube(r * 0.85, r, h * 0.55, 0, 'label'),
        lathe([[r * 0.85, h * 0.55], [r * 0.3, h * 0.72]], 'body'),
        region(new THREE.CylinderGeometry(r * 0.3, r * 0.3, h * 0.12, 8), 'cap').translate(0, h * 0.78, 0),
        region(new THREE.BoxGeometry(r * 0.6, h * 0.12, d * 0.95), 'cap').translate(0, h * 0.9, d * 0.12),
        region(new THREE.BoxGeometry(r * 0.2, h * 0.14, 0.02), 'cap').rotateX(0.4).translate(0, h * 0.79, d * 0.35),
      ]);
    case 'detergent': {
      const cap = tube(w * 0.17, w * 0.17, h * 0.17, h * 0.83, 'cap');
      cap.translate(-w * 0.2, 0, 0);
      const handle = region(new THREE.TorusGeometry(h * 0.13, h * 0.04, 6, 10), 'body').translate(w * 0.2, h * 0.76, 0);
      const sh = region(new THREE.BoxGeometry(w * 0.46, h * 0.16, d * 0.8), 'body').translate(-w * 0.2, h * 0.77, 0);
      return merge([labelBox(w, h * 0.7, d), cap, handle, sh]);
    }
    case 'roll': {
      const parts: G[] = [];
      const n = p.id === 'towels' ? 2 : 3;
      const R = w / n / 2;
      for (let i = 0; i < n; i++) {
        parts.push(region(new THREE.CylinderGeometry(R, R, h * 0.98, 12, 1), 'body').translate((i - (n - 1) / 2) * R * 2, h * 0.49, 0));
        parts.push(region(new THREE.CylinderGeometry(R * 0.35, R * 0.35, 0.004, 8), 'cap').translate((i - (n - 1) / 2) * R * 2, h * 0.985, 0));
      }
      const wrap = region(new THREE.PlaneGeometry(w * 0.92, h * 0.8), 'label').translate(0, h * 0.48, R + 0.004);
      const back = wrap.clone().rotateY(Math.PI);
      return merge([...parts, wrap, back]);
    }
    case 'round':
      return merge([
        blob(r, h / w, p.id === 'tomato' ? 0.05 : 0, 1).translate(0, h / 2, 0),
        region(new THREE.CylinderGeometry(0.006, 0.009, 0.035, 5), 'cap').rotateZ(0.25).translate(0.004, h + 0.004, 0),
      ]);
    case 'banana': {
      const parts: G[] = [];
      for (let i = 0; i < 4; i++) {
        const b = region(new THREE.TorusGeometry(0.15, 0.027, 6, 6, 1.75), 'label');
        b.rotateZ(-Math.PI / 2 - 0.87).translate(0, 0.16, 0).rotateX(-0.55 + i * 0.3).translate(0, 0.02, (i - 1.5) * 0.028);
        parts.push(b);
      }
      parts.push(region(new THREE.CylinderGeometry(0.02, 0.03, 0.06, 6), 'cap').rotateZ(0.8).translate(0.115, 0.13, 0));
      return merge(parts).rotateY(0.4);
    }
    case 'lettuce':
      return merge([
        blob(r * 0.8, 0.85, 0.09, 0).translate(0, h * 0.45, 0),
        blob(r * 0.72, 0.8, 0.16, 2).rotateY(0.6).translate(r * 0.24, h * 0.36, r * 0.18),
        blob(r * 0.72, 0.8, 0.16, 4).translate(-r * 0.24, h * 0.36, -r * 0.1),
      ]);
    case 'broccoli': {
      const parts: G[] = [region(new THREE.CylinderGeometry(0.03, 0.04, h * 0.5, 7), 'cap').translate(0, h * 0.25, 0)];
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        parts.push(blob(r * 0.44, 0.85, 0.12, i, 'label', 7).translate(Math.cos(a) * r * 0.52, h * 0.62, Math.sin(a) * r * 0.52));
      }
      parts.push(blob(r * 0.55, 0.9, 0.12, 9).translate(0, h * 0.75, 0));
      return merge(parts);
    }
    case 'carrot': {
      const parts: G[] = [];
      for (let i = 0; i < 5; i++) {
        const x = (i - 2) * 0.042;
        parts.push(region(new THREE.ConeGeometry(0.028, 0.24, 7), 'label').rotateX(Math.PI / 2).translate(x, 0.03 + (i % 2) * 0.035, 0.05));
        parts.push(region(new THREE.ConeGeometry(0.034, 0.16, 5), 'cap').rotateX(-Math.PI / 2 + 0.3).translate(x, 0.05 + (i % 2) * 0.03, -0.12));
      }
      return merge(parts);
    }
    case 'baguette': {
      const g = region(new THREE.CapsuleGeometry(w * 0.4, d - w * 0.8, 4, 9), 'label').rotateX(Math.PI / 2).scale(1, 0.8, 1).translate(0, h * 0.42, 0);
      const cuts = [-0.3, -0.1, 0.1, 0.3].map((z) => region(new THREE.BoxGeometry(w * 0.5, 0.012, 0.018), 'cap').rotateY(0.6).translate(0, h * 0.83, z * d));
      return merge([g, ...cuts]);
    }
    case 'cake': {
      const parts: G[] = [
        tube(r * 0.9, r * 0.9, h * 0.66, h * 0.06, 'label'),
        tube(r, r, h * 0.05, 0, 'cap'),
      ];
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        parts.push(region(new THREE.SphereGeometry(r * 0.15, 7, 5), 'cap').translate(Math.cos(a) * r * 0.7, h * 0.76, Math.sin(a) * r * 0.7));
      }
      parts.push(tube(0.01, 0.01, h * 0.28, h * 0.72, 'cap', false, 6));
      return merge(parts);
    }
  }
}
