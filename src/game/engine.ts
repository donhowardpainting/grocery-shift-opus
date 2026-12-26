import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { audio } from './audio';
import { Guide } from './guide';
import { Input, type PointerEvt } from './input';
import { Lot } from './lot';
import { Market } from './market';
import { Bagging } from './modes/bagging';
import type { ModeBase } from './modes/base';
import { CartRoundup } from './modes/carts';
import { GoBacks } from './modes/gobacks';
import { Shopper } from './modes/shopper';
import { Nav } from './nav';
import { detectQuality, quality } from './quality';
import { skyTex } from './textures';
import { ui, type ModeId, type Result } from './ui-store';
import { XrRig } from './xr';

interface Flyer {
  o: THREE.Object3D;
  from: THREE.Vector3;
  to: () => THREE.Vector3;
  t: number;
  dur: number;
  arc: number;
  done?: () => void;
}

export class Engine {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(68, 1, 0.08, 260);
  /** carries the camera and XR controllers */
  rig = new THREE.Group();
  market!: Market;
  lot!: Lot;
  guide!: Guide;
  nav!: Nav;
  lotNav!: Nav;
  input: Input;
  mode: ModeBase | null = null;
  xr: XrRig;
  time = 0;
  private sun = new THREE.DirectionalLight('#fff', 1);
  private hemi = new THREE.HemisphereLight('#fff', '#ccc', 1);
  private sky!: THREE.Mesh;
  private flyers: Flyer[] = [];
  private last = 0;
  private hudT = 0;
  private dpr = 1;
  private frameMs = 16;
  private frames = 0;
  private ray = new THREE.Raycaster();
  private shadowClock = 0;
  private indoor = true;
  private lost = false;
  private ro: ResizeObserver;

