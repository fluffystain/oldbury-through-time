/**
 * Whole-hillfort geography. TRACED BY EYE from the user's hand-drawn slide of the fort
 * (outline, gates, spring, pond, old road), scaled so that north to south is about 1.35 km.
 * It is a schematic, NOT a survey and NOT georeferenced: no British National Grid positions are implied.
 *
 * WORLD axes: +X east, -Z north, metres, origin at the north-east gate.
 * SITE axes (used by the detailed gate model and the walker): world turned by 45 degrees.
 */
export type XZ = [number, number];
const S = 0.7071067811865476, SCALE = 1.33, G: XZ = [665, 80];
export const px = (x: number, y: number): XZ => [(x - G[0]) * SCALE, (y - G[1]) * SCALE];
export const toSite = (X: number, Z: number): XZ => [S * (X + Z), S * (Z - X)];
export const toWorld = (x: number, z: number): XZ => [S * (x - z), S * (x + z)];

/** rampart character by stretch: n north bank, e natural escarpment, s south, sw multiple defences, w western rampart, ne beside the gate */
export type EdgeKind = 'n' | 'e' | 's' | 'sw' | 'w' | 'ne';
const OUT: [number, number, EdgeKind][] = [
  [665, 80, 'ne'], [711, 126, 'e'], [682, 160, 'e'], [680, 192, 'e'], [655, 215, 'e'], [645, 242, 'e'], [650, 300, 'e'], [656, 352, 'e'], [660, 420, 'e'], [666, 480, 'e'], [690, 520, 'e'], [722, 556, 'e'], [742, 586, 'e'], [726, 620, 'e'], [690, 652, 'e'], [650, 696, 'e'], [610, 740, 'e'], [570, 800, 'e'], [540, 860, 's'], [505, 924, 's'],
  [480, 932, 'sw'], [458, 930, 'sw'], [424, 914, 'sw'], [400, 880, 'sw'], [384, 838, 'sw'], [364, 780, 'w'], [340, 700, 'w'], [318, 620, 'w'], [294, 540, 'w'], [270, 450, 'w'], [258, 380, 'w'], [250, 328, 'w'], [258, 300, 'n'], [272, 284, 'n'], [300, 277, 'n'], [325, 274, 'n'], [345, 250, 'n'], [348, 200, 'n'], [362, 158, 'n'], [398, 110, 'n'], [444, 38, 'n'], [468, 2, 'n'], [505, -2, 'n'], [556, 12, 'n'], [600, 24, 'ne'], [619, 34, 'ne'],
];
export const OUTLINE: XZ[] = OUT.map(([x, y]) => px(x, y));
export const EDGE: EdgeKind[] = OUT.map((p) => p[2]);
export const NE_GATE: XZ = [0, 0], S_GATE = px(480, 932), SPRING = px(488, 500), POND = px(495, 441);
export const OLD_ROAD: XZ[] = [[175, 345], [270, 344], [350, 376], [420, 404], [495, 436], [600, 462], [705, 472]].map(([x, y]) => px(x, y));
export const STREAM: XZ[] = [[488, 500], [495, 441], [476, 390], [475, 300], [510, 200], [530, 135], [530, 60], [506, 0], [510, -50]].map(([x, y]) => px(x, y));
export const TRACKS: XZ[][] = [[[362, 645], [520, 690], [690, 722]], [[555, 455], [540, 600], [522, 760], [505, 924]], [[665, 80], [600, 190], [530, 330], [495, 436]]].map((l) => l.map(([x, y]) => px(x, y)));

export interface Place { id: string; label: string; at: XZ; look: XZ; era?: '1984' | 'living'; note: string }
/** virtual viewpoints for click-to-travel */
export const PLACES: Place[] = [
  { id: 'ne-gate', label: 'North-east gate', at: px(677, 63), look: px(650, 95), note: 'The detailed model. Excavated in 1938; a trench beside it in 1984.' },
  { id: 's-gate', label: 'South gate', at: px(493, 912), look: px(478, 934), note: 'Position from the hand-drawn plan. The gate itself is not modelled in detail.' },
  { id: 'w-rampart', label: 'Western rampart', at: px(299, 592), look: px(291, 540), note: 'Bank and ditch along the western side. Form is illustrative.' },
  { id: 'e-scarp', label: 'Eastern escarpment', at: px(672, 694), look: px(704, 650), note: 'The natural slope served as the defence here. Later quarrying altered parts of it.' },
  { id: 'interior', label: 'Interior', at: px(497, 530), look: px(490, 440), note: 'The spring and pond shown on the hand-drawn plan.' },
  { id: 'dig-1984', label: '1984 excavation', at: [0, 0], look: [0, 0], era: '1984', note: 'The 1984 trench and its team.' },
  { id: 'settlement', label: 'Iron Age settlement', at: [0, 0], look: [0, 0], era: 'living', note: 'Imagined community. Not a finding.' },
];

export function segDist(px_: number, pz: number, a: XZ, b: XZ): [number, number] {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((px_ - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return [Math.hypot(px_ - a[0] - dx * t, pz - a[1] - dz * t), t];
}
export function insideFort(X: number, Z: number): boolean {
  let c = false; for (let i = 0, j = OUTLINE.length - 1; i < OUTLINE.length; j = i++) { const a = OUTLINE[i], b = OUTLINE[j]; if (a[1] > Z !== b[1] > Z && X < ((b[0] - a[0]) * (Z - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c;
}
export function areaHectares(): number { let a = 0; for (let i = 0, j = OUTLINE.length - 1; i < OUTLINE.length; j = i++) a += OUTLINE[j][0] * OUTLINE[i][1] - OUTLINE[i][0] * OUTLINE[j][1]; return Math.abs(a) / 2e4; }
export function perimeter(): number { return OUTLINE.reduce((s, p, i) => s + Math.hypot(p[0] - OUTLINE[(i + 1) % OUTLINE.length][0], p[1] - OUTLINE[(i + 1) % OUTLINE.length][1]), 0); }
export const lineDist = (X: number, Z: number, l: XZ[]) => l.reduce((m, p, i) => (i ? Math.min(m, segDist(X, Z, l[i - 1], p)[0]) : m), 1e9);
/** walking limit (world) */
export const BOUNDS = { x0: -840, x1: 380, z0: -340, z1: 1500 };
