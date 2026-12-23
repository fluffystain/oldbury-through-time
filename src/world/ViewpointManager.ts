import data from '../data/viewpoints.json';
export type ViewId = 'exterior' | 'gate' | 'interior';
export interface Viewpoint { id: ViewId; label: string; long: string; pos: [number, number]; look: [number, number, number] }
export const VIEWPOINTS = data as unknown as Viewpoint[];
export const viewpoint = (id: ViewId) => VIEWPOINTS.find((v) => v.id === id)!;
export function nearestView(x: number, z: number): { id: ViewId; d: number } {
  let b = { id: 'exterior' as ViewId, d: 1e9 };
  for (const v of VIEWPOINTS) { const d = Math.hypot(v.pos[0] - x, v.pos[1] - z); if (d < b.d) b = { id: v.id, d }; }
  return b;
}
