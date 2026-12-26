import * as THREE from 'three';
import type { Rect } from './market';

const CELL = 0.5;

/** Small grid A* used for the glowing floor route. */
export class Nav {
  private w: number;
  private h: number;
  private solid: Uint8Array;
  constructor(private b: Rect, rects: Rect[], pad: number) {
    this.w = Math.ceil((b.x1 - b.x0) / CELL);
    this.h = Math.ceil((b.z1 - b.z0) / CELL);
    this.solid = new Uint8Array(this.w * this.h);
    for (let j = 0; j < this.h; j++)
      for (let i = 0; i < this.w; i++) {
        const x = b.x0 + (i + 0.5) * CELL;
        const z = b.z0 + (j + 0.5) * CELL;
        if (rects.some((r) => x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad)) this.solid[j * this.w + i] = 1;
      }
  }
  private cell(x: number, z: number) {
    const i = THREE.MathUtils.clamp(Math.floor((x - this.b.x0) / CELL), 0, this.w - 1);
    const j = THREE.MathUtils.clamp(Math.floor((z - this.b.z0) / CELL), 0, this.h - 1);
    let best = j * this.w + i;
    if (!this.solid[best]) return best;
    let bd = 1e9;
    for (let dj = -5; dj <= 5; dj++)
      for (let di = -5; di <= 5; di++) {
        const a = i + di;
        const c = j + dj;
        if (a < 0 || c < 0 || a >= this.w || c >= this.h || this.solid[c * this.w + a]) continue;
        const d = di * di + dj * dj;
        if (d < bd) {
          bd = d;
          best = c * this.w + a;
        }
      }
    return best;
  }
  private clear(ax: number, az: number, bx: number, bz: number) {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / (CELL * 0.5));
    for (let k = 0; k <= n; k++) {
      const i = Math.floor((ax + ((bx - ax) * k) / n - this.b.x0) / CELL);
      const j = Math.floor((az + ((bz - az) * k) / n - this.b.z0) / CELL);
      if (this.solid[j * this.w + i]) return false;
    }
    return true;
  }
  path(from: THREE.Vector3, to: THREE.Vector3): THREE.Vector2[] {
    const { w, h } = this;
    const start = this.cell(from.x, from.z);
    const goal = this.cell(to.x, to.z);
    const g = new Float32Array(w * h).fill(1e9);
    const came = new Int32Array(w * h).fill(-1);
    const gi = goal % w;
    const gj = Math.floor(goal / w);
    const H = (c: number) => Math.hypot((c % w) - gi, Math.floor(c / w) - gj);
    const heap: [number, number][] = [[H(start), start]];
    const push = (n: [number, number]) => {
      let i = heap.push(n) - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1;
          let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (l + 1 < heap.length && heap[l + 1][0] < heap[m][0]) m = l + 1;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    g[start] = 0;
    while (heap.length) {
      const [, c] = pop();
      if (c === goal) break;
      const ci = c % w;
      const cj = Math.floor(c / w);
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const a = ci + di;
          const b = cj + dj;
          if (a < 0 || b < 0 || a >= w || b >= h) continue;
          const nc = b * w + a;
          if (this.solid[nc]) continue;
          if (di && dj && (this.solid[cj * w + a] || this.solid[b * w + ci])) continue;
          const q = g[c] + (di && dj ? 1.414 : 1);
          if (q < g[nc]) {
            g[nc] = q;
            came[nc] = c;
            push([q + H(nc), nc]);
          }
        }
    }
    const pts: THREE.Vector2[] = [new THREE.Vector2(to.x, to.z)];
    for (let c = came[goal]; c >= 0 && c !== start; c = came[c]) pts.push(new THREE.Vector2(this.b.x0 + ((c % w) + 0.5) * CELL, this.b.z0 + (Math.floor(c / w) + 0.5) * CELL));
    pts.push(new THREE.Vector2(from.x, from.z));
    pts.reverse();
    // string pulling
    const out = [pts[0]];
    let i = 0;
    while (i < pts.length - 1) {
      let j = pts.length - 1;
      while (j > i + 1 && !this.clear(pts[i].x, pts[i].y, pts[j].x, pts[j].y)) j--;
      out.push(pts[j]);
      i = j;
    }
    return out;
  }
}
