/** A 17-bone figure posed by targets, shared by the 1984 excavators and the villagers. Local space: +Z forward, +X the figure's left, feet at y=0. */
import * as THREE from 'three';

export const BONES = ['pelvis', 'spine', 'chest', 'neck', 'head', 'lUpper', 'lFore', 'lHand', 'rUpper', 'rFore', 'rHand', 'lThigh', 'lShin', 'lFoot', 'rThigh', 'rShin', 'rFoot'];
export type P3 = [number, number, number];
export interface Joints { pelvis: P3; spine: P3; chest: P3; neck: P3; head: P3; top: P3; sh: P3; el: P3; wr: P3; tip: P3; hip: P3; kn: P3; an: P3; toe: P3 }

export interface Leg { ankle: P3; knee?: P3; pole?: P3; foot?: number } // knee: put the knee here (kneeling); foot: toe-down angle
export interface Arm { grip: P3; pole?: P3; wrist?: number }           // grip: where the palm should be
export interface Pose {
  pelvis: P3; turn?: number; lean: [number, number, number];             // forward bend at pelvis, spine, chest
  twist?: number; side?: number; neck?: number; head?: number; look?: number; // nod and turn of the head
  lArm: Arm; rArm: Arm; lLeg: Leg; rLeg: Leg;
}

const v = (p: P3) => new THREE.Vector3(p[0], p[1], p[2]);
const eul = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
function frame(dir: THREE.Vector3, pole: THREE.Vector3): THREE.Quaternion {
  const y = dir.clone().normalize(), z = pole.clone().addScaledVector(y, -pole.dot(y)).normalize(), x = new THREE.Vector3().crossVectors(y, z);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}
/** rotation taking a resting bone (direction, bend side) to a posed one */
const swing = (d0: THREE.Vector3, p0: THREE.Vector3, d1: THREE.Vector3, p1: THREE.Vector3) => frame(d1, p1).multiply(frame(d0, p0).invert());

function reach(a: THREE.Vector3, t: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3): [THREE.Vector3, THREE.Vector3] {
  const to = t.clone().sub(a), len = to.length() || 1e-3, d = Math.min(l1 + l2 - 1e-3, Math.max(Math.abs(l1 - l2) + 1e-3, len)), dir = to.multiplyScalar(1 / len);
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), n = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  return [a.clone().addScaledVector(dir, x).addScaledVector(n, h), a.clone().addScaledVector(dir, d)];
}

export class Rig {
  readonly matrices = Array.from({ length: BONES.length }, () => new THREE.Matrix4());
  /** posed joint positions, for tools, clicking and tests */
  readonly at: Record<string, THREE.Vector3> = {};
  private R = Array.from({ length: BONES.length }, () => new THREE.Quaternion());
  constructor(readonly j: Joints) {}

