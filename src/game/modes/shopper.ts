import * as THREE from 'three';
import { audio } from '../audio';
import { DEPTS, PRODUCT, PRODUCTS, SUBS, type Product } from '../catalog';
import type { Engine } from '../engine';
import type { PointerEvt } from '../input';
import { STAGING, type Slot } from '../market';
import { productMesh, surf } from '../materials';
import { makeCart } from '../props';
import { bayTex } from '../textures';
import { ui, type Hud } from '../ui-store';
import { Walker } from '../walker';
import { aimSlot, floorHit, ModeBase, nearestSlot, raySlot } from './base';

interface Line {
  p: Product;
  qty: number;
  got: number;
  oos: boolean;
  sub?: string;
}
const NAMES = ['Maya R.', 'Theo K.', 'Priya S.', 'Marcus B.', 'June W.', 'Omar D.', 'Elena V.', 'Sam P.'];
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

export class Shopper extends ModeBase {
  readonly id = 'shopper' as const;
  timeMax = 180;
  private lines: Line[] = [];
  private walker: Walker;
  private cart = makeCart();
  private swing = 0;
  private stack: THREE.Object3D[] = [];
  private customer = pick(NAMES);
  private chosen = -1;
  private near: Slot | null = null;
  private goal: Slot | null = null;
  private goalT = 0;
  private wrong = 0;
  private subGrade: 'best' | 'ok' | 'bad' | null = null;
  private scanner = new THREE.Group();
  private laser: THREE.Mesh;
  private kick = 0;
  private busy = 0;

