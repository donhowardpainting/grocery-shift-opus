import * as THREE from 'three';
import { audio } from '../audio';
import type { Engine } from '../engine';
import { BAY } from '../lot';
import type { Rect } from '../market';
import { CART_LEN, makeCart, makeMule } from '../props';
import { bayTex } from '../textures';
import { ui, type Hud } from '../ui-store';
import { ModeBase } from './base';

interface Cart {
  g: THREE.Group;
  /** centre + heading; forward = (-sin h, -cos h) */
  x: number;
  z: number;
  h: number;
  vx: number;
  vz: number;
  w: number;
  /** rear axle of an attached cart */
  rx: number;
  rz: number;
  rvx: number;
  rvz: number;
  /** blend from loose pose to chained pose */
  join: number;
  jx: number;
  jz: number;
  jh: number;
  cool: number;
}

const MAX = 10;
const LINK = CART_LEN + 0.06;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const BOUNDS: Rect = { x0: -35.4, x1: 35.4, z0: 0.8, z1: 57.4 };

export class CartRoundup extends ModeBase {
  readonly id = 'carts' as const;
  timeMax = 150;
  protected comboWindow = 20;
  private mule = makeMule();
  private x = -12;
  private z = 9.4;
  private h = Math.PI;
  private v = 0;
  private yawRate = 0;
  private chain: Cart[] = [];
  private loose: Cart[] = [];
  private docked: THREE.Object3D[] = [];
  private banked = 0;
  private bestTrain = 0;
  private safety = 100;
  private hitCool = 0;
  private camH = Math.PI;
  private camPos = new THREE.Vector3();
  private shake = 0;
  private pos = new THREE.Vector3();
  private bay: THREE.Mesh;
  private walls: THREE.Mesh;
  private strap: THREE.Mesh;
  private link = 0;
  private inBay = false;

