import * as THREE from 'three';
import type { Nav } from './nav';
import { beamTex, glowTex } from './textures';

const MAX = 26;

/** Floor chevrons + light beam + shelf highlight box. */
export class Guide {
  root = new THREE.Group();
  private chev: THREE.InstancedMesh;
  private beam: THREE.Mesh;
  private ring: THREE.Mesh;
  private arrow: THREE.Mesh;
  private box: THREE.LineSegments;
  private pad: THREE.Mesh;
  private route: THREE.Vector2[] = [];
  private timer = 0;
  private o = new THREE.Object3D();
  private target: THREE.Vector3 | null = null;
  distance = 0;
  /** next bend of the route, for the HUD compass */
  next = new THREE.Vector2();

  constructor() {
    const s = new THREE.Shape([[-0.24, -0.1], [0, 0.14], [0.24, -0.1], [0.24, 0.04], [0, 0.28], [-0.24, 0.04]].map(([x, y]) => new THREE.Vector2(x, y)));
    const add = { transparent: true, depthWrite: false, toneMapped: false } as const;
    this.chev = new THREE.InstancedMesh(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#17c06b', opacity: 0.85, side: THREE.DoubleSide, ...add }), MAX);
    this.chev.frustumCulled = false;
    this.chev.renderOrder = 2;
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 3.4, 20, 1, true).translate(0, 1.7, 0), new THREE.MeshBasicMaterial({ map: beamTex(), color: '#3dffa2', opacity: 0.4, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, ...add }));
    this.beam.renderOrder = 4;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#19d47a', opacity: 0.9, ...add }));
    this.ring.renderOrder = 2;
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: '#ffd23f', toneMapped: false }));
    this.box = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: '#fff36b', toneMapped: false }));
    this.pad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowTex(), color: '#ffe95c', opacity: 0.35, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, ...add }));
    this.pad.renderOrder = 4;
    this.root.add(this.chev, this.beam, this.ring, this.arrow, this.box, this.pad);
    this.clear();
  }

  clear() {
    this.target = null;
    this.chev.count = 0;
    for (const o of [this.beam, this.ring, this.arrow, this.box, this.pad]) o.visible = false;
  }

  /** arrowAt: optional point the bobbing marker hovers over */
  aim(target: THREE.Vector3 | null, arrowAt?: THREE.Vector3) {
    if (!target) return this.clear();
    if (!this.target || this.target.distanceToSquared(target) > 0.01) this.timer = 0;
    this.target = target;
    for (const o of [this.beam, this.ring, this.arrow]) o.visible = true;
    this.beam.position.copy(target);
    this.ring.position.copy(target).setY(0.03);
    this.arrow.position.copy(arrowAt ?? target);
  }

  highlight(b: THREE.Box3 | null, normal?: THREE.Vector3, good = true) {
    this.box.visible = this.pad.visible = !!b;
    if (!b) return;
    b.getCenter(this.box.position);
    b.getSize(this.box.scale);
    (this.box.material as THREE.LineBasicMaterial).color.set(good ? '#fff36b' : '#ffffff');
    this.pad.position.copy(this.box.position);
    if (normal) {
      this.pad.position.addScaledVector(normal, 0.34);
      this.pad.rotation.y = Math.atan2(normal.x, normal.z);
    }
    const w = Math.max(this.box.scale.x, this.box.scale.z);
    this.pad.scale.set(w * 1.3, this.box.scale.y * 1.7, 1);
  }

  update(dt: number, t: number, from: THREE.Vector3, nav: Nav | null) {
    if (!this.target) return;
    this.arrow.position.y = 2.4 + Math.sin(t * 4) * 0.12;
    this.arrow.rotation.y = t * 2;
    // get out of the way when you are standing in it
    const close = THREE.MathUtils.smoothstep(Math.hypot(this.target.x - from.x, this.target.z - from.z), 1.6, 4.5);
    this.arrow.scale.setScalar(Math.max(0.001, close));
    (this.beam.material as THREE.MeshBasicMaterial).opacity = 0.34 * close;
    (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.25 + 0.65 * close;
    const k = 1 + Math.sin(t * 5) * 0.09;
    this.ring.scale.set(k, 1, k);
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 0.4;
      this.route = nav ? nav.path(from, this.target) : [new THREE.Vector2(from.x, from.z), new THREE.Vector2(this.target.x, this.target.z)];
    } else if (this.route.length) this.route[0].set(from.x, from.z);
    let d = 0;
    for (let i = 1; i < this.route.length; i++) d += this.route[i].distanceTo(this.route[i - 1]);
    this.distance = d;
    this.next.copy(this.route.find((p, i) => i > 0 && Math.hypot(p.x - from.x, p.y - from.z) > 1) ?? this.route[this.route.length - 1]);
    // chevrons flow along the route
    let n = 0;
    const step = 1.15;
    let want = 0.9 + ((t * 1.6) % step);
    let acc = 0;
    for (let i = 1; i < this.route.length && n < MAX; i++) {
      const a = this.route[i - 1];
      const b = this.route[i];
      const L = a.distanceTo(b);
      while (want <= acc + L && n < MAX) {
        const f = (want - acc) / (L || 1);
        this.o.position.set(a.x + (b.x - a.x) * f, 0.035, a.y + (b.y - a.y) * f);
        this.o.rotation.y = Math.atan2(-(b.x - a.x), -(b.y - a.y));
        const fade = Math.min(1, want / 2, Math.max(0, d - want + 0.2) * 1.5) * (n > MAX - 6 ? (MAX - n) / 6 : 1);
        this.o.scale.setScalar(Math.max(0.01, fade));
        this.o.updateMatrix();
        this.chev.setMatrixAt(n++, this.o.matrix);
        want += step;
      }
      acc += L;
    }
    this.chev.count = n;
    this.chev.instanceMatrix.needsUpdate = true;
  }
}
