/** The visitor's own 1984 photographs, drawings and slides, left as mounted prints round the dig to be found. */
import * as THREE from 'three';
import type { Artifact } from '../interaction/HotspotManager';
import type { Materials } from '../world/Materials';
import type { Terrain } from '../world/Terrain';
import { box, Builder, cyl, EV, LAYER, xf } from '../world/util';
import { printMaterial, texture } from './skin';

export interface Photo { id: string; file: string; title: string; description: string; type: 'photo' | 'drawing'; width: number; height: number }
/** [x, z, height above ground, facing] in site metres; a table is at (14.6, 3.6) */
const SPOTS: [number, number, number, number][] = [
  [16.6, 1.2, 0.3, 0.5], [18.3, 4.6, 0.3, -0.7], [16.4, 6.2, 0.45, 0.2], [18.6, -1.2, 0.35, -1.0], [16.5, -4.5, 0.4, 0.8], [18.5, -9, 0.4, -0.5],
  [14.6, 3.2, 0.93, 1.2], [14.6, 4.0, 0.93, 1.9], [21.2, 4.8, 0.95, -1.5], [13.4, -9.2, 1.0, 1.0], [12.4, 8.6, 0.9, 0.6], [22.8, 0.2, 1.1, -1.4],
  [10.4, 10.9, 1.35, 0.1], [20.4, 10.2, 1.3, -0.4], [15.6, 8.8, 0.5, 0.1], [23.5, -8.5, 1.2, -1.1], [8.6, -3.5, 1.1, 1.4], [19.6, -15.5, 0.8, -0.3],
];
export async function loadArchive(base: string, list: Photo[], m: Materials, group: THREE.Group, terrain: Terrain) {
  const items: Artifact[] = [], meshes = new Map<string, THREE.Object3D>(), inspect = new Map<string, () => THREE.Object3D>(), stands = new Builder();
  const P = (t: [number, number, number]) => ({ layer: LAYER.plain, tint: t, gloss: 0.05, ev: EV.modern });
  await Promise.all(list.slice(0, SPOTS.length).map(async (ph, k) => {
    const tex = await texture(`${base}private/${ph.file}`, true), [x, z, up, yaw] = SPOTS[k], y = terrain.height(x, z), a = ph.width / ph.height, w = a >= 1 ? 0.34 : 0.34 * a, h = w / a;
    const print = new THREE.Mesh(new THREE.PlaneGeometry(w, h), printMaterial(m, tex)); print.position.z = 0.007;
    const B = new Builder(); B.add(box(w + 0.03, h + 0.03, 0.01), null, P([0.8, 0.78, 0.72])); const card = new THREE.Mesh(B.geometry(), m.obj); card.userData.depth = m.depthObj;
    const g = new THREE.Group(); g.add(card, print); g.position.set(x, y + up, z); g.rotation.order = 'YXZ'; g.rotation.set(-0.32, yaw, 0); g.userData.print = true; group.add(g); meshes.set(ph.id, g);
    stands.add(cyl(0.012, 0.012, up, 6), xf([x - Math.sin(yaw) * 0.05, y, z - Math.cos(yaw) * 0.05]), P([0.3, 0.2, 0.1]));
    inspect.set(ph.id, () => { const s = new THREE.Group(), big = new THREE.Mesh(new THREE.PlaneGeometry(w * 3, h * 3), printMaterial(m, tex, true)); big.position.z = 0.022; const C = new Builder(); C.add(box(w * 3 + 0.08, h * 3 + 0.08, 0.03), null, P([0.8, 0.78, 0.72])); s.add(new THREE.Mesh(C.geometry(), m.inspect), big); return s; });
    items.push({ id: ph.id, era: '1984', title: ph.title, date: '1984 excavation archive', evidenceClass: 'recorded', kind: ph.type === 'photo' ? 'Archive photograph' : 'Archive plan, drawing or slide', description: ph.description, material: 'Scanned image supplied by the owner of this project', unknown: 'Photographer, exact date and the names of anyone shown are not recorded here.', sources: [], model: 'archive', position: [x, z, up], radius: 0.26, lift: h / 2 + 0.06, views: [], size: 'Shown as a small print', placedInScene: false, rotation: yaw, archive: true, image: `${base}private/${ph.file}` });
  }));
  // a finds table and two marker stakes to carry prints
  const ty = terrain.height(14.6, 3.6); stands.add(box(0.8, 0.05, 1.5), xf([14.6, ty + 0.72, 3.6]), P([0.35, 0.22, 0.1])); for (const a of [-0.34, 0.34]) for (const b of [-0.68, 0.68]) stands.add(cyl(0.028, 0.028, 0.72, 8), xf([14.6 + a, ty, 3.6 + b]), P([0.3, 0.2, 0.1]));
  const s = new THREE.Mesh(stands.geometry(), m.obj); s.userData.depth = m.depthObj; group.add(s);
  items.sort((a, b) => a.id.localeCompare(b.id));
  return { items, inspect };
}
