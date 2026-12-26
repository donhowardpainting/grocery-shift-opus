import * as THREE from 'three';
import type { Engine } from './engine';
import type { Rect } from './market';

/** First-person body: smooth acceleration, circle vs box collision, head bob. */
export class Walker {
  pos = new THREE.Vector3();
  yaw = 0;
  pitch = -0.16;
  speed = 0;
  private vel = new THREE.Vector2();
  private yawV = 0;
  private bob = 0;
  private snap = false;
  private head = new THREE.Vector3();

  constructor(private eng: Engine, private walls: Rect[], x: number, z: number, yaw: number, private radius = 0.42) {
    this.pos.set(x, 0, z);
    this.yaw = yaw;
    if (eng.inXr) {
      eng.rig.position.set(x, 0, z);
      eng.rig.rotation.set(0, yaw, 0);
      eng.rig.updateMatrixWorld(true);
    }
  }

  get forward() {
    if (this.eng.inXr) {
      const d = this.eng.camera.getWorldDirection(new THREE.Vector3()).setY(0);
      return d.lengthSq() > 1e-4 ? d.normalize() : new THREE.Vector3(0, 0, -1);
    }
    return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }
  get heading() {
    const f = this.forward;
    return Math.atan2(-f.x, -f.z);
  }

  blocked(x: number, z: number, pad = this.radius) {
    if (x < -23.6 || x > 23.6 || z < -33.6 || z > -0.3) return true;
    return this.walls.some((r) => x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad);
  }

  teleport(x: number, z: number) {
    if (this.blocked(x, z, 0.25)) return false;
    // keep the player's head, not the rig origin, over the target
    if (this.eng.inXr) {
      this.eng.camera.getWorldPosition(this.head);
      this.eng.rig.position.x += x - this.head.x;
      this.eng.rig.position.z += z - this.head.z;
    }
    this.pos.set(x, 0, z);
    return true;
  }

  update(dt: number) {
    const { input, rig, camera, inXr, xr } = this.eng;
    const look = input.takeLook();
    let strafe = input.strafe;
    let fwd = input.forward;
    let turn = input.turn;
    // one-thumb play: the stick steers as well as strafes
    strafe += input.joyX * 0.4;
    turn += Math.sign(input.joyX) * Math.pow(Math.abs(input.joyX), 1.6) * 0.85;
    fwd += input.joyY;
    if (inXr) {
      strafe += xr.moveX;
      fwd -= xr.moveY;
      if (Math.abs(xr.turnX) > 0.7 && !this.snap) {
        this.snap = true;
        this.eng.camera.getWorldPosition(this.head);
        const a = -Math.sign(xr.turnX) * (Math.PI / 6);
        rig.position.sub(this.head).applyAxisAngle(new THREE.Vector3(0, 1, 0), a).add(this.head);
        rig.position.y = 0;
        this.yaw += a;
      } else if (Math.abs(xr.turnX) < 0.3) this.snap = false;
    } else {
      this.yaw -= look.x * 0.0042;
      this.pitch = THREE.MathUtils.clamp(this.pitch - look.y * 0.0034, -1.15, 0.8);
      this.yawV += (-turn * 2.3 - this.yawV) * Math.min(1, dt * 11);
      this.yaw += this.yawV * dt;
    }
    const n = Math.hypot(strafe, fwd);
    if (n > 1) {
      strafe /= n;
      fwd /= n;
    }
    const top = inXr ? 2.8 : input.sprint ? 7 : 4.9;
    const f = this.forward;
    const tx = (f.x * fwd - f.z * strafe) * top;
    const tz = (f.z * fwd + f.x * strafe) * top;
    const k = 1 - Math.exp(-dt * 9);
    this.vel.x += (tx - this.vel.x) * k;
    this.vel.y += (tz - this.vel.y) * k;
    if (inXr) {
      camera.getWorldPosition(this.head);
      this.pos.set(this.head.x, 0, this.head.z);
    }
    const ox = this.pos.x;
    const oz = this.pos.z;
    const steps = Math.max(1, Math.ceil((this.vel.length() * dt) / 0.2));
    for (let i = 0; i < steps; i++) {
      const nx = this.pos.x + (this.vel.x * dt) / steps;
      const nz = this.pos.z + (this.vel.y * dt) / steps;
      if (!this.blocked(nx, this.pos.z)) this.pos.x = nx;
      else this.vel.x = 0;
      if (!this.blocked(this.pos.x, nz)) this.pos.z = nz;
      else this.vel.y = 0;
    }
    this.speed = this.vel.length();
    rig.rotation.set(0, this.yaw, 0);
    if (inXr) {
      rig.position.x += this.pos.x - ox;
      rig.position.z += this.pos.z - oz;
    } else {
      this.bob += this.speed * dt * 1.9;
      rig.position.copy(this.pos);
      camera.position.set(Math.cos(this.bob) * 0.012 * Math.min(1, this.speed), 1.66 + Math.abs(Math.sin(this.bob)) * 0.028 * Math.min(1, this.speed / 3), 0);
      camera.rotation.set(this.pitch, 0, 0);
    }
  }
}
