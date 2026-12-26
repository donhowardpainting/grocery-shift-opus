import * as THREE from 'three';
import { audio } from '../audio';
import type { Engine } from '../engine';
import type { PointerEvt } from '../input';
import type { Slot } from '../market';
import { ui, type Hud, type HudCommon, type ModeId, type ResultRow } from '../ui-store';
import type { Walker } from '../walker';

export abstract class ModeBase {
  abstract readonly id: ModeId;
  score = 0;
  tips = 0;
  combo = 0;
  bestCombo = 0;
  time = 0;
  timeMax = 0;
  protected comboT = 0;
  protected comboWindow = 14;
  protected comboStep = 15;
  protected root = new THREE.Group();
  private warned = false;
  private ended = false;

  constructor(protected eng: Engine) {
    eng.scene.add(this.root);
  }
  begin(): void {
    this.time = this.timeMax;
  }
  abstract update(dt: number): void;
  abstract action(): void;
  abstract hud(): Hud;
  abstract common(): Partial<HudCommon>;
  abstract timeUp(): void;
  digit(_n: number): void {}
  pointer(_e: PointerEvt, _ray: THREE.Ray): void {}
  /** XR trigger */
  select(_ray: THREE.Ray): void {
    this.action();
  }
  squeeze(_ray: THREE.Ray): void {}
  focus(): THREE.Vector3 | null {
    return null;
  }
  private owned: { dispose(): void }[] = [];
  /** Register a per-shift GPU resource for cleanup. */
  protected own<T extends { dispose(): void }>(r: T): T {
    this.owned.push(r);
    return r;
  }
  dispose(): void {
    for (const r of this.owned) r.dispose();
    this.root.removeFromParent();
  }

  tick(dt: number) {
    if (this.ended) return;
    this.time = Math.max(0, this.time - dt);
    if (this.combo > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) this.combo = 0;
    }
    if (this.time < 15 && !this.warned) {
      this.warned = true;
      audio.alarm();
      ui.toast('15 seconds left!', 'bad');
    }
    this.update(dt);
    if (!this.ended && this.time <= 0) this.timeUp();
  }

  protected hit(points: number, at: THREE.Vector3 | null, label?: string, tone: 'good' | 'gold' | 'cold' = 'good') {
    this.combo++;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.comboT = this.comboWindow;
    const total = points + Math.min(this.combo - 1, 9) * this.comboStep;
    this.score += total;
    audio.chime(this.combo - 1);
    if (at) this.eng.floatAt(`${label ? `${label} ` : ''}+${total}${this.combo > 1 ? ` ×${this.combo}` : ''}`, at, this.combo > 3 ? 'gold' : tone);
    return total;
  }
  protected miss(points: number, at: THREE.Vector3 | null, label: string) {
    this.combo = 0;
    this.score = Math.max(0, this.score - points);
    ui.flash('bad');
    if (at) this.eng.floatAt(`${label}${points ? ` −${points}` : ''}`, at, 'bad');
  }
  protected finish(title: string, stars: number, rows: ResultRow[]) {
    if (this.ended) return;
    this.ended = true;
    this.eng.finish({ mode: this.id, title, stars, score: Math.round(this.score), tips: Math.round(this.tips * 100) / 100, rows });
  }

  snapshot() {
    return {
      hud: this.hud(),
      common: {
        time: this.time, timeMax: this.timeMax, score: Math.round(this.score), combo: this.combo,
        prompt: null, action: 'Grab', bearing: null, dist: 0, target: '', ...this.common(),
      } satisfies HudCommon,
    };
  }
}

/** Shared shelf targeting for the two walking modes. */
export function aimSlot(slots: Slot[], w: Walker, ok: (s: Slot) => boolean, range = 3): Slot | null {
  const f = w.forward;
  let best: Slot | null = null;
  let bs = 1e9;
  for (const s of slots) {
    const dx = s.pos.x - w.pos.x;
    const dz = s.pos.z - w.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > range || dx * s.normal.x + dz * s.normal.z > -0.2) continue;
    const dot = d > 0.01 ? (dx * f.x + dz * f.z) / d : 1;
    if (dot < 0.15 || !ok(s)) continue;
    const score = d + (1 - dot) * 2.2 + Math.abs(s.pos.y - 1.35) * 0.35;
    if (score < bs) {
      bs = score;
      best = s;
    }
  }
  return best;
}
const hitP = new THREE.Vector3();
export function raySlot(slots: Slot[], ray: THREE.Ray): { slot: Slot; dist: number } | null {
  let best: { slot: Slot; dist: number } | null = null;
  for (const s of slots) {
    if (ray.direction.dot(s.normal) > 0) continue;
    const p = ray.intersectBox(s.box, hitP);
    if (!p) continue;
    const dist = p.distanceTo(ray.origin);
    if (!best || dist < best.dist) best = { slot: s, dist };
  }
  return best;
}
/** Cheapest walk target for a product. */
export function nearestSlot(slots: Slot[], id: string, from: THREE.Vector3): Slot | null {
  let best: Slot | null = null;
  let bd = 1e9;
  for (const s of slots) {
    if (s.product.id !== id) continue;
    // prefer eye-level facings
    const d = Math.hypot(s.stand.x - from.x, s.stand.z - from.z) + Math.abs(s.pos.y - 1.35) * 1.5;
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  return best;
}
export function floorHit(ray: THREE.Ray): THREE.Vector3 | null {
  if (ray.direction.y > -0.05) return null;
  const k = -ray.origin.y / ray.direction.y;
  return k < 14 ? ray.at(k, new THREE.Vector3()) : null;
}