  private set(bone: number, q: THREE.Quaternion, rest: P3, now: THREE.Vector3) {
    this.R[bone].copy(q); const t = now.clone().sub(v(rest).applyQuaternion(q));
    this.matrices[bone].compose(t, q, new THREE.Vector3(1, 1, 1));
  }
  pose(p: Pose): void {
    const J = this.j, m = (q: P3, s: number): P3 => [q[0] * s, q[1], q[2]], child = (from: THREE.Vector3, q: THREE.Quaternion, a: P3, b: P3) => from.clone().add(v(b).sub(v(a)).applyQuaternion(q));
    const turn = p.turn ?? 0, tw = p.twist ?? 0, sd = p.side ?? 0;
    const qP = eul(p.lean[0], turn, 0), pel = v(p.pelvis); this.set(0, qP, J.pelvis, pel);
    const qS = qP.clone().multiply(eul(p.lean[1], tw * 0.4, sd * 0.5)), sp = child(pel, qP, J.pelvis, J.spine); this.set(1, qS, J.spine, sp);
    const qC = qS.clone().multiply(eul(p.lean[2], tw * 0.6, sd * 0.5)), ch = child(sp, qS, J.spine, J.chest); this.set(2, qC, J.chest, ch);
    const qN = qC.clone().multiply(eul(p.neck ?? 0, (p.look ?? 0) * 0.4, 0)), nk = child(ch, qC, J.chest, J.neck); this.set(3, qN, J.neck, nk);
    const qH = qN.clone().multiply(eul(p.head ?? 0, (p.look ?? 0) * 0.6, 0)), hd = child(nk, qN, J.neck, J.head); this.set(4, qH, J.head, hd);
    this.at.pelvis = pel; this.at.chest = ch; this.at.head = child(hd, qH, J.head, [0, (J.head[1] + J.top[1]) / 2, 0.02]);

    for (const [s, arm, b] of [[1, p.lArm, 5], [-1, p.rArm, 8]] as [number, Arm, number][]) {
      const sh0 = m(J.sh, s), el0 = m(J.el, s), wr0 = m(J.wr, s), tip0 = m(J.tip, s), sh = child(ch, qC, J.chest, sh0);
      const l1 = v(el0).sub(v(sh0)).length(), l2 = v(wr0).sub(v(el0)).length(), palm = v(tip0).sub(v(wr0)).multiplyScalar(0.55);
      const pole = v(arm.pole ?? [s * 0.8, -0.2, -0.6]), grip = v(arm.grip);
      let el = sh, wr = sh, q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), qW = q2, off = palm.clone();
      const back = new THREE.Vector3(0, 0, -1);
      for (let k = 0; k < 3; k++) { // the palm, not the wrist, has to land on the target
        [el, wr] = reach(sh, grip.clone().sub(off), l1, l2, pole);
        const bend = el.clone().sub(sh.clone().add(wr).multiplyScalar(0.5)); if (bend.length() < 1e-3) bend.copy(pole);
        q1 = swing(v(el0).sub(v(sh0)), back, el.clone().sub(sh), bend); q2 = swing(v(wr0).sub(v(el0)), back, wr.clone().sub(el), bend);
        qW = q2.clone().multiply(eul(arm.wrist ?? 0, 0, 0)); off = palm.clone().applyQuaternion(qW);
      }
      this.set(b, q1, sh0, sh); this.set(b + 1, q2, el0, el); this.set(b + 2, qW, wr0, wr);
      this.at[s > 0 ? 'lGrip' : 'rGrip'] = wr.clone().add(off); this.at[s > 0 ? 'lWrist' : 'rWrist'] = wr;
    }
    for (const [s, leg, b] of [[1, p.lLeg, 11], [-1, p.rLeg, 14]] as [number, Leg, number][]) {
      const hip0 = m(J.hip, s), kn0 = m(J.kn, s), an0 = m(J.an, s), hip = child(pel, qP, J.pelvis, hip0);
      const l1 = v(kn0).sub(v(hip0)).length(), l2 = v(an0).sub(v(kn0)).length();
      let kn: THREE.Vector3, an: THREE.Vector3, bend: THREE.Vector3;
      if (leg.knee) { kn = hip.clone().addScaledVector(v(leg.knee).sub(hip).normalize(), l1); an = kn.clone().addScaledVector(v(leg.ankle).sub(kn).normalize(), l2); bend = v(leg.pole ?? [0, -0.2, 1]); }
      else { const pole = v(leg.pole ?? [s * 0.15, 0, 1]); [kn, an] = reach(hip, v(leg.ankle), l1, l2, pole); bend = kn.clone().sub(hip.clone().add(an).multiplyScalar(0.5)); if (bend.length() < 1e-3) bend.copy(pole); }
      const fwd = new THREE.Vector3(0, 0, 1), thighBend = leg.knee ? new THREE.Vector3(0, 1, 0.4) : bend, shinBend = leg.knee ? new THREE.Vector3(0, -1, 0.2) : bend;
      this.set(b, swing(v(kn0).sub(v(hip0)), fwd, kn.clone().sub(hip), thighBend), hip0, hip);
      this.set(b + 1, swing(v(an0).sub(v(kn0)), fwd, an.clone().sub(kn), shinBend), kn0, kn);
      this.set(b + 2, eul(leg.foot ?? 0, turn + s * 0.08, 0), an0, an);
      this.at[s > 0 ? 'lKnee' : 'rKnee'] = kn; this.at[s > 0 ? 'lAnkle' : 'rAnkle'] = an;
    }
  }
}

export const smooth01 = (a: number, b: number, t: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
export const mix3 = (a: P3, b: P3, k: number): P3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
