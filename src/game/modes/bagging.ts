import * as THREE from 'three';
import { audio } from '../audio';
import { isHeavy, PRODUCT, PRODUCTS, type Product } from '../catalog';
import type { Engine } from '../engine';
import type { PointerEvt } from '../input';
import { HERO_LANE_X } from '../market';
import { productMesh, surf } from '../materials';
import { LOOKS, makeBag, makePerson, type Person } from '../props';
import { canvasTex, DISPLAY, rng } from '../textures';
import { ui, type BagRow, type Hud } from '../ui-store';
import { ModeBase } from './base';

interface BeltItem {
  uid: number;
  p: Product;
  mesh: THREE.Mesh;
  lane: number;
  z: number;
}
interface Bag {
  g: THREE.Group;
  mat: THREE.Material;
  items: Product[];
  stack: THREE.Object3D[];
  weight: number;
  crushed: boolean;
  coldBonus: number;
  leaving: number;
  wobble: number;
}

const BAGS = 4;
const CAP = 14;
const MAX_ITEMS = 6;
const Z_START = -8.35;
const Z_END = -5.62;
const TABLE_Y = 0.8;
const BAG_Z = -4.3;
const PITCH = 0.56;
const CUSTOMERS = ['Mr. Alvarez', 'Dana & kids', 'Coach Lee', 'Grandma Jo'];

const kraft = () =>
  canvasTex(256, 256, (c) => {
    const r = rng(6);
    c.fillStyle = '#cf9f66';
    c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1600; i++) {
      c.fillStyle = `rgba(${r() > 0.5 ? '255,226,180' : '96,58,22'},${r() * 0.16})`;
      c.fillRect(r() * 256, r() * 256, 1, 3 + r() * 9);
    }
    c.strokeStyle = 'rgba(90,54,20,.22)';
    c.lineWidth = 2;
    for (const x of [40, 216]) {
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x, 256);
      c.stroke();
    }
    c.fillStyle = '#1d6b42';
    c.beginPath();
    c.arc(128, 140, 62, 0, 7);
    c.fill();
    c.fillStyle = '#fff7dc';
    c.textAlign = 'center';
    c.font = `800 31px ${DISPLAY}`;
    c.fillText('Fresh', 128, 136);
    c.fillText('Fields', 128, 166);
  });

export class Bagging extends ModeBase {
  readonly id = 'bagging' as const;
  timeMax = 150;
  protected comboWindow = 9;
  protected comboStep = 5;
  private bags: Bag[] = [];
  private belt: BeltItem[] = [];
  private queue: Product[] = [];
  private customer = -1;
  private customers = 3;
  private patience = 100;
  private uid = 0;
  private sel: number | null = null;
  private drag: { it: BeltItem; plane: THREE.Plane } | null = null;
  private stars = 0;
  private sent = 0;
  private crushedN = 0;
  private violations = 0;
  private ripped = 0;
  private coldChains = 0;
  private spawnT = 0;
  private wrapUp = 0;
  private kraft = this.own(kraft());
  private marker: THREE.Mesh;
  private shopper: Person | null = null;
  private hovered = -1;
  private center = new THREE.Vector3(HERO_LANE_X, 0, -5);
  private beltSpeed = 0.5;

