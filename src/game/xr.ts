import * as THREE from 'three';
import { audio } from './audio';
import type { Engine } from './engine';
import { Shopper } from './modes/shopper';
import { DISPLAY, fit, rr } from './textures';
import { ui, type ModeId } from './ui-store';

interface Btn {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  color: string;
  run: () => void;
}
const W = 1024;
const H = 768;
const MODES: [ModeId, string, string][] = [
  ['shopper', 'In-Store Shopper Rush', '#1f8a4c'],
  ['carts', 'Parking Lot Cart Roundup', '#d98a10'],
  ['gobacks', 'Go-Backs Dash', '#2a6fd0'],
  ['bagging', 'Speed Bagging', '#c23b2a'],
];

/** Controllers, rays, thumbsticks and a canvas panel that mirrors the DOM UI in VR. */
export class XrRig {
  moveX = 0;
  moveY = 0;
  turnX = 0;
  private hands: THREE.XRTargetRaySpace[] = [];
  private rays: THREE.Line[] = [];
  private dot: THREE.Mesh;
  private panel: THREE.Mesh;
  private cv = document.createElement('canvas');
  private tex: THREE.CanvasTexture;
  private btns: Btn[] = [];
  private sig = '';
  private refresh = 0;
  private rc = new THREE.Raycaster();
  private m = new THREE.Matrix4();
  private session: XRSession | null = null;