  constructor(eng: Engine) {
    super(eng);
    this.root.add(this.mule.root);
    const spots = [...eng.lot.spots].sort(() => Math.random() - 0.5);
    // always leave a couple of easy ones near the start
    this.addLoose(-10.4, 13.6, 0.7);
    this.addLoose(-8.8, 19, 2.2);
    for (const s of spots.slice(0, 24)) this.addLoose(s.x, s.y, Math.random() * 6.28);
    const w = BAY.x1 - BAY.x0;
    const d = BAY.z1 - BAY.z0;
    const cx = (BAY.x0 + BAY.x1) / 2;
    const cz = (BAY.z0 + BAY.z1) / 2;
    this.bay = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: this.own(bayTex('CART BAY', '#17c06b')), transparent: true, depthWrite: false, toneMapped: false }));
    this.bay.position.set(cx, 0.03, cz);
    this.bay.renderOrder = 2;
    const wall = new THREE.CylinderGeometry(1, 1, 1.5, 4, 1, true).rotateY(Math.PI / 4).scale(w * 0.707, 1, d * 0.707).translate(0, 0.75, 0);
    this.walls = new THREE.Mesh(wall, new THREE.MeshBasicMaterial({ color: '#2dff96', transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.walls.position.set(cx, 0, cz);
    this.walls.renderOrder = 4;
    this.strap = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 1), new THREE.MeshBasicMaterial({ color: '#1c1c1c' }));
    this.root.add(this.bay, this.walls, this.strap);
    this.camPos.set(this.x, 5, this.z - 7);
  }

  begin() {
    super.begin();
    ui.toast('Drive into stray carts to chain them', 'info');
  }

  private addLoose(x: number, z: number, h: number) {
    const g = makeCart();
    this.root.add(g);
    const c: Cart = { g, x, z, h, vx: 0, vz: 0, w: 0, rx: x, rz: z, rvx: 0, rvz: 0, join: 1, jx: x, jz: z, jh: h, cool: 0 };
    this.loose.push(c);
    this.pose(c, x, z, h);
  }
  private pose(c: Cart, x: number, z: number, h: number) {
    c.g.position.set(x, 0, z);
    c.g.rotation.y = h;
  }
  focus() {
    return this.pos;
  }
  private get mult() {
    return 1 + Math.max(0, this.chain.length - 1) * 0.25;
  }

  update(dt: number) {
    const steps = Math.max(1, Math.ceil(dt / (1 / 60)));
    for (let i = 0; i < steps; i++) this.step(dt / steps);
    this.pos.set(this.x, 0, this.z);

    const obstacles = [{ x: this.x, z: this.z, r: 0.9 }, ...this.chain.map((c) => ({ x: c.x, z: c.z, r: 0.5 })), ...this.loose.filter((c) => Math.hypot(c.vx, c.vz) < 0.3).map((c) => ({ x: c.x, z: c.z, r: 0.35 }))];
    for (const car of this.eng.lot.update(dt, obstacles)) {
      const d = Math.hypot(car.root.position.x - this.x, car.root.position.z - this.z);
      if (d < 11) {
        audio.horn();
        this.eng.floatAt('HONK!', car.root.position.clone().setY(1.8), 'bad');
      }
    }

    // visuals
    this.mule.root.position.copy(this.pos);
    this.mule.root.rotation.set(0, this.h, THREE.MathUtils.clamp(this.yawRate * this.v * 0.008, -0.06, 0.06));
    this.mule.beacon.emissiveIntensity = 1 + Math.max(0, Math.sin(this.eng.time * 9)) * 3;
    this.mule.rider.head.rotation.y = THREE.MathUtils.clamp(this.yawRate * 0.35, -0.6, 0.6);
    for (const c of this.chain) {
      c.join = Math.min(1, c.join + dt * 3.4);
      const e = c.join * c.join * (3 - 2 * c.join);
      this.pose(c, c.jx + (c.x - c.jx) * e, c.jz + (c.z - c.jz) * e, c.jh + wrap(c.h - c.jh) * e);
      c.g.position.y = Math.sin(Math.PI * e) * (c.join < 1 ? 0.18 : 0);
    }
    for (const c of this.loose) this.pose(c, c.x, c.z, c.h);
    const first = this.chain[0];
    this.strap.visible = !!first;
    if (first) {
      const ax = this.x + Math.sin(this.h) * 1.0;
      const az = this.z + Math.cos(this.h) * 1.0;
      const bx = first.x - Math.sin(first.h) * 0.42;
      const bz = first.z - Math.cos(first.h) * 0.42;
      this.strap.position.set((ax + bx) / 2, 0.3, (az + bz) / 2);
      this.strap.rotation.y = Math.atan2(bx - ax, bz - az);
      this.strap.scale.z = Math.max(0.05, Math.hypot(bx - ax, bz - az));
    }
    const pulse = 0.14 + Math.sin(this.eng.time * 4) * 0.06 + (this.chain.length ? 0.12 : 0);
    (this.walls.material as THREE.MeshBasicMaterial).opacity = pulse;
    audio.setRattle(Math.min(1, (Math.abs(this.v) / 7) * (0.35 + this.chain.length * 0.12)));

    this.inBay = this.x > BAY.x0 - 1.2 && this.x < BAY.x1 + 1.2 && this.z < BAY.z1 + 1.2;
    if (this.inBay && this.chain.length) this.dock();

    this.camera(dt);
    this.guideTo(dt);
  }

  private step(dt: number) {
    const { input, xr, inXr } = this.eng;
    input.takeLook();
    const n = this.chain.length;
    let throttle = input.forward + input.joyY;
    let steer = input.strafe + input.turn + input.joyX;
    if (inXr) {
      throttle -= xr.moveY;
      steer += xr.moveX + xr.turnX;
    }
    throttle = THREE.MathUtils.clamp(throttle, -1, 1);
    steer = THREE.MathUtils.clamp(steer, -1, 1);

    // heavier train: slower to launch, slower to stop, wider turns
    const mass = 1 + n * 0.16;
    const top = 7.6 - n * 0.16;
    const want = throttle * (throttle < 0 ? 3 : top);
    const braking = Math.sign(want - this.v) !== Math.sign(this.v) && Math.abs(this.v) > 0.1;
    const acc = (braking ? 10 : 6.5) / mass;
    this.v += THREE.MathUtils.clamp(want - this.v, -acc * dt, acc * dt);
    const grip = Math.min(1, Math.abs(this.v) / 1.8);
    const wantYaw = (-steer * 2.35 * grip * (this.v < -0.1 ? -1 : 1)) / (1 + n * 0.11);
    this.yawRate += (wantYaw - this.yawRate) * Math.min(1, (dt * 8) / mass);
    this.h += this.yawRate * dt;
    this.x -= Math.sin(this.h) * this.v * dt;
    this.z -= Math.cos(this.h) * this.v * dt;
    this.hitCool -= dt;
    this.shake = Math.max(0, this.shake - dt * 2.5);

    /* mule vs world */
    const lot = this.eng.lot;
    for (const r of lot.curbs) this.resolveMule(r, 0.68, 'Curb!');
    for (const r of lot.parked) this.resolveMule(r, 0.72, 'Parked car!');
    for (const p of lot.poles) {
      const dx = this.x - p.x;
      const dz = this.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d < p.r + 0.6 && d > 0) this.push(dx / d, dz / d, p.r + 0.6 - d, 'Pole!');
    }
    if (this.x < BOUNDS.x0) this.push(1, 0, BOUNDS.x0 - this.x, 'Curb!');
    if (this.x > BOUNDS.x1) this.push(-1, 0, this.x - BOUNDS.x1, 'Curb!');
    if (this.z < BOUNDS.z0) this.push(0, 1, BOUNDS.z0 - this.z, 'Storefront!');
    if (this.z > BOUNDS.z1) this.push(0, -1, this.z - BOUNDS.z1, 'Curb!');

    /* articulated chain: each front hitch follows the hitch ahead */
    let hx = this.x + Math.sin(this.h) * 1.02;
    let hz = this.z + Math.cos(this.h) * 1.02;
    let ph = this.h;
    for (const c of this.chain) {
      const ox = c.rx;
      const oz = c.rz;
      // tyres scrub sideways motion, the rest is swing carried over from the last step
      const fx = -Math.sin(c.h);
      const fz = -Math.cos(c.h);
      const along = c.rvx * fx + c.rvz * fz;
      const scrub = Math.exp(-dt * 7);
      c.rvx = fx * along + (c.rvx - fx * along) * scrub;
      c.rvz = fz * along + (c.rvz - fz * along) * scrub;
      c.rx += c.rvx * dt;
      c.rz += c.rvz * dt;
      let ang = Math.atan2(-(hx - c.rx), -(hz - c.rz));
      // hitch stop prevents jack-knifing
      ang = ph + THREE.MathUtils.clamp(wrap(ang - ph), -1.05, 1.05);
      c.rx = hx + Math.sin(ang) * LINK;
      c.rz = hz + Math.cos(ang) * LINK;
      for (const r of lot.parked) this.slide(c, r, 0.3);
      for (const r of lot.curbs) if (r.x1 - r.x0 > 3 && r.z1 - r.z0 > 1) this.slide(c, r, 0.2);
      c.rvx = THREE.MathUtils.clamp((c.rx - ox) / dt, -12, 12);
      c.rvz = THREE.MathUtils.clamp((c.rz - oz) / dt, -12, 12);
      c.h = Math.atan2(-(hx - c.rx), -(hz - c.rz));
      c.x = (hx + c.rx) / 2;
      c.z = (hz + c.rz) / 2;
      hx = c.rx;
      hz = c.rz;
      ph = c.h;
    }

    /* traffic */
    if (this.hitCool <= 0)
      for (const car of lot.cars) {
        const p = car.root.position;
        if (this.overCar(car.root, this.x, this.z, 0.6)) {
          const dx = this.x - p.x;
          const dz = this.z - p.z;
          const d = Math.hypot(dx, dz) || 1;
          // nudging a stopped car is just a bump
          if (Math.abs(this.v) + car.v < 2.4) {
            this.x += (dx / d) * 0.12;
            this.z += (dz / d) * 0.12;
            this.v *= 0.4;
            break;
          }
          this.crash(Math.max(0, this.chain.length - 3), 9, 'Car collision!');
          this.v = -this.v * 0.35;
          this.x += (dx / d) * 0.4;
          this.z += (dz / d) * 0.4;
          break;
        }
        const k = this.chain.findIndex((c) => c.join >= 1 && this.overCar(car.root, c.x, c.z, 0.32));
        if (k >= 0) {
          this.crash(k, 7, 'Train clipped!');
          break;
        }
      }

    /* loose carts roll, collide and latch */
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const c = this.loose[i];
      c.cool -= dt;
      const sp = Math.hypot(c.vx, c.vz);
      if (sp > 0.02) {
        c.x += c.vx * dt;
        c.z += c.vz * dt;
        c.h += c.w * dt;
        const f = Math.exp(-dt * 1.5);
        c.vx *= f;
        c.vz *= f;
        c.w *= Math.exp(-dt * 2);
        c.x = THREE.MathUtils.clamp(c.x, BOUNDS.x0, BOUNDS.x1);
        c.z = THREE.MathUtils.clamp(c.z, BOUNDS.z0 + 0.4, BOUNDS.z1);
        for (const r of [...lot.parked, ...lot.curbs]) this.bounce(c, r);
      }
      for (const car of lot.cars)
        if (this.overCar(car.root, c.x, c.z, 0.35)) {
          const p = car.root.position;
          const d = Math.hypot(c.x - p.x, c.z - p.z) || 1;
          c.vx += ((c.x - p.x) / d) * 1.2;
          c.vz += ((c.z - p.z) / d) * 1.2;
          c.w += 1;
        }
      const dx = c.x - this.x;
      const dz = c.z - this.z;
      const d = Math.hypot(dx, dz);
      const tail = this.chain[this.chain.length - 1];
      const dt2 = tail ? Math.hypot(c.x - tail.x, c.z - tail.z) : 99;
      if (c.cool <= 0 && (d < 1.55 || dt2 < 1.05)) {
        if (this.chain.length < MAX) this.attach(i);
        else if (d < 1.3) {
          c.vx = (dx / d) * (Math.abs(this.v) + 1.5);
          c.vz = (dz / d) * (Math.abs(this.v) + 1.5);
          c.w = 2;
          c.cool = 0.6;
          ui.toast('Train is full (10). Dock it!', 'info');
        }
      }
    }
  }

  private slide(c: Cart, r: Rect, pad: number) {
    if (c.rx < r.x0 - pad || c.rx > r.x1 + pad || c.rz < r.z0 - pad || c.rz > r.z1 + pad) return;
    const d = [c.rx - r.x0 + pad, r.x1 + pad - c.rx, c.rz - r.z0 + pad, r.z1 + pad - c.rz];
    const m = Math.min(...d);
    if (m === d[0]) c.rx = r.x0 - pad;
    else if (m === d[1]) c.rx = r.x1 + pad;
    else if (m === d[2]) c.rz = r.z0 - pad;
    else c.rz = r.z1 + pad;
  }
  private bounce(c: Cart, r: Rect) {
    const p = 0.35;
    if (c.x < r.x0 - p || c.x > r.x1 + p || c.z < r.z0 - p || c.z > r.z1 + p) return;
    const d = [c.x - r.x0 + p, r.x1 + p - c.x, c.z - r.z0 + p, r.z1 + p - c.z];
    const m = Math.min(...d);
    if (m === d[0] || m === d[1]) {
      c.x = m === d[0] ? r.x0 - p : r.x1 + p;
      c.vx *= -0.5;
    } else {
      c.z = m === d[2] ? r.z0 - p : r.z1 + p;
      c.vz *= -0.5;
    }
  }
  private overCar(o: THREE.Object3D, x: number, z: number, pad: number) {
    const dx = x - o.position.x;
    const dz = z - o.position.z;
    const s = Math.sin(o.rotation.y);
    const c = Math.cos(o.rotation.y);
    return Math.abs(dx * c - dz * s) < 0.92 + pad && Math.abs(dx * s + dz * c) < 2.2 + pad;
  }
  private resolveMule(r: Rect, rad: number, why: string) {
    const cx = THREE.MathUtils.clamp(this.x, r.x0, r.x1);
    const cz = THREE.MathUtils.clamp(this.z, r.z0, r.z1);
    const dx = this.x - cx;
    const dz = this.z - cz;
    const d = Math.hypot(dx, dz);
    if (d >= rad) return;
    if (d > 1e-4) return this.push(dx / d, dz / d, rad - d, why);
    const e = [this.x - r.x0, r.x1 - this.x, this.z - r.z0, r.z1 - this.z];
    const m = e.indexOf(Math.min(...e));
    this.push([-1, 1, 0, 0][m], [0, 0, -1, 1][m], e[m] + rad, why);
  }
  /** Separate along a normal; a fast head-on impact is a crash. */
  private push(nx: number, nz: number, depth: number, why: string) {
    this.x += nx * depth;
    this.z += nz * depth;
    const vn = -(-Math.sin(this.h) * nx - Math.cos(this.h) * nz) * this.v;
    if (vn <= 0) return;
    const impact = vn;
    if (impact > 4.2 && this.hitCool <= 0) {
      this.crash(Math.max(0, this.chain.length - 2), 4, why);
      this.v *= -0.3;
    } else this.v *= 1 - Math.min(0.9, (impact / (Math.abs(this.v) + 0.01)) * 0.3);
  }

  private crash(from: number, safety: number, why: string) {
    this.hitCool = 1.6;
    this.shake = 1;
    this.safety = Math.max(0, this.safety - safety);
    audio.crash();
    const lost = this.chain.splice(from);
    lost.forEach((c, i) => {
      c.vx = c.rvx * 0.5 + (Math.random() - 0.5) * 5;
      c.vz = c.rvz * 0.5 + (Math.random() - 0.5) * 5;
      c.w = (Math.random() - 0.5) * 9;
      c.cool = 1.3 + i * 0.05;
      c.join = 1;
      c.g.position.y = 0;
      this.loose.push(c);
    });
    this.miss(50, this.pos.clone().setY(1.6), why);
    if (lost.length) ui.toast(`${lost.length} cart${lost.length > 1 ? 's' : ''} knocked loose! Safety −${safety}`, 'bad');
  }

  private attach(i: number) {
    const [c] = this.loose.splice(i, 1);
    const prev = this.chain[this.chain.length - 1];
    const ph = prev ? prev.h : this.h;
    const hx = prev ? prev.rx : this.x + Math.sin(this.h) * 1.02;
    const hz = prev ? prev.rz : this.z + Math.cos(this.h) * 1.02;
    Object.assign(c, { jx: c.x, jz: c.z, jh: c.h, join: 0, rx: hx + Math.sin(ph) * LINK, rz: hz + Math.cos(ph) * LINK, rvx: 0, rvz: 0, h: ph });
    c.x = (hx + c.rx) / 2;
    c.z = (hz + c.rz) / 2;
    this.chain.push(c);
    this.bestTrain = Math.max(this.bestTrain, this.chain.length);
    audio.latch();
    this.link++;
    this.score += 10;
    audio.chime(this.chain.length - 1);
    this.eng.floatAt(`${this.chain.length} cart${this.chain.length > 1 ? 's' : ''} ×${this.mult.toFixed(2)}`, this.pos.clone().setY(1.9), this.chain.length > 4 ? 'gold' : 'good');
    this.v *= 0.93;
  }

  private dock() {
    const n = this.chain.length;
    const pts = Math.round(100 * n * this.mult);
    this.score += pts;
    this.combo++;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.comboT = this.comboWindow;
    this.banked += n;
    this.tips += n * 0.6 * this.mult;
    audio.bell();
    audio.chime(Math.min(10, n));
    this.eng.floatAt(`Banked ${n} carts +${pts}`, this.pos.clone().setY(2), 'gold');
    ui.toast(n >= 5 ? `Monster train! ${n} carts at ×${this.mult.toFixed(2)}` : `${n} cart${n > 1 ? 's' : ''} docked`, 'good');
    this.chain.forEach((c, i) => {
      const k = this.docked.length;
      const row = Math.floor(k / 12) % 2;
      const to = new THREE.Vector3(BAY.x1 + 0.4 - (k % 12) * 0.3, 0, 0.95 + row * 0.75);
      c.g.rotation.y = Math.PI / 2;
      const real = c.g;
      this.docked.push(real);
      this.eng.fly(real, real.position.clone(), () => to, 0.4 + i * 0.07, 0.3, () => {
        real.position.copy(to);
        real.rotation.set(0, -Math.PI / 2, 0);
        this.root.add(real);
        audio.latch();
      });
      // customers leave another one somewhere else
      const s = this.eng.lot.spots[Math.floor(Math.random() * this.eng.lot.spots.length)];
      if (Math.hypot(s.x - this.x, s.y - this.z) > 9 && this.loose.length < 24) this.addLoose(s.x, s.y, Math.random() * 6);
    });
    this.chain = [];
    if (this.docked.length > 24) for (const o of this.docked.splice(0, this.docked.length - 24)) o.removeFromParent();
  }

  private camera(dt: number) {
    const e = this.eng;
    this.mule.rider.root.visible = !e.inXr;
    if (e.inXr) {
      e.rig.position.set(this.x + Math.sin(this.h) * 0.25, 0.42, this.z + Math.cos(this.h) * 0.25);
      e.rig.rotation.set(0, this.h, 0);
      return;
    }
    e.setFov(58, 74);
    const n = this.chain.length;
    this.camH += wrap(this.h - this.camH) * Math.min(1, dt * 2.6);
    const back = 6 + n * 0.38;
    const want = new THREE.Vector3(this.x + Math.sin(this.camH) * back, 3.6 + n * 0.22, this.z + Math.cos(this.camH) * back);
    // never dip inside the store
    if (want.z < 2.6) {
      want.y += (2.6 - want.z) * 0.55;
      want.z = 2.6;
    }
    this.camPos.lerp(want, Math.min(1, dt * 5));
    const p = this.camPos.clone();
    p.x += (Math.random() - 0.5) * this.shake * 0.25;
    p.y += (Math.random() - 0.5) * this.shake * 0.25;
    e.setCamera(p, new THREE.Vector3(this.x - Math.sin(this.h) * 2.6, 0.9, this.z - Math.cos(this.h) * 2.6));
  }

  private nearestLoose(): Cart | null {
    let best: Cart | null = null;
    let bd = 1e9;
    for (const c of this.loose) {
      const d = Math.hypot(c.x - this.x, c.z - this.z);
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    return best;
  }
  private aim = new THREE.Vector3();
  private toBay = false;
  private guideTo(dt: number) {
    const g = this.eng.guide;
    this.toBay = this.chain.length >= 6 || (this.chain.length > 0 && this.time < 28);
    if (this.toBay) this.aim.set((BAY.x0 + BAY.x1) / 2, 0, BAY.z1);
    else {
      const c = this.nearestLoose();
      if (!c) return g.clear();
      this.aim.set(c.x, 0, c.z);
    }
    g.aim(this.aim.clone());
    g.update(dt, this.eng.time, this.pos, this.eng.lotNav);
  }

  action() {
    if (this.inBay && this.chain.length) return this.dock();
    const c = this.nearestLoose();
    if (c && Math.hypot(c.x - this.x, c.z - this.z) < 3.2 && this.chain.length < MAX) return this.attach(this.loose.indexOf(c));
    audio.horn();
  }

  timeUp() {
    if (this.banked) this.score += this.safety * 3;
    const s = this.score;
    const stars = !this.banked ? 0 : s >= 4200 && this.safety >= 60 ? 3 : s >= 2200 ? 2 : s >= 800 ? 1 : 0;
    this.finish(stars === 3 ? 'Lot wrangler!' : this.banked ? 'Carts are home' : 'No carts banked', stars, [
      { label: 'Carts banked', value: String(this.banked), good: this.banked >= 12 },
      { label: 'Longest train', value: `${this.bestTrain} carts`, good: this.bestTrain >= 6 },
      { label: 'Safety rating', value: `${this.safety}%`, good: this.safety >= 80 },
      { label: 'Carts hitched', value: String(this.link), good: this.link >= 12 },
    ]);
  }
  common() {
    const g = this.eng.guide;
    const to = Math.atan2(-(g.next.x - this.x), -(g.next.y - this.z));
    const c = this.nearestLoose();
    const near = c && Math.hypot(c.x - this.x, c.z - this.z) < 3.2;
    return {
      prompt: near && this.chain.length < MAX ? 'Hitch this cart' : null,
      action: this.inBay && this.chain.length ? 'Dock' : near ? 'Hitch' : 'Honk',
      bearing: (this.eng.inXr ? this.h : this.camH) - to,
      dist: g.distance,
      target: this.toBay ? 'Entrance Cart Bay' : 'Nearest stray cart',
    };
  }
  hud(): Hud {
    return {
      kind: 'carts', chain: this.chain.length, max: MAX, mult: this.mult, banked: this.banked, safety: this.safety,
      speed: Math.abs(this.v), loose: this.loose.length, inBay: this.inBay,
    };
  }
}
