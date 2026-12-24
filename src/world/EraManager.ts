import * as THREE from 'three';
import { buildStructures } from './Structures';
import { buildLandscape, Landscape } from '../fort/landscape';
import type { Member } from '../people/team';
import { buildSettlement, Settlement } from '../living/settlement';
import { EraId, Terrain } from './Terrain';
import type { Materials } from './Materials';
import type { Quality, Vegetation } from './Vegetation';

export interface EraScene { id: EraId; terrain: Terrain; group: THREE.Group; timber: THREE.Object3D | null; blockers: [number, number, number][]; land: Landscape; life: Settlement | null; team: Member[] | null; triangles: number; buildMs: number }

/** Builds each era once from the shared terrain foundation and keeps a bounded cache. */
export class EraManager {
  private cache = new Map<EraId, EraScene>();
  constructor(private m: Materials, private veg: Vegetation, private q: Quality, private keep: number) {}
  has(id: EraId) { return this.cache.has(id); }
  get(id: EraId): EraScene {
    const hit = this.cache.get(id);
    if (hit) { this.cache.delete(id); this.cache.set(id, hit); return hit; }
    const t0 = performance.now(), terrain = new Terrain(id), group = new THREE.Group(); group.name = `era-${id}`;
    const t = terrain.build(this.q.fine), ground = new THREE.Mesh(t.geometry, this.m.terrain); ground.name = 'terrain'; ground.userData.depth = this.m.depthObj; ground.userData.own = true; group.add(ground);
    const st = buildStructures(terrain.era, terrain, this.m); st.group.name = 'structures'; st.group.traverse((o) => { o.userData.own = true; }); group.add(st.group);
    const v = this.veg.build(id, terrain); v.group.name = 'vegetation'; group.add(v.group);
    const land = buildLandscape(terrain, this.m, this.veg, this.q.trees, id); group.add(land.group);
    const life = id === 'living' ? buildSettlement(terrain, this.m) : null; if (life) group.add(life.group);
    let triangles = 0;
    group.traverse((o) => { const q = o as THREE.InstancedMesh; if (q.isMesh) triangles += ((q.geometry.index?.count ?? 0) / 3) * (q.isInstancedMesh ? q.count : 1); });
    const e: EraScene = { id, terrain, group, timber: st.timber, blockers: [...st.blockers, ...v.trunks, ...(life?.blockers ?? [])], land, life, team: null, triangles, buildMs: performance.now() - t0 };
    this.cache.set(id, e);
    while (this.cache.size > this.keep) { const [k, old] = this.cache.entries().next().value as [EraId, EraScene]; this.cache.delete(k); this.free(old); }
    return e;
  }
  private free(e: EraScene) {
    e.group.removeFromParent();
    e.group.traverse((o) => { const q = o as THREE.InstancedMesh; if (q.isMesh && q.userData.own) q.geometry.dispose(); if (q.isInstancedMesh) q.dispose(); });
  }
}
