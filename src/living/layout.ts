/** Where everything in the imagined community stands (site metres). None of it is a finding. */
import { GROUND } from '../world/Terrain';

export interface House { x: number; z: number; r: number; door: number; enter: boolean; kind: 'home' | 'work' | 'store' }
const h = (x: number, z: number, r: number, door: number, enter = false, kind: House['kind'] = 'home'): House => ({ x, z, r, door, enter, kind });
/** door: heading of the doorway, radians from +z towards +x */
export const HOUSES: House[] = [
  h(-13, 40, 3.8, 1.75, true), h(14, 47, 3.3, -1.7, true), h(-19, 63, 4.1, 2.1, true, 'work'), h(21, 72, 3.2, -2.2),
  // by the spring
  h(232, 588, 3.8, 1.2, true), h(246, 578, 3.2, -0.4), h(256, 596, 3.4, -1.9), h(228, 610, 3.0, 2.4),
  // towards the southern summit
  h(436, 804, 3.6, 0.9), h(450, 815, 3.0, -1.2), h(437, 824, 3.3, 2.6),
];
export const GRANARIES: [number, number][] = [[9, 33], [13.5, 32], [240, 603], [444, 800]];
export const PITS: [number, number][] = [[6, 43], [7.6, 44.6], [243, 594]];
export const HEARTHS: [number, number][] = [[-4, 47], [240, 591], [443, 812]];
export const WOODPILES: [number, number, number][] = [[-17.5, 33, 0.3], [18, 40, 1.4], [226, 596, 0.9]];
export const LOOM: [number, number, number] = [-6.6, 42.5, 2.2];
export const QUERN: [number, number] = [-1.6, 50.5];
export const POTTERY: [number, number] = [-24, 46];
export const WORKBENCH: [number, number] = [22, 57];
export const BASKETS: [number, number] = [3.2, 47.5];
/** enclosures: centre, radius, what lives there, how many */
export const PENS: { x: number; z: number; r: number; kind: 'cattle' | 'pig' | 'sheep' | 'goat'; n: number; fence: boolean }[] = [
  { x: 38, z: 58, r: 12, kind: 'cattle', n: 4, fence: true }, { x: -32, z: 53, r: 6, kind: 'pig', n: 4, fence: true },
  { x: -36, z: 78, r: 11, kind: 'sheep', n: 7, fence: true }, { x: 262, z: 570, r: 14, kind: 'cattle', n: 3, fence: false }, { x: 214, z: 578, r: 9, kind: 'goat', n: 3, fence: true },
];
export const FIELDS: [number, number, number, number, number][] = [[42, 92, 30, 22, 0.25], [-8, 97, 36, 24, -0.12], [268, 622, 30, 24, 0.5], [420, 784, 26, 20, -0.3]];

GROUND.fields.push(...FIELDS);
GROUND.yards.push(...HOUSES.map((q) => [q.x, q.z, q.r + 3.5] as [number, number, number]), [-3, 47, 9], [3, 40, 7], [-24, 46, 6], [22, 57, 5], [10, 34, 5], [240, 592, 14], [443, 812, 10], ...PENS.filter((p) => p.fence).map((p) => [p.x, p.z, p.r + 0.5] as [number, number, number]));
