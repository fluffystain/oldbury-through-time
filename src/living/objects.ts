/** Turntable models for the living interpretation: the same shapes that stand in the settlement. */
import * as THREE from 'three';
import type { Materials } from '../world/Materials';
import { box, Builder, cyl, EV, LAYER, lathe, stoneShape, surface, xf } from '../world/util';
import { basket, CLAY, DAUB, hearth, loom, PLANK, POST, POT, potShape, quern, STONE, THATCH, WATTLE } from './buildings';
import { beast, Beast } from './folk';

export function livingObject(model: string, m: Materials): THREE.Object3D | null {
  if (model.startsWith('beast-')) return beast(m, model.slice(6) as Beast);
  const B = new Builder(), P = (t: [number, number, number], gloss = 0.1) => ({ layer: LAYER.plain, tint: t, gloss, ev: EV.hypothesis });
  switch (model) {
    case 'ia-pot': B.add(potShape(0.32, 0.18), null, POT); B.add(potShape(0.18, 0.13), xf([0.4, 0, 0.05]), CLAY); break;
    case 'hearth': hearth(B, 0, 0, 0, 0.6, 70); B.add(potShape(0.28, 0.18), xf([0, 0.2, 0]), POT); break;
    case 'ia-quern': quern(B, 0, 0, 0); break;
    case 'ia-loom': loom(B, 0, 0, 0, 0); break;
    case 'ia-sling': for (let k = 0; k < 14; k++) B.add(stoneShape(700 + k, 0.8, 8, 0.04), xf([(k % 4) * 0.06 - 0.09 + (k > 11 ? 0.03 : 0), k > 11 ? 0.045 : 0, Math.floor((k % 12) / 4) * 0.06 - 0.06], [0, k, 0], [0.055, 0.042, 0.045]), STONE); break;
    case 'ia-whet': B.add(stoneShape(23, 0.55, 12, 0.03), xf([0, 0, 0], [0, 0, 0], [0.17, 0.03, 0.04]), { layer: LAYER.stone, tint: [0.55, 0.48, 0.42], tri: 4, gloss: 0.2, ev: EV.hypothesis }); break;
    case 'ia-comb': B.add(box(0.035, 0.012, 0.09), xf([0, 0, -0.02]), P([0.62, 0.55, 0.38], 0.3)); B.add(box(0.05, 0.012, 0.02), xf([0, 0, 0.032]), P([0.62, 0.55, 0.38], 0.3)); for (let k = 0; k < 7; k++) B.add(box(0.004, 0.009, 0.035), xf([-0.021 + k * 0.007, 0, 0.058]), P([0.62, 0.55, 0.38], 0.3)); break;
    case 'ia-whorl': for (let k = 0; k < 3; k++) B.add(lathe([[0.004, -0.012], [0.03, -0.002], [0.026, 0.008], [0.004, 0.012]], 0, 6.2832, 20), xf([k * 0.075 - 0.075, 0, (k % 2) * 0.03]), CLAY); break;
    case 'ia-basket': basket(B, 0, 0, 0, 0.27, 0.34); B.add(lathe([[0, 0], [0.1, 0.004], [0.14, 0.12], [0.13, 0.13], [0.09, 0.03], [0, 0.02]], 0, 6.2832, 22), xf([0.5, 0, 0]), PLANK); break;
    case 'ia-sickle': B.add(surface(24, 2, (u, v) => { const a = u * 3.6 - 0.5, r = 0.16 + (v - 0.5) * 0.03 * (1 - u * 0.8); return [Math.cos(a) * r, 0, Math.sin(a) * r]; }), null, P([0.12, 0.1, 0.09], 0.55)); B.add(box(0.035, 0.03, 0.14), xf([0.14, 0, -0.14], [0, 0.6, 0]), PLANK); break;
    case 'ia-furnace': B.add(lathe([[0.42, 0], [0.36, 0.5], [0.24, 0.95], [0.15, 0.98], [0.14, 0.7]], 0, 6.2832, 24), null, DAUB); B.add(cyl(0.05, 0.04, 0.3, 8), xf([0.36, 0.14, 0], [0, 0, -1.3]), CLAY); for (let k = 0; k < 9; k++) B.add(stoneShape(60 + k, 0.8, 6, 0.1), xf([0.55 + (k % 3) * 0.09, 0.03, -0.15 + Math.floor(k / 3) * 0.1], [0, k, 0], 0.09), P([0.03, 0.022, 0.018], 0.3)); break;
    case 'ia-granary': for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.add(cyl(0.14, 0.12, 1, 8), xf([a * 0.9, 0, b * 0.9]), POST); B.add(box(2.3, 0.14, 2.3), xf([0, 1.05, 0]), PLANK); B.add(box(2.15, 1.1, 2.15), xf([0, 1.68, 0]), WATTLE); B.add(cyl(1.75, 0.03, 1.3, 4), xf([0, 2.15, 0], [0, 0.785, 0]), THATCH); break;
    case 'ia-pit': B.add(cyl(0.62, 0.62, 0.02, 24), null, P([0.02, 0.014, 0.01])); B.add(lathe([[0.62, 0], [0.72, 0.09], [0.86, 0]], 0, 6.2832, 28), null, DAUB); B.add(cyl(0.55, 0.55, 0.05, 18), xf([1.1, 0.14, 0.3], [0.22, 0, 0.1]), WATTLE); break;
    case 'ia-sheaf': for (let k = 0; k < 90; k++) { const a = k * 2.4, r = 0.012 * Math.sqrt(k), x = Math.cos(a) * r, z = Math.sin(a) * r; B.add(cyl(0.004, 0.003, 0.7, 4, false), xf([x, 0, z], [z * 1.2, 0, -x * 1.2]), P([0.5, 0.34, 0.09])); B.add(box(0.018, 0.09, 0.018), xf([x * 1.85, 0.72, z * 1.85], [z * 1.2, 0, -x * 1.2]), P([0.56, 0.38, 0.1])); } break;
    case 'roundhouse': { B.add(cyl(3.8, 3.8, 1.75, 40, false), null, DAUB); for (let k = 0; k < 5; k++) B.add(cyl(4.35 * (1 - k / 6), 4.35 * (1 - (k + 1.3) / 6), 0.77, 40, false), xf([0, 1.6 + k * 0.56, 0]), THATCH); for (let k = 0; k < 22; k++) { const a = k * 0.2856; B.add(cyl(0.08, 0.07, 1.8, 6), xf([Math.sin(a) * 3.84, 0, Math.cos(a) * 3.84]), POST); } B.add(box(1.2, 1.55, 0.2), xf([0, 0.77, 3.82]), P([0.015, 0.01, 0.007])); for (const s of [-0.7, 0.7]) B.add(cyl(0.12, 0.11, 2.1, 8), xf([s, 0, 4.6]), POST); B.add(box(1.8, 0.14, 1.2), xf([0, 2.1, 4.25], [0.3, 0, 0]), THATCH); break; }
    default: return null;
  }
  return new THREE.Mesh(B.geometry(), m.inspect);
}