  constructor(eng: Engine) {
    super(eng);
    // bagging counter
    const steel = surf({ color: '#59606a', rough: 0.35, metal: 0.4 });
    const green = surf({ color: '#2f7f55', rough: 0.45 });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = o.receiveShadow = true;
      this.root.add(o);
      return o;
    };
    add(new THREE.BoxGeometry(2.5, 0.72, 0.62), green, HERO_LANE_X, 0.36, BAG_Z);
    add(new THREE.BoxGeometry(2.56, 0.06, 0.72), steel, HERO_LANE_X, TABLE_Y - 0.035, BAG_Z);
    for (let i = 0; i < BAGS; i++) {
      add(new THREE.CylinderGeometry(0.21, 0.21, 0.012, 28), surf({ color: '#ffd23f' }), this.bagX(i), TABLE_Y + 0.0, BAG_Z).castShadow = false;
      this.bags.push(this.freshBag(i));
    }
    this.marker = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.1, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: '#ffe14d', toneMapped: false }));
    this.root.add(this.marker);
  }

  begin() {
    super.begin();
    this.nextCustomer();
    if (this.eng.inXr) {
      this.eng.rig.position.set(HERO_LANE_X, 0, -3.4);
      this.eng.rig.rotation.set(0, 0, 0);
    }
  }
  focus() {
    return this.center;
  }
  private bagX(i: number) {
    return HERO_LANE_X + (i - (BAGS - 1) / 2) * PITCH;
  }

  private freshBag(i: number): Bag {
    const { mesh, mat } = makeBag(this.kraft);
    const g = new THREE.Group();
    g.add(mesh);
    g.position.set(this.bagX(i), TABLE_Y, BAG_Z);
    this.root.add(g);
    return { g, mat, items: [], stack: [], weight: 0, crushed: false, coldBonus: 0, leaving: 0, wobble: 1 };
  }

  private nextCustomer() {
    this.customer++;
    if (this.customer >= this.customers) return this.end(true);
    this.patience = 100;
    this.beltSpeed = 0.5 + this.customer * 0.1;
    const pool = (f: (p: Product) => boolean, n: number) => PRODUCTS.filter(f).sort(() => Math.random() - 0.5).slice(0, n);
    const count = this.customer;
    const list = [
      ...pool((p) => isHeavy(p) && !p.chem && !p.cold, 2),
      PRODUCT[Math.random() < 0.5 ? 'milk' : 'milk2'],
      ...pool((p) => !!p.fragile && p.shape !== 'cake', 2 + (count > 0 ? 1 : 0)),
      ...pool((p) => p.cold === 'frozen', 2),
      ...pool((p) => p.cold === 'chill' && !isHeavy(p) && !p.fragile, 1),
      ...pool((p) => p.dept === 'produce', 1 + (count > 1 ? 1 : 0)),
      ...pool((p) => !!p.chem, count > 0 ? 2 : 1),
      ...pool((p) => p.dept === 'dry' && !isHeavy(p) && !p.fragile, count),
    ];
    // open with something sturdy so the first move is always sensible
    const [head, ...rest] = list;
    this.queue = [head, ...rest.sort(() => Math.random() - 0.5)];
    this.wrapUp = 0;
    this.shopper?.root.removeFromParent();
    const s = makePerson(LOOKS[(this.customer * 2 + 3) % LOOKS.length]);
    s.root.position.set(HERO_LANE_X + 0.98, 0, -6.9);
    s.root.rotation.y = Math.PI * 0.75;
    this.root.add(s.root);
    this.shopper = s;
    ui.toast(`Now bagging for ${CUSTOMERS[this.customer]}`, 'info');
    if (this.customer) audio.bell();
  }

  /* ---------- frame ---------- */
  update(dt: number) {
    let moving = false;
    this.spawnT -= dt;
    if (this.queue.length && this.spawnT <= 0 && !this.belt.some((b) => b.z < Z_START + 0.5)) {
      const p = this.queue.shift()!;
      const mesh = productMesh(p.id);
      this.root.add(mesh);
      this.belt.push({ uid: ++this.uid, p, mesh, lane: this.uid % 2 ? -0.17 : 0.17, z: Z_START });
      this.spawnT = 0.75;
    }
    this.belt.sort((a, b) => b.z - a.z);
    this.belt.forEach((it, i) => {
      let lim = Z_END;
      for (let j = 0; j < i; j++) {
        const o = this.belt[j];
        const need = Math.abs(o.lane - it.lane) < 0.2 ? 0.46 : 0.2;
        lim = Math.min(lim, o.z - need);
      }
      if (it.z < lim) {
        it.z = Math.min(lim, it.z + this.beltSpeed * dt);
        moving = true;
      }
      if (this.drag?.it === it) return;
      const on = this.active() === it;
      const m = it.mesh;
      const k = Math.min(1, dt * 14);
      m.position.x += (HERO_LANE_X + it.lane - m.position.x) * (m.position.x === 0 ? 1 : k);
      m.position.y += (0.905 + (on ? 0.07 : 0) - m.position.y) * (m.position.y === 0 ? 1 : k);
      m.position.z += (it.z - m.position.z) * (m.position.z === 0 ? 1 : k);
      m.rotation.y += ((on ? Math.sin(this.eng.time * 2.4) * 0.35 : 0) - m.rotation.y) * k;
    });
    if (moving) this.eng.market.heroBelt.offset.y += (this.beltSpeed * dt * 6) / 3.1;
    audio.setHum(moving ? 1 : 0.15);

    const a = this.active();
    this.marker.visible = !!a && !this.drag;
    if (a) this.marker.position.set(a.mesh.position.x, a.mesh.position.y + a.p.dim[1] + 0.14 + Math.sin(this.eng.time * 5) * 0.02, a.mesh.position.z);

    // a jammed belt annoys people
    const waiting = this.belt.filter((b) => b.z > Z_END - 1.3).length;
    this.patience = Math.max(0, this.patience - dt * (0.7 + Math.max(0, waiting - 2) * 0.75));
    if (this.shopper) {
      const s = this.shopper;
      s.head.rotation.y = Math.sin(this.eng.time * 0.8) * 0.3;
      s.armR.rotation.x = this.patience < 40 ? -1.6 + Math.sin(this.eng.time * 9) * 0.25 : -0.15;
      s.legR.rotation.x = this.patience < 40 ? Math.max(0, Math.sin(this.eng.time * 11)) * -0.2 : 0;
    }

    this.bags.forEach((b, i) => {
      b.wobble *= Math.exp(-dt * 7);
      const w = Math.sin(this.eng.time * 26) * b.wobble * 0.07;
      const hot = this.hovered === i || (this.drag && this.nearBag(this.drag.it.mesh.position) === i);
      b.g.scale.set(1 + w + (hot ? 0.05 : 0), 1 - w + (hot ? 0.05 : 0), 1 + w);
    });

    if (!this.queue.length && !this.belt.length) {
      this.wrapUp += dt;
      if (this.wrapUp > 1.1) {
        this.bags.forEach((b, i) => b.items.length && this.send(i));
        const bonus = Math.round(this.patience * 2);
        this.score += bonus;
        this.tips += this.patience * 0.02;
        ui.toast(`${CUSTOMERS[this.customer]} leaves happy +${bonus}`, 'good');
        this.nextCustomer();
      }
    }
    this.camera();
  }

  private camera() {
    const e = this.eng;
    if (e.inXr) return;
    const asp = e.camera.aspect;
    const tall = asp < 0.8;
    e.setFov(asp > 1.9 ? 44 : 48, 58);
    const half = THREE.MathUtils.degToRad(e.camera.fov / 2);
    const need = 1.3 / (Math.tan(half) * asp);
    const dist = Math.max(asp > 1.9 ? 3.2 : 3.25, need);
    const look = new THREE.Vector3(HERO_LANE_X, tall ? 0.72 : 0.78, tall ? -5.25 : asp > 1.9 ? -4.9 : -5.05);
    const dir = tall ? new THREE.Vector3(0, 0.78, 0.63) : new THREE.Vector3(0, 0.53, 0.85);
    const p = look.clone().addScaledVector(dir, dist);
    p.x += Math.sin(e.time * 0.4) * 0.03;
    // keep clear of the lane sign and the front windows
    p.z = Math.min(p.z, -0.6);
    e.setCamera(p, look);
  }

  private active(): BeltItem | null {
    return this.belt.find((b) => b.uid === this.sel) ?? this.belt[0] ?? null;
  }
  private nearBag(p: THREE.Vector3) {
    let best = -1;
    let bd = 0.36;
    for (let i = 0; i < BAGS; i++) {
      const d = Math.hypot(p.x - this.bagX(i), (p.z - BAG_Z) * 0.6);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }

  /* ---------- input ---------- */
  private rayItem(ray: THREE.Ray): BeltItem | null {
    let best: BeltItem | null = null;
    let bd = 1e9;
    const box = new THREE.Box3();
    const p = new THREE.Vector3();
    for (const b of this.belt) {
      box.setFromObject(b.mesh).expandByScalar(0.05);
      const h = ray.intersectBox(box, p);
      if (h && h.distanceTo(ray.origin) < bd) {
        bd = h.distanceTo(ray.origin);
        best = b;
      }
    }
    return best;
  }
  private rayBag(ray: THREE.Ray): number {
    const p = new THREE.Vector3();
    let best = -1;
    let bd = 1e9;
    for (let i = 0; i < BAGS; i++) {
      const x = this.bagX(i);
      const h = ray.intersectBox(new THREE.Box3(new THREE.Vector3(x - 0.25, TABLE_Y - 0.05, BAG_Z - 0.2), new THREE.Vector3(x + 0.25, TABLE_Y + 0.72, BAG_Z + 0.2)), p);
      if (h && h.distanceTo(ray.origin) < bd) {
        bd = h.distanceTo(ray.origin);
        best = i;
      }
    }
    return best;
  }

  pointer(e: PointerEvt, ray: THREE.Ray) {
    if (e.kind === 'hover') {
      this.hovered = this.rayBag(ray);
      return;
    }
    if (e.kind === 'down') {
      const it = this.rayItem(ray);
      if (it) {
        this.sel = it.uid;
        audio.tick();
        this.drag = { it, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0.75, 0.66), it.mesh.position.clone().setY(1.25)) };
      }
      return;
    }
    if (e.kind === 'move' && this.drag) {
      const p = ray.intersectPlane(this.drag.plane, new THREE.Vector3());
      if (p) this.drag.it.mesh.position.set(THREE.MathUtils.clamp(p.x, HERO_LANE_X - 1.5, HERO_LANE_X + 1.5), Math.max(0.95, p.y - this.drag.it.p.dim[1] / 2), THREE.MathUtils.clamp(p.z, -8.4, -3.8));
      return;
    }
    if (e.kind === 'up' && this.drag) {
      const { it } = this.drag;
      this.drag = null;
      if (Math.hypot(it.mesh.position.x - (HERO_LANE_X + it.lane), it.mesh.position.z - it.z) < 0.2) return;
      const card = document.elementsFromPoint(e.clientX, e.clientY).map((n) => (n as HTMLElement).closest?.<HTMLElement>('[data-bag]')).find(Boolean);
      let i = card ? Number(card.dataset.bag) : this.rayBag(ray);
      if (i < 0) i = this.nearBag(it.mesh.position);
      if (i >= 0) this.place(i, it);
      return;
    }
    if (e.kind === 'tap') {
      const it = this.rayItem(ray);
      if (it) {
        this.sel = it.uid;
        return;
      }
      const i = this.rayBag(ray);
      if (i >= 0) this.place(i);
    }
  }
  select(ray: THREE.Ray) {
    const it = this.rayItem(ray);
    if (it) {
      this.sel = it.uid;
      audio.tick();
      return;
    }
    const i = this.rayBag(ray);
    if (i >= 0) this.place(i);
  }
  squeeze(ray: THREE.Ray) {
    const i = this.rayBag(ray);
    if (i >= 0) this.send(i);
  }
  digit(n: number) {
    if (n <= BAGS) this.place(n - 1);
  }
  /** Space / action cycles through what is on the belt. */
  action() {
    if (!this.belt.length) return;
    const i = this.belt.findIndex((b) => b === this.active());
    this.sel = this.belt[(i + 1) % Math.min(this.belt.length, 5)].uid;
    audio.tick();
  }

  /* ---------- rules ---------- */
  place(i: number, item?: BeltItem) {
    const it = item ?? this.active();
    const bag = this.bags[i];
    if (!it || !bag) return;
    const p = it.p;
    const at = new THREE.Vector3(this.bagX(i), TABLE_Y + 0.6, BAG_Z);
    if (bag.items.length >= MAX_ITEMS) {
      audio.buzz();
      ui.toast(`Bag ${i + 1} is full. Send it!`, 'info');
      return;
    }
    const chem = bag.items.some((q) => q.chem);
    if (bag.items.length && chem !== !!p.chem) {
      this.violations++;
      audio.alarm();
      this.miss(80, at, 'SAFETY VIOLATION');
      ui.toast(p.chem ? `${p.name} can’t ride with food!` : `Bag ${i + 1} has chemicals. No food in there!`, 'bad');
      bag.wobble = 1;
      return;
    }
    this.belt.splice(this.belt.indexOf(it), 1);
    if (this.sel === it.uid) this.sel = null;

    // settle into a 2-wide stack
    const n = bag.items.length;
    const s = Math.min(1, 0.17 / Math.max(p.dim[0], p.dim[2])) * (p.dim[1] > 0.34 ? 0.9 : 1);
    const slot = new THREE.Vector3((n % 2 ? 0.095 : -0.095) * (n === 0 && p.dim[0] > 0.3 ? 0.4 : 1), 0.21 + Math.floor(n / 2) * 0.13, (n % 3) * 0.02 - 0.02);
    const from = it.mesh.position.clone();
    it.mesh.rotation.set(0, 0, 0);
    bag.stack.push(it.mesh);
    this.eng.fly(it.mesh, from, () => bag.g.localToWorld(slot.clone()), 0.34, 0.5, () => {
      it.mesh.position.copy(slot);
      it.mesh.scale.setScalar(s);
      it.mesh.rotation.set(0, (n - 2) * 0.4, 0);
      if (bag.stack.includes(it.mesh)) bag.g.add(it.mesh);
      bag.wobble = 1;
    });
    audio.pop();
    audio.rustle();

    const crush = isHeavy(p) && bag.items.some((q) => q.fragile);
    const allCold = bag.items.length > 0 && !!p.cold && bag.items.every((q) => q.cold);
    bag.items.push(p);
    bag.weight += p.weight;

    if (bag.weight > CAP) {
      this.ripped++;
      audio.crack();
      this.miss(60, at, 'Bag ripped!');
      ui.toast('Too heavy! That bag split open.', 'bad');
      this.replace(i, true);
      return;
    }
    if (crush) {
      const victim = bag.items.find((q) => q.fragile)!;
      bag.crushed = true;
      this.crushedN++;
      audio.crack();
      this.miss(60, at, `Crushed the ${victim.name.toLowerCase()}!`);
      return;
    }
    if (allCold) {
      bag.coldBonus++;
      this.coldChains++;
      this.hit(45, at, 'Cold Chain', 'cold');
    } else this.hit(p.fragile && bag.items.some(isHeavy) ? 40 : 25, at, p.fragile && bag.items.some(isHeavy) ? 'Fragile on top' : '');
    if (bag.weight > CAP * 0.85) ui.toast(`Bag ${i + 1} is straining. Send it soon.`, 'info');
  }

  send(i: number) {
    const b = this.bags[i];
    if (!b || !b.items.length) return;
    const cold = b.items.filter((p) => p.cold).length;
    const mixed = cold > 0 && cold < b.items.length;
    const chem = b.items.some((p) => p.chem);
    const under = b.weight < 4 && b.items.length < 3 && !chem;
    let q = 3 - (b.crushed ? 2 : 0) - (mixed ? 1 : 0) - (under ? 1 : 0);
    q = Math.max(0, q);
    this.stars += q;
    this.sent++;
    const tip = q * 0.7 * (0.5 + this.patience / 200);
    this.tips += tip;
    const pts = q * 50 + b.items.length * 12;
    this.score += pts;
    audio.rustle();
    if (q === 3) audio.bell();
    this.eng.floatAt(`${'★'.repeat(q)}${'☆'.repeat(3 - q)} +$${tip.toFixed(2)}`, new THREE.Vector3(this.bagX(i), TABLE_Y + 0.7, BAG_Z), q === 3 ? 'gold' : q ? 'good' : 'bad');
    if (q < 3 && !b.crushed) ui.toast(mixed ? 'Tip: keep cold items in their own bag' : 'Tip: fill bags a bit more', 'info');
    this.replace(i, false);
  }

  private replace(i: number, ripped: boolean) {
    const b = this.bags[i];
    const from = b.g.position.clone();
    const to = from.clone().add(ripped ? new THREE.Vector3(0, -1.2, 0.5) : new THREE.Vector3(2.2, 0.2, 0.7));
    b.g.scale.setScalar(1);
    this.eng.fly(b.g, from, () => to, ripped ? 0.4 : 0.55, ripped ? 0.1 : 0.35, () => b.mat.dispose());
    this.bags[i] = this.freshBag(i);
  }

  private end(all: boolean) {
    if (all) this.score += Math.ceil(this.time) * 4;
    const avg = this.sent ? this.stars / this.sent : 0;
    const s = this.score;
    const bad = this.violations + this.crushedN + this.ripped;
    const stars = all && s >= 4000 && bad <= 1 && avg >= 2.2 ? 3 : s >= 2400 && bad <= 4 ? 2 : s >= 900 ? 1 : 0;
    this.finish(stars === 3 ? 'Bagging champion!' : all ? 'Line cleared' : 'Shift bell', stars, [
      { label: 'Bags sent', value: String(this.sent), good: this.sent > 5 },
      { label: 'Average bag quality', value: `${avg.toFixed(1)} / 3`, good: avg >= 2.2 },
      { label: 'Cold Chain bonuses', value: String(this.coldChains), good: this.coldChains > 3 },
      { label: 'Crushed or ripped', value: String(this.crushedN + this.ripped), good: this.crushedN + this.ripped === 0 },
      { label: 'Safety violations', value: String(this.violations), good: this.violations === 0 },
    ]);
  }
  timeUp() {
    this.end(false);
  }

  common() {
    return { action: 'Next', target: '' };
  }
  hud(): Hud {
    const a = this.active();
    const tag = (p: Product) => [isHeavy(p) && 'Heavy', p.fragile && 'Fragile', p.cold && (p.cold === 'frozen' ? 'Frozen' : 'Cold'), p.chem && 'Chemical', p.dept === 'produce' && 'Produce'].filter((x): x is string => !!x);
    const row = (b: Bag): BagRow => ({
      weight: b.weight, cap: CAP, count: b.items.length, max: MAX_ITEMS, cold: b.items.filter((p) => p.cold).length,
      chem: b.items.some((p) => p.chem), fragile: b.items.some((p) => p.fragile), crushed: b.crushed,
      items: b.items.map((p) => ({ id: p.name, color: p.chem ? '#ffb000' : p.cold ? '#58b7ff' : p.fragile ? '#ff8fa5' : isHeavy(p) ? '#8a93a0' : '#7cc46a' })),
    });
    return {
      kind: 'bagging', bags: this.bags.map(row),
      item: a ? { name: a.p.name, tags: tag(a.p), weight: a.p.weight } : null,
      customer: Math.min(this.customer + 1, this.customers), customers: this.customers, patience: this.patience,
      toGo: this.queue.length + this.belt.length, tips: this.tips, face: CUSTOMERS[Math.min(this.customer, this.customers - 1)],
    };
  }
}
