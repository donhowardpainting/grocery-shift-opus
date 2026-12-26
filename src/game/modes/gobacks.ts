import * as THREE from 'three';
import { audio } from '../audio';
import { DEPTS, PRODUCT, PRODUCTS, type Product } from '../catalog';
import type { Engine } from '../engine';
import type { PointerEvt } from '../input';
import { BIN, type Slot } from '../market';
import { productMesh } from '../materials';
import { ui, type HeldRow, type Hud } from '../ui-store';
import { Walker } from '../walker';
import { aimSlot, floorHit, ModeBase, nearestSlot, raySlot } from './base';

interface Item {
  uid: number;
  p: Product;
  melt: number;
  mesh: THREE.Mesh;
  spoiled: boolean;
  settled: boolean;
}
const HOLD = 4;
const TOTAL = 12;
const BIN_STAND = new THREE.Vector3(BIN.x, 0, BIN.z - 1.5);

export class GoBacks extends ModeBase {
  readonly id = 'gobacks' as const;
  timeMax = 170;
  protected comboWindow = 16;
  private walker: Walker;
  private bin: Item[] = [];
  private held: Item[] = [];
  private sel = 0;
  private near: Slot | null = null;
  private goal: Slot | null = null;
  private goalT = 0;
  private returned = 0;
  private wrong = 0;
  private spoiled = 0;
  private coldSaves = 0;
  private atBin = false;
  private hands = new THREE.Group();
  private busy = 0;
  private wasFull = false;

  constructor(eng: Engine) {
    super(eng);
    this.walker = new Walker(eng, eng.market.colliders, BIN.x - 0.6, BIN.z - 2.6, Math.PI + 0.22);
    this.walker.pitch = -0.1;
    this.fillBin();
    (eng.inXr ? eng.rig : eng.camera).add(this.hands);
  }

  private fillBin() {
    const from = (ids: string[], n: number) => {
      const pool = [...ids];
      return Array.from({ length: n }, () => PRODUCT[pool.splice(Math.floor(Math.random() * pool.length), 1)[0]]);
    };
    const by = (f: (p: Product) => boolean) => PRODUCTS.filter(f).map((p) => p.id);
    const list = [
      ...from(['icecream', 'mint', 'pizza', 'peas'], 3),
      ...from(['milk', 'eggs', 'yogurt', 'cheese'], 2),
      ...from(by((p) => p.dept === 'produce'), 2),
      ...from(by((p) => p.dept === 'bakery' && p.shape !== 'cake'), 1),
      ...from(by((p) => p.dept === 'dry'), 2),
      ...from(['spray', 'dish', 'bleach', 'towels'], 1),
      ...from(by((p) => p.dept === 'beverage'), 1),
    ].sort(() => Math.random() - 0.5);
    this.bin = list.slice(0, TOTAL).map((p, i) => {
      const mesh = productMesh(p.id);
      mesh.position.set(BIN.x + ((i % 4) - 1.5) * 0.33 + (Math.random() - 0.5) * 0.08, 0.36 + Math.floor(i / 4) * 0.2, BIN.z + ((Math.floor(i / 4) % 2) - 0.5) * 0.34);
      mesh.rotation.set((Math.random() - 0.5) * 0.9, Math.random() * 6, (Math.random() - 0.5) * 0.9);
      this.root.add(mesh);
      return { uid: i, p, melt: 1, mesh, spoiled: false, settled: false };
    });
  }

  begin() {
    super.begin();
    ui.toast('Cold items melt in your hands. Grab a load!', 'info');
  }
  focus() {
    return this.walker.pos;
  }

  private melting(it: Item, dt: number, k: number) {
    if (!it.p.cold || it.spoiled) return;
    it.melt -= (dt * k) / (it.p.cold === 'frozen' ? 52 : 80);
    if (it.melt <= 0) {
      it.melt = 0;
      it.spoiled = true;
      this.spoiled++;
      audio.crack();
      this.miss(60, it.mesh.getWorldPosition(new THREE.Vector3()), `${it.p.name} ${it.p.cold === 'frozen' ? 'melted' : 'spoiled'}`);
      ui.toast(`${it.p.name} went bad. Return it for no cold bonus.`, 'bad');
    }
  }