  constructor(private eng: Engine) {
    this.cv.width = W;
    this.cv.height = H;
    this.tex = new THREE.CanvasTexture(this.cv);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.panel = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.9), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, toneMapped: false, depthTest: false }));
    this.panel.renderOrder = 20;
    this.panel.visible = false;
    eng.rig.add(this.panel);
    this.dot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffe14d', depthTest: false }));
    this.dot.renderOrder = 21;
    this.dot.visible = false;
    eng.scene.add(this.dot);

    for (const i of [0, 1]) {
      const c = eng.renderer.xr.getController(i);
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -5)]),
        new THREE.LineBasicMaterial({ color: '#9dffcf', transparent: true, opacity: 0.7 }),
      );
      const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.09, 3, 8).rotateX(Math.PI / 2 - 0.4).translate(0, -0.02, 0.05), new THREE.MeshBasicMaterial({ color: '#2b3034' }));
      c.add(line, grip);
      c.visible = false;
      c.addEventListener('connected', () => (c.visible = true));
      c.addEventListener('disconnected', () => (c.visible = false));
      c.addEventListener('selectstart', () => this.select(i));
      c.addEventListener('squeezestart', () => this.squeeze(i));
      eng.rig.add(c);
      this.hands.push(c);
      this.rays.push(line);
    }
    eng.renderer.xr.addEventListener('sessionstart', () => this.begin());
    eng.renderer.xr.addEventListener('sessionend', () => this.end());
  }

  hand(i: number) {
    return this.hands[i];
  }

  async detect() {
    let ok = false;
    try {
      ok = (await navigator.xr?.isSessionSupported('immersive-vr')) ?? false;
    } catch {
      ok = false;
    }
    ui.set({ xr: ok ? 'supported' : 'unsupported' });
  }

  async toggle() {
    if (this.session) {
      await this.session.end().catch(() => undefined);
      return;
    }
    if (ui.state.xr !== 'supported' || !navigator.xr) return;
    audio.unlock();
    try {
      const s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
      this.session = s;
      await this.eng.renderer.xr.setSession(s);
    } catch {
      this.session = null;
      ui.toast('The headset did not start a VR session.', 'bad');
    }
  }

  private begin() {
    ui.set({ xr: 'presenting' });
    const mode = ui.state.mode;
    if (mode) {
      // restart so the mode mounts its props on the controllers
      this.eng.quit();
      this.eng.start(mode);
    } else this.placeHub();
    this.panel.visible = true;
    this.sig = '';
  }
  private end() {
    this.session = null;
    this.panel.visible = this.dot.visible = false;
    this.moveX = this.moveY = this.turnX = 0;
    ui.set({ xr: 'supported' });
    this.eng.camera.position.set(0, 1.66, 0);
    const mode = ui.state.mode;
    if (mode) this.eng.quit();
    this.eng.resize();
  }
  placeHub() {
    if (!this.eng.inXr) return;
    this.eng.rig.position.set(-9.6, 0, -8.6);
    this.eng.rig.rotation.set(0, -0.5, 0);
  }

  private ray(i: number): THREE.Ray {
    this.m.identity().extractRotation(this.hands[i].matrixWorld);
    this.rc.ray.origin.setFromMatrixPosition(this.hands[i].matrixWorld);
    this.rc.ray.direction.set(0, 0, -1).applyMatrix4(this.m);
    return this.rc.ray;
  }
  private panelHit(i: number): { b: Btn | null; p: THREE.Vector3 } | null {
    if (!this.panel.visible) return null;
    this.ray(i);
    const h = this.rc.intersectObject(this.panel, false)[0];
    if (!h?.uv) return null;
    const x = h.uv.x * W;
    const y = (1 - h.uv.y) * H;
    return { p: h.point, b: this.btns.find((b) => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) ?? null };
  }
  private select(i: number) {
    const h = this.panelHit(i);
    if (h?.b) {
      audio.tick();
      this.pulse(i);
      h.b.run();
      return;
    }
    if (this.eng.playing) {
      this.pulse(i);
      this.eng.mode?.select(this.ray(i));
    }
  }
  private squeeze(i: number) {
    if (this.eng.playing) this.eng.mode?.squeeze(this.ray(i));
  }
  private pulse(i: number) {
    const src = this.session?.inputSources[i];
    const act = src?.gamepad?.hapticActuators?.[0];
    void act?.pulse?.(0.5, 40)?.catch(() => undefined);
  }

  update(dt: number) {
    if (!this.eng.inXr) return;
    this.moveX = this.moveY = this.turnX = 0;
    const dz = (v: number | undefined) => (v && Math.abs(v) > 0.18 ? v : 0);
    for (const s of this.session?.inputSources ?? []) {
      const a = s.gamepad?.axes;
      if (!a) continue;
      const x = dz(a[2] ?? a[0]);
      const y = dz(a[3] ?? a[1]);
      if (s.handedness === 'right') this.turnX = x;
      else {
        this.moveX = x;
        this.moveY = y;
      }
    }
    const inGame = ui.state.screen === 'playing' && !ui.state.sub && !ui.state.paused;
    const pos = inGame ? new THREE.Vector3(-0.8, ui.state.mode === 'bagging' ? 1.72 : 1.34, -1.05) : new THREE.Vector3(0, 1.45, -1.35);
    const k = Math.min(1, dt * 8);
    this.panel.position.lerp(pos, k);
    this.panel.rotation.y += ((inGame ? 0.55 : 0) - this.panel.rotation.y) * k;
    const s = inGame ? 0.6 : 1;
    this.panel.scale.setScalar(this.panel.scale.x + (s - this.panel.scale.x) * k);

    this.dot.visible = false;
    for (const i of [0, 1]) {
      const h = this.hands[i].visible ? this.panelHit(i) : null;
      if (h) {
        this.dot.visible = true;
        this.dot.position.copy(h.p);
      }
    }
    this.refresh -= dt;
    if (this.refresh <= 0) {
      this.refresh = 0.2;
      this.draw();
    }
  }

  private draw() {
    const st = ui.state;
    const lines: string[] = [];
    let title = 'Grocery Shift 3D';
    const b: Btn[] = [];
    const wide = (i: number, label: string, color: string, run: () => void, h = 104, top = 190) =>
      b.push({ x: 60, y: top + i * (h + 16), w: W - 120, h, label, color, run });
    if (st.sub) {
      title = `${st.sub.item} is out of stock`;
      lines.push(`${st.sub.customer}: “${st.sub.ask}”`);
      st.sub.options.forEach((o, i) => wide(i, `${o.note}`, ['#1f8a4c', '#2a6fd0', '#c27a12'][i], () => this.eng.mode instanceof Shopper && this.eng.mode.chooseSub(i), 120, 270));
    } else if (st.screen === 'hub') {
      lines.push(`Lifetime earnings $${st.save.earnings.toFixed(2)}`);
      MODES.forEach(([id, n, c], i) => wide(i, `${n}   ${'★'.repeat(st.save.stars[id])}${'☆'.repeat(3 - st.save.stars[id])}`, c, () => this.eng.start(id)));
    } else if (st.screen === 'results' && st.result) {
      title = st.result.title;
      lines.push(`${'★'.repeat(st.result.stars)}${'☆'.repeat(3 - st.result.stars)}   ${st.result.score} pts   $${st.result.tips.toFixed(2)}`);
      for (const r of st.result.rows.slice(0, 4)) lines.push(`${r.label}: ${r.value}`);
      const id = st.result.mode;
      b.push({ x: 60, y: 600, w: 440, h: 120, label: 'Play again', color: '#1f8a4c', run: () => this.eng.start(id) });
      b.push({ x: 524, y: 600, w: 440, h: 120, label: 'Shift Hub', color: '#454c55', run: () => this.eng.quit() });
    } else if (st.common && st.hud) {
      const c = st.common;
      const m = Math.floor(c.time / 60);
      title = `${m}:${String(Math.floor(c.time % 60)).padStart(2, '0')}   ${c.score} pts`;
      if (c.target) lines.push(`→ ${c.target}  ${Math.round(c.dist)} m`);
      const h = st.hud;
      if (h.kind === 'shopper') for (const r of h.rows) lines.push(`${r.got >= r.qty ? '✓' : '·'} A${r.aisle}  ${r.name}  ${r.got}/${r.qty}`);
      if (h.kind === 'gobacks') {
        lines.push(`In bin: ${h.left}`);
        h.held.forEach((r, i) => lines.push(`${i === h.sel ? '▶' : ' '} A${r.aisle} ${r.name}${r.melt !== null ? `  ${Math.round(r.melt * 100)}% cold` : ''}`));
      }
      if (h.kind === 'carts') lines.push(`Train: ${h.chain}/${h.max}   ×${h.mult.toFixed(2)}`, `Banked: ${h.banked}   Safety: ${h.safety}%`, 'Trigger: hitch or dock');
      if (h.kind === 'bagging') {
        lines.push(h.item ? `${h.item.name} (${h.item.tags.join(', ') || 'Pantry'})` : 'Belt clear');
        h.bags.forEach((q, i) => lines.push(`Bag ${i + 1}: ${q.count}/${q.max}  ${q.weight}/${q.cap} lb${q.cold ? ' cold' : ''}${q.chem ? ' CHEM' : ''}`));
        lines.push('Trigger: place · Grip: send bag');
      }
      b.push({ x: 724, y: 652, w: 240, h: 84, label: 'Quit', color: '#454c55', run: () => this.eng.quit() });
    }
    const sig = title + lines.join('|') + b.map((x) => x.label).join('|') + st.screen;
    this.btns = b;
    if (sig === this.sig) return;
    this.sig = sig;
    const c = this.cv.getContext('2d')!;
    c.clearRect(0, 0, W, H);
    c.fillStyle = 'rgba(16,40,31,.93)';
    rr(c, 0, 0, W, H, 48);
    c.fill();
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    c.fillStyle = '#ffd23f';
    fit(c, title, W - 120, 72);
    c.fillText(title, 60, 78);
    c.fillStyle = '#f6f1e2';
    lines.forEach((l, i) => {
      fit(c, l, W - 120, 40, 600);
      c.fillText(l, 60, 150 + i * 54);
    });
    for (const q of b) {
      c.fillStyle = q.color;
      rr(c, q.x, q.y, q.w, q.h, 26);
      c.fill();
      c.fillStyle = '#fff';
      c.textAlign = 'center';
      fit(c, q.label, q.w - 40, 46, 700, DISPLAY);
      c.fillText(q.label, q.x + q.w / 2, q.y + q.h / 2);
    }
    this.tex.needsUpdate = true;
  }
}