  constructor(eng: Engine) {
    super(eng);
    this.walker = new Walker(eng, eng.market.colliders, -11.2, -5.4, 0.35);
    this.buildOrder();
    eng.rig.add(this.cart);
    // handheld scanner
    const dark = surf({ color: '#4a5158', rough: 0.5 });
    const yellow = surf({ color: '#ffd23f', rough: 0.5 });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.rotation.x = rx;
      this.scanner.add(o);
    };
    add(new THREE.BoxGeometry(0.075, 0.06, 0.16), dark, 0, 0, 0);
    add(new THREE.BoxGeometry(0.079, 0.018, 0.12), yellow, 0, 0.02, 0.01);
    add(new THREE.CapsuleGeometry(0.02, 0.1, 3, 8), dark, 0, -0.085, 0.045, 0.3);
    add(new THREE.BoxGeometry(0.055, 0.03, 0.004), surf({ color: '#300', glow: '#ff2b1c', glowI: 1.2 }), 0, 0, -0.082);
    this.laser = new THREE.Mesh(
      new THREE.PlaneGeometry(0.7, 2.2).rotateX(-Math.PI / 2).translate(0, 0, -1.1),
      new THREE.MeshBasicMaterial({ color: '#ff2a1a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.laser.position.z = -0.09;
    this.scanner.add(this.laser);
    this.attachScanner();
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 3.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: this.own(bayTex('PICKUP STAGING', '#17c06b')), transparent: true, depthWrite: false }));
    pad.position.set(STAGING.x, 0.02, STAGING.z);
    pad.renderOrder = 1;
    this.root.add(pad);
  }

  private attachScanner() {
    const c = this.eng.xr.hand(1);
    if (this.eng.inXr && c) {
      c.add(this.scanner);
      this.scanner.position.set(0, 0, -0.02);
      this.scanner.scale.setScalar(1);
    } else this.eng.camera.add(this.scanner);
  }

  private buildOrder() {
    const oos = pick(Object.keys(SUBS));
    const avoid = new Set([oos, ...SUBS[oos].options.map((o) => o.product)]);
    const chosen: Product[] = [PRODUCT[oos]];
    const from = (aisles: number[], n: number) => {
      const pool = PRODUCTS.filter((p) => aisles.includes(p.aisle) && !avoid.has(p.id) && !chosen.includes(p));
      for (let i = 0; i < n && pool.length; i++) chosen.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    };
    from([1], 2);
    from([2], 1);
    from([3, 4], 2);
    from([5, 6], 1);
    from([7, 8], 1);
    chosen.sort((a, b) => a.aisle - b.aisle);
    // keep the surprise for mid-order
    const at = chosen.findIndex((p) => p.id === oos);
    if (at === 0) [chosen[0], chosen[1]] = [chosen[1], chosen[0]];
    this.lines = chosen.map((p) => ({ p, qty: p.id === oos ? 1 : 1 + Math.floor(Math.random() * 1.6), got: 0, oos: p.id === oos }));
    this.eng.market.sellOut(oos);
  }

  begin() {
    super.begin();
    ui.toast(`New pickup order for ${this.customer}`, 'info');
  }

  focus() {
    return this.walker.pos;
  }
  private get remaining() {
    return this.lines.filter((l) => l.got < l.qty);
  }

  update(dt: number) {
    const w = this.walker;
    w.update(dt);
    this.eng.setFov(70, 80);
    this.busy -= dt;
    audio.setRattle(Math.min(1, w.speed / 5));

    // cart swings beside you when a shelf is close ahead
    const f = w.forward;
    let blockedAhead = 0;
    for (const d of [0.9, 1.4, 1.9]) if (w.blocked(w.pos.x + f.x * d, w.pos.z + f.z * d, 0.12)) blockedAhead = 1;
    this.swing += (blockedAhead - this.swing) * Math.min(1, dt * 6);
    const s = this.swing;
    this.cart.position.set(-1.0 * s, 0, -1.18 + s * 0.7);
    this.cart.rotation.y = 0.18 * s + Math.sin(this.eng.time * 9) * 0.004 * w.speed;
    this.cart.visible = !this.eng.inXr || s < 0.6;

    this.kick = Math.max(0, this.kick - dt * 3.2);
    (this.laser.material as THREE.MeshBasicMaterial).opacity = this.kick > 0.35 ? 0.5 : 0;
    if (!this.eng.inXr) {
      const narrow = this.eng.camera.aspect < 0.8;
      this.scanner.scale.setScalar(narrow ? 0.62 : 0.9);
      this.scanner.position.set(narrow ? 0.13 : 0.32, -0.245 + this.kick * 0.03, -0.56 + this.kick * 0.05);
      this.scanner.rotation.set(0.1 + this.kick * 0.12, 0.12, 0);
    }

    const left = this.remaining;
    if (!left.length) {
      this.near = null;
      this.eng.guide.highlight(null);
      this.eng.guide.aim(STAGING);
      if (Math.hypot(w.pos.x - STAGING.x, w.pos.z - STAGING.z) < 2.1) return this.deliver();
    } else {
      const need = new Set(left.map((l) => l.p.id));
      this.near = aimSlot(this.eng.market.slots, w, (q) => need.has(q.product.id));
      this.goalT -= dt;
      const cur = this.current();
      if (!this.goal || this.goal.product.id !== cur.p.id || this.goalT <= 0) {
        this.goal = nearestSlot(this.eng.market.slots, cur.p.id, w.pos);
        this.goalT = 2.5;
      }
      const show = this.near ?? this.goal;
      if (this.goal) this.eng.guide.aim(this.goal.stand, this.goal.pos);
      this.eng.guide.highlight(show ? show.box : null, show?.normal);
    }
    this.eng.guide.update(dt, this.eng.time, w.pos, this.eng.nav);
  }

  private current(): Line {
    const c = this.lines[this.chosen];
    return c && c.got < c.qty ? c : this.remaining[0];
  }

  /** Tap a row on the scanner list to route to it. */
  digit(n: number) {
    if (n - 1 < this.lines.length) this.chosen = n - 1;
  }
  route(id: string) {
    this.chosen = this.lines.findIndex((l) => l.p.id === id);
    audio.tick();
  }

  action() {
    if (!this.remaining.length) {
      ui.toast('All picked! Follow the arrows to Pickup Staging.', 'info');
      return;
    }
    if (this.near) this.scan(this.near);
    else {
      this.kick = 1;
      audio.tick();
      ui.toast(`Nothing on the list here. ${this.current().p.name} is in aisle ${this.current().p.aisle}.`, 'info');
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
    const h = raySlot(this.eng.market.slots, ray);
    if (!h) return;
    if (h.dist > range) {
      if (this.near) this.scan(this.near);
      return;
    }
    this.scan(h.slot);
  }

  private scan(s: Slot) {
    if (this.busy > 0) return;
    this.busy = 0.22;
    this.kick = 1;
    const line = this.lines.find((l) => l.p.id === s.product.id);
    if (!line || line.got >= line.qty) {
      audio.buzz();
      this.wrong++;
      this.miss(25, s.pos, line ? 'Already have it' : 'Not on list');
      return;
    }
    if (line.oos) return this.openSub(line);
    audio.beep();
    setTimeout(() => audio.pop(), 90);
    const from = this.eng.market.take(s);
    this.collect(line, s.product.id, from);
    this.hit(100, s.pos, line.got >= line.qty ? 'Scanned!' : `${line.got}/${line.qty}`);
  }

  private collect(line: Line, id: string, from: THREE.Vector3) {
    line.got++;
    this.tips += 0.35;
    const m = productMesh(id);
    const n = this.stack.length;
    const slot = new THREE.Vector3(((n % 3) - 1) * 0.15, 0.52 + Math.floor(n / 6) * 0.17, 0.12 - (Math.floor(n / 3) % 2) * 0.32);
    this.stack.push(m);
    this.eng.fly(m, from, () => this.cart.localToWorld(slot.clone()), 0.45, 0.4, () => {
      m.position.copy(slot);
      m.rotation.set(0, n * 1.3, 0);
      m.scale.setScalar(0.8);
      this.cart.add(m);
    });
    if (!this.remaining.length) {
      audio.bell();
      ui.toast('Order picked! Take it to Pickup Staging.', 'good');
    }
  }

  private openSub(line: Line) {
    const s = SUBS[line.p.id];
    audio.buzz();
    this.eng.input.reset();
    audio.setRattle(0);
    ui.set({ sub: { item: line.p.name, ask: s.ask, customer: this.customer, options: s.options } });
  }

  chooseSub(i: number) {
    const st = ui.state.sub;
    const line = this.lines.find((l) => l.oos && !l.sub);
    if (!st || !line) return;
    const o = st.options[i];
    if (!o) return;
    ui.set({ sub: null });
    line.sub = PRODUCT[o.product].name;
    this.subGrade = o.verdict;
    const at = this.near?.pos ?? this.walker.pos.clone().setY(1.4);
    this.collect(line, o.product, at.clone());
    if (o.verdict === 'best') {
      this.tips += 3;
      audio.beep();
      this.hit(250, at, 'Perfect swap!', 'gold');
      ui.toast(`${this.customer} “${o.reply}”`, 'good');
    } else if (o.verdict === 'ok') {
      this.tips += 1;
      audio.beep();
      this.hit(80, at, 'Okay swap');
      ui.toast(`${this.customer} “${o.reply}”`, 'info');
    } else {
      audio.buzz();
      this.miss(60, at, 'Bad swap');
      ui.toast(`${this.customer} “${o.reply}”`, 'bad');
    }
  }

  private results(delivered: boolean) {
    const units = this.lines.reduce((a, l) => a + l.got, 0);
    const total = this.lines.reduce((a, l) => a + l.qty, 0);
    return [
      { label: 'Items picked', value: `${units} / ${total}`, good: units === total },
      { label: 'Wrong scans', value: String(this.wrong), good: this.wrong === 0 },
      { label: 'Substitution', value: this.subGrade === 'best' ? 'Perfect match' : this.subGrade === 'ok' ? 'Acceptable' : this.subGrade === 'bad' ? 'Unhappy' : 'Skipped', good: this.subGrade === 'best' },
      { label: 'Best combo', value: `×${this.bestCombo}`, good: this.bestCombo > 5 },
      { label: 'Time left', value: delivered ? `${Math.ceil(this.time)}s` : 'Out of time', good: delivered },
    ];
  }
  private deliver() {
    this.score += 200 + Math.ceil(this.time) * 6;
    this.tips += 2 + this.time * 0.03;
    const stars = 1 + (this.score >= 2100 ? 1 : 0) + (this.score >= 2700 && this.wrong <= 1 && this.subGrade !== 'bad' ? 1 : 0);
    this.finish(stars === 3 ? 'Flawless pickup!' : 'Order delivered', stars, this.results(true));
  }
  timeUp() {
    this.finish('The customer is waiting…', this.remaining.length ? 0 : 1, this.results(false));
  }

  common() {
    const g = this.eng.guide;
    const cur = this.remaining[0] ? this.current() : null;
    const w = this.walker;
    const to = Math.atan2(-(g.next.x - w.pos.x), -(g.next.y - w.pos.z));
    return {
      prompt: this.near ? `${this.near.product.name}` : null,
      action: 'Scan',
      bearing: w.heading - to,
      dist: g.distance,
      target: cur ? cur.p.name : 'Pickup Staging',
    };
  }
  hud(): Hud {
    const cur = this.remaining[0] ? this.current() : null;
    return {
      kind: 'shopper', customer: this.customer, staging: !cur,
      done: this.lines.reduce((a, l) => a + l.got, 0),
      total: this.lines.reduce((a, l) => a + l.qty, 0),
      rows: this.lines.map((l) => ({
        id: l.p.id, name: l.p.name, size: l.p.size, dept: DEPTS[l.p.dept].name, aisle: l.p.aisle, qty: l.qty, got: l.got,
        cold: !!l.p.cold, fragile: !!l.p.fragile, active: l === cur, sub: l.sub,
      })),
    };
  }
  dispose() {
    super.dispose();
    this.cart.removeFromParent();
    this.scanner.removeFromParent();
  }
}