  update(dt: number) {
    const w = this.walker;
    w.update(dt);
    this.eng.setFov(70, 80);
    this.busy -= dt;
    for (const it of this.held) this.melting(it, dt, 1);
    for (const it of this.bin) this.melting(it, dt, 0.22);

    this.layoutHands(dt);
    this.atBin = Math.hypot(w.pos.x - BIN.x, w.pos.z - BIN.z) < 2.7 && this.bin.length > 0;
    const it = this.held[this.sel];
    const full = this.held.length >= HOLD || (!this.bin.length && this.held.length > 0);
    if (full && !this.wasFull) audio.rustle();
    this.wasFull = full;

    // a correct shelf in reach always wins over a closer wrong one
    const cur = this.held[this.sel];
    this.near = cur ? (aimSlot(this.eng.market.slots, w, (q) => this.fits(q, cur), 2.9) ?? aimSlot(this.eng.market.slots, w, () => true, 2.4)) : null;
    const g = this.eng.guide;
    const goBin = !this.held.length || (this.atBin && !full);
    if (goBin) {
      this.goal = null;
      g.aim(BIN_STAND, BIN);
      g.highlight(this.atBin ? new THREE.Box3(new THREE.Vector3(BIN.x - 0.8, 0.1, BIN.z - 0.6), new THREE.Vector3(BIN.x + 0.8, 1.15, BIN.z + 0.6)) : null, new THREE.Vector3(0, 0, -1));
    } else if (it) {
      this.goalT -= dt;
      if (!this.goal || this.goal.product.id !== it.p.id || this.goalT <= 0) {
        this.goal = nearestSlot(this.eng.market.slots, it.p.id, w.pos);
        this.goalT = 2.5;
      }
      if (this.goal) g.aim(this.goal.stand, this.goal.pos);
      const match = this.near && this.fits(this.near, it);
      const show = match ? this.near : this.goal;
      g.highlight(show ? show.box : null, show?.normal);
    }
    g.update(dt, this.eng.time, w.pos, this.eng.nav);
  }

  private layoutHands(dt: number) {
    const narrow = this.eng.camera.aspect < 0.8;
    const sp = narrow ? 0.095 : 0.17;
    const xr = this.eng.inXr;
    this.hands.position.set(0, xr ? 1.05 : narrow ? -0.2 : -0.315, xr ? -0.6 : -0.62);
    const k = Math.min(1, dt * 12);
    this.held.forEach((it, i) => {
      if (!it.settled) return;
      const m = it.mesh;
      const active = i === this.sel;
      const s = (narrow ? 0.3 : 0.44) * (active ? 1.12 : 0.95) * Math.min(1, 0.34 / Math.max(...it.p.dim));
      const tx = (i - (this.held.length - 1) / 2) * sp;
      m.position.lerp(new THREE.Vector3(tx, (active ? 0.03 : 0) + Math.sin(this.eng.time * 2 + i) * 0.003, active ? 0.03 : 0), k);
      m.rotation.set(0.08, active ? Math.sin(this.eng.time * 1.4) * 0.4 : 0.15, 0);
      m.scale.setScalar(m.scale.x + (s - m.scale.x) * k);
    });
  }

  private fits(s: Slot, it: Item) {
    return s.product.dept === it.p.dept && s.product.aisle === it.p.aisle;
  }

  digit(n: number) {
    if (n <= this.held.length) {
      this.sel = n - 1;
      audio.tick();
    }
  }
  selectHeld(uid: number) {
    const i = this.held.findIndex((h) => h.uid === uid);
    if (i >= 0) this.digit(i + 1);
  }
  grab(uid?: number) {
    if (!this.atBin || this.busy > 0) return;
    if (this.held.length >= HOLD) {
      ui.toast('Hands full! Return something first.', 'info');
      return;
    }
    const i = uid === undefined ? 0 : this.bin.findIndex((b) => b.uid === uid);
    const [it] = this.bin.splice(Math.max(0, i), 1);
    if (!it) return;
    this.busy = 0.16;
    audio.pop();
    const from = it.mesh.getWorldPosition(new THREE.Vector3());
    this.held.push(it);
    if (this.held.length === 1) this.sel = 0;
    this.eng.fly(it.mesh, from, () => this.hands.getWorldPosition(new THREE.Vector3()), 0.32, 0.25, () => {
      if (!this.held.includes(it)) return;
      it.mesh.scale.setScalar(0.4);
      it.mesh.position.set(0, 0, 0);
      it.settled = true;
      this.hands.add(it.mesh);
    });
  }

  action() {
    const full = this.held.length >= HOLD;
    if (this.atBin && !full) return this.grab();
    if (this.near && this.held.length) return this.give(this.near);
    if (!this.held.length) ui.toast('Head to the Go-Backs bin at the Service Desk.', 'info');
    else {
      const it = this.held[this.sel];
      ui.toast(`${it.p.name}: ${DEPTS[it.p.dept].name}, aisle ${it.p.aisle}`, 'info');
    }
  }
  pointer(e: PointerEvt, ray: THREE.Ray) {
    if (e.kind === 'tap') this.tryRay(ray, 3.9);
  }
  select(ray: THREE.Ray) {
    this.tryRay(ray, 4.6);
  }
  squeeze(ray: THREE.Ray) {
    const p = floorHit(ray);
    if (p) this.walker.teleport(p.x, p.z);
  }
  private tryRay(ray: THREE.Ray, range: number) {
    if (this.atBin && ray.intersectsBox(new THREE.Box3(new THREE.Vector3(BIN.x - 0.9, 0, BIN.z - 0.7), new THREE.Vector3(BIN.x + 0.9, 1.5, BIN.z + 0.7)))) {
      const hit = this.bin.find((b) => ray.distanceToPoint(b.mesh.position) < 0.16);
      return this.grab(hit?.uid);
    }
    if (!this.held.length) return;
    const h = raySlot(this.eng.market.slots, ray);
    if (h && h.dist <= range) this.give(h.slot);
    else if (this.near) this.give(this.near);
  }