  constructor(private host: HTMLElement) {
    this.renderer = Engine.makeRenderer();
    detectQuality(this.renderer.getContext());
    const r = this.renderer;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = quality.shadow > 0;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    r.xr.enabled = true;
    this.dpr = Math.min(devicePixelRatio || 1, quality.maxDpr);
    r.setPixelRatio(this.dpr);
    r.domElement.className = 'gs-canvas';
    r.domElement.setAttribute('aria-label', '3D supermarket view');
    host.appendChild(r.domElement);
    r.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
    });
    r.domElement.addEventListener('webglcontextrestored', () => (this.lost = false));

    this.rig.add(this.camera);
    this.scene.add(this.rig);
    this.input = new Input(r.domElement);
    this.input.onGesture = () => audio.unlock();
    this.input.onAction = () => this.playing && this.mode?.action();
    this.input.onDigit = (n) => this.playing && this.mode?.digit(n);
    this.input.onEscape = () => {
      if (ui.state.screen === 'playing' && !ui.state.sub) this.setPaused(!ui.state.paused);
    };
    this.input.onPointer = (e) => this.pointer(e);
    this.xr = new XrRig(this);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
  }

  private static makeRenderer() {
    const base = { powerPreference: 'high-performance', alpha: false, stencil: false } as const;
    // Probe first so that an unsupported browser gets a friendly card, not console errors.
    const probe = document.createElement('canvas').getContext('webgl2');
    if (!probe) throw new Error('WebGL 2 is not available in this browser.');
    probe.getExtension('WEBGL_lose_context')?.loseContext();
    try {
      return new THREE.WebGLRenderer({ ...base, antialias: true });
    } catch {
      return new THREE.WebGLRenderer({ ...base, antialias: false });
    }
  }

  async load() {
    // canvas textures need the bundled fonts
    await Promise.race([
      Promise.all(['800 40px "Bricolage Grotesque Variable"', '700 20px "IBM Plex Mono"'].map((f) => document.fonts.load(f))).catch(() => undefined),
      new Promise((r) => setTimeout(r, 2500)),
    ]);
    if (quality.pbr) {
      const pm = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
      pm.dispose();
    }
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 20), new THREE.MeshBasicMaterial({ map: skyTex(), side: THREE.BackSide, fog: false, toneMapped: false }));
    this.sky.position.y = -2;
    this.scene.add(this.sky);
    this.scene.fog = new THREE.Fog('#d8e8ee', 90, 230);

    this.market = new Market();
    this.lot = new Lot();
    this.guide = new Guide();
    this.nav = new Nav({ x0: -24, x1: 24, z0: -34, z1: 0 }, this.market.colliders, 0.42);
    const poles = this.lot.poles.map((p) => ({ x0: p.x - p.r, x1: p.x + p.r, z0: p.z - p.r, z1: p.z + p.r }));
    this.lotNav = new Nav({ x0: -36, x1: 36, z0: 0.5, z1: 58 }, [...this.lot.curbs, ...this.lot.parked, ...poles], 0.8);
    this.scene.add(this.market.root, this.lot.root, this.guide.root);

    const s = this.sun;
    s.castShadow = quality.shadow > 0;
    s.shadow.mapSize.setScalar(quality.shadow || 512);
    s.shadow.bias = -0.0006;
    s.shadow.normalBias = 0.03;
    this.scene.add(s, s.target, this.hemi);
    this.light(true);
    this.resize();
    this.hubCamera(0);
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.setAnimationLoop((now) => this.frame(now));
    void this.xr.detect();
    ui.set({ ready: true });
  }

  get playing() {
    return ui.state.screen === 'playing' && !ui.state.paused && !ui.state.sub;
  }
  get inXr() {
    return this.renderer.xr.isPresenting;
  }

  /** Two lighting rigs: soft overhead store light, or hard afternoon sun. */
  light(indoor: boolean) {
    this.indoor = indoor;
    const p = quality.pbr;
    this.sun.color.set(indoor ? '#fff4e2' : '#fff0d2');
    this.sun.intensity = indoor ? (p ? 1.6 : 1.9) : p ? 3.1 : 3.0;
    this.hemi.color.set(indoor ? '#fffaf0' : '#cfe6ff');
    this.hemi.groundColor.set(indoor ? '#d9cbb4' : '#8b8a78');
    this.hemi.intensity = indoor ? (p ? 1.05 : 2.7) : p ? 0.75 : 1.7;
    this.scene.environmentIntensity = indoor ? 0.42 : 0.45;
    const c = this.sun.shadow.camera;
    const R = indoor ? 17 : 24;
    c.left = c.bottom = -R;
    c.right = c.top = R;
    c.near = 1;
    c.far = 80;
    c.updateProjectionMatrix();
  }
  private aimSun(at: THREE.Vector3) {
    // snap to texels to avoid shimmer
    const g = 1.5;
    const x = Math.round(at.x / g) * g;
    const z = Math.round(at.z / g) * g;
    this.sun.target.position.set(x, 0, z);
    // indoor light sits below the ceiling plane so the roof never shadows the store
    if (this.indoor) this.sun.position.set(x + 2.2, 22, z + 3.2);
    else this.sun.position.set(x + 15, 26, z + 13);
  }

  /* ---------- flow ---------- */
  start(id: ModeId) {
    audio.unlock();
    this.endMode();
    this.input.reset();
    this.input.enabled = true;
    this.light(id !== 'carts');
    this.mode = id === 'shopper' ? new Shopper(this) : id === 'carts' ? new CartRoundup(this) : id === 'gobacks' ? new GoBacks(this) : new Bagging(this);
    ui.set({ screen: 'playing', mode: id, paused: false, result: null, sub: null, floats: [], toast: null });
    this.mode.begin();
    this.pushHud();
    audio.bell();
  }

  private endMode() {
    this.mode?.dispose();
    this.mode = null;
    for (const f of this.flyers) f.o.removeFromParent();
    this.flyers = [];
    this.guide.clear();
    this.market.restock();
    audio.setRattle(0);
    audio.setHum(0);
  }

  quit() {
    this.endMode();
    this.input.enabled = false;
    this.input.reset();
    this.light(true);
    this.camera.fov = 68;
    this.resize();
    ui.set({ screen: 'hub', mode: null, hud: null, common: null, result: null, paused: false, sub: null, floats: [], toast: null });
    this.xr.placeHub();
  }

  setPaused(p: boolean) {
    if (ui.state.screen !== 'playing') return;
    this.input.reset();
    if (p) {
      audio.setRattle(0);
      audio.setHum(0);
    }
    ui.set({ paused: p });
  }

  finish(res: Omit<Result, 'best'>) {
    const s = ui.state.save;
    const best = res.score > s.best[res.mode];
    ui.persist({
      ...s,
      plays: s.plays + 1,
      earnings: Math.round((s.earnings + res.tips) * 100) / 100,
      stars: { ...s.stars, [res.mode]: Math.max(s.stars[res.mode], res.stars) },
      best: { ...s.best, [res.mode]: Math.max(s.best[res.mode], res.score) },
    });
    this.input.enabled = false;
    this.input.reset();
    audio.setRattle(0);
    audio.setHum(0);
    audio.fanfare();
    ui.set({ screen: 'results', result: { ...res, best }, sub: null });
  }

  toggleMute() {
    const muted = !ui.state.save.muted;
    audio.setMuted(muted);
    ui.persist({ ...ui.state.save, muted });
  }

  /* ---------- helpers for modes ---------- */
  fly(o: THREE.Object3D, from: THREE.Vector3, to: () => THREE.Vector3, dur = 0.42, arc = 0.45, done?: () => void) {
    o.position.copy(from);
    this.scene.add(o);
    this.flyers.push({ o, from: from.clone(), to, t: 0, dur, arc, done });
  }
  floatAt(text: string, p: THREE.Vector3, tone: 'good' | 'bad' | 'gold' | 'cold') {
    const v = p.clone().project(this.camera);
    const ok = v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1;
    const x = ok ? (v.x * 0.5 + 0.5) * 100 : 50;
    const y = ok ? (-v.y * 0.5 + 0.5) * 100 : 42;
    ui.float(text, THREE.MathUtils.clamp(x, this.camera.aspect < 0.8 ? 34 : 14, this.camera.aspect < 0.8 ? 66 : 86), THREE.MathUtils.clamp(y, 24, 66), tone);
  }
  /** Free camera in world space; the rig is parked at the origin. */
  setCamera(pos: THREE.Vector3, look: THREE.Vector3) {
    if (this.inXr) return;
    this.rig.position.set(0, 0, 0);
    this.rig.rotation.set(0, 0, 0);
    this.rig.updateMatrixWorld();
    this.camera.position.copy(pos);
    this.camera.lookAt(look);
  }
  setFov(landscape: number, portrait: number) {
    const f = this.camera.aspect < 0.8 ? portrait : landscape;
    if (Math.abs(this.camera.fov - f) > 0.01) {
      this.camera.fov = f;
      this.camera.updateProjectionMatrix();
    }
  }
  rayFrom(x: number, y: number) {
    this.camera.updateMatrixWorld();
    this.ray.setFromCamera(new THREE.Vector2(x, y), this.camera);
    return this.ray.ray;
  }

  private pointer(e: PointerEvt) {
    if (this.playing && this.mode) this.mode.pointer(e, this.rayFrom(e.x, e.y));
  }

  resize() {
    if (this.inXr) return;
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private hubCamera(t: number) {
    if (this.inXr) return;
    this.setFov(60, 74);
    const a = t * 0.05 + 0.75;
    const tall = this.camera.aspect < 0.8;
    const pos = new THREE.Vector3(2.5 + Math.sin(a) * 13.8, 2.85 + Math.sin(t * 0.13) * 0.12, -19.2 + Math.cos(a) * 6.6);
    const look = new THREE.Vector3(1 - Math.sin(a) * 9, tall ? 0.4 : 0.9, -19.2 - Math.cos(a) * 9);
    this.setCamera(pos, look);
  }

  private adapt(ms: number) {
    this.frameMs += (ms - this.frameMs) * 0.06;
    if (++this.frames < 50 || this.inXr) return;
    this.frames = 0;
    const max = Math.min(devicePixelRatio || 1, quality.maxDpr);
    let d = this.dpr;
    if (this.frameMs > 27) d = Math.max(quality.minDpr, d * 0.85);
    else if (this.frameMs < 14) d = Math.min(max, d * 1.1);
    if (Math.abs(d - this.dpr) > 0.02) {
      this.dpr = d;
      this.resize();
    }
  }

  private pushHud() {
    if (this.mode && ui.state.screen === 'playing') ui.set(this.mode.snapshot());
  }

  private frame(now: number) {
    if (this.lost) return;
    const raw = this.last ? now - this.last : 16;
    this.last = now;
    if (raw < 500) this.adapt(raw);
    const dt = Math.min(raw / 1000, 0.2);
    this.time += dt;
    const t = this.time;

    this.xr.update(dt);
    const running = this.playing && this.mode;
    if (running) this.mode!.tick(dt);
    if (!this.mode) this.hubCamera(t);

    for (let i = this.flyers.length - 1; i >= 0; i--) {
      const f = this.flyers[i];
      f.t = Math.min(1, f.t + dt / f.dur);
      const e = 1 - Math.pow(1 - f.t, 2.2);
      f.o.position.lerpVectors(f.from, f.to(), e);
      f.o.position.y += Math.sin(f.t * Math.PI) * f.arc;
      f.o.rotation.y += dt * 5;
      if (f.t >= 1) {
        this.flyers.splice(i, 1);
        f.o.removeFromParent();
        f.done?.();
      }
    }

    const focus = this.mode?.focus() ?? null;
    this.market.update(dt, t, focus, true);
    if (this.mode?.id !== 'carts') this.lot.update(dt, []);

    // shadows: every frame on real GPUs, a few times a second in software
    this.camera.getWorldPosition(this.tmp);
    this.aimSun(focus ?? this.tmp);
    this.shadowClock -= dt;
    if (quality.shadow && this.shadowClock <= 0) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowClock = quality.tier === 'low' ? 0.5 : quality.tier === 'mid' ? 1 / 30 : 0;
    }

    this.hudT -= dt;
    if (this.hudT <= 0) {
      this.hudT = 0.1;
      if (running) this.pushHud();
    }
    this.renderer.render(this.scene, this.camera);
  }
  private tmp = new THREE.Vector3();
}