  private give(s: Slot) {
    const it = this.held[this.sel];
    if (!it || this.busy > 0) return;
    this.busy = 0.25;
    if (!this.fits(s, it)) {
      this.wrong++;
      audio.buzz();
      this.miss(20, s.pos, 'Wrong shelf');
      ui.toast(`${it.p.name} goes to ${DEPTS[it.p.dept].name}, aisle ${it.p.aisle}`, 'bad');
      return;
    }
    // land on the matching facing when there is one in reach
    let slot = s;
    if (s.product.id !== it.p.id) slot = aimSlot(this.eng.market.slots, this.walker, (q) => q.product.id === it.p.id, 3.4) ?? s;
    this.held.splice(this.sel, 1);
    this.sel = Math.min(this.sel, Math.max(0, this.held.length - 1));
    const to = slot.product.id === it.p.id ? this.eng.market.gap(slot) : slot.pos.clone();
    const from = it.mesh.getWorldPosition(new THREE.Vector3());
    it.mesh.removeFromParent();
    it.mesh.scale.setScalar(1);
    it.mesh.rotation.set(0, 0, 0);
    this.eng.fly(it.mesh, from, () => to, 0.34, 0.2, () => {
      if (slot.product.id === it.p.id) this.eng.market.refill(slot);
    });
    audio.pop();
    this.returned++;
    this.tips += 0.5;
    const cold = it.p.cold && !it.spoiled;
    if (cold) {
      this.coldSaves++;
      this.tips += it.melt;
      const bonus = Math.round(it.melt * 120);
      this.hit(100 + bonus, slot.pos, 'Cold save!', 'cold');
    } else this.hit(it.spoiled ? 40 : 100, slot.pos, 'Returned');
    if (this.returned >= TOTAL) this.done(true);
    else if (!this.held.length && this.bin.length) ui.toast(`${this.bin.length} left in the bin`, 'info');
  }

  private done(all: boolean) {
    if (all) {
      this.score += Math.ceil(this.time) * 6;
      this.tips += 2;
    }
    const s = this.score;
    const stars = s >= 2500 && this.spoiled === 0 && all ? 3 : s >= 1650 ? 2 : s >= 700 ? 1 : 0;
    this.finish(all ? 'Bin cleared!' : 'Shift over', stars, [
      { label: 'Returned', value: `${this.returned} / ${TOTAL}`, good: all },
      { label: 'Cold saves', value: String(this.coldSaves), good: this.coldSaves >= 4 },
      { label: 'Melted or spoiled', value: String(this.spoiled), good: this.spoiled === 0 },
      { label: 'Wrong shelves', value: String(this.wrong), good: this.wrong === 0 },
      { label: 'Best combo', value: `×${this.bestCombo}`, good: this.bestCombo > 4 },
    ]);
  }
  timeUp() {
    this.done(false);
  }

  common() {
    const g = this.eng.guide;
    const w = this.walker;
    const to = Math.atan2(-(g.next.x - w.pos.x), -(g.next.y - w.pos.z));
    const it = this.held[this.sel];
    const grabbing = this.atBin && this.held.length < HOLD;
    return {
      prompt: grabbing ? 'Grab from the bin' : this.near && it ? (this.fits(this.near, it) ? `Return ${it.p.name}` : `${DEPTS[this.near.product.dept].name} shelf`) : null,
      action: grabbing || !it ? 'Grab' : 'Return',
      bearing: w.heading - to,
      dist: g.distance,
      target: it && !(grabbing && this.goal === null) ? `${it.p.name} · Aisle ${it.p.aisle}` : 'Go-Backs bin',
    };
  }
  private row = (i: Item): HeldRow => ({
    uid: i.uid, name: i.p.name, dept: DEPTS[i.p.dept].name, aisle: i.p.aisle, color: DEPTS[i.p.dept].color,
    melt: i.p.cold ? i.melt : null, frozen: i.p.cold === 'frozen',
  });
  hud(): Hud {
    return { kind: 'gobacks', held: this.held.map(this.row), sel: this.sel, bin: this.bin.map(this.row), atBin: this.atBin, left: this.bin.length, total: TOTAL };
  }
  dispose() {
    super.dispose();
    this.hands.removeFromParent();
  }
}
