/** Whole-fort plan: pan, zoom, travel pins and the visitor's position. A schematic traced from a hand-drawn plan. */
import { NE_GATE, OLD_ROAD, OUTLINE, EDGE, Place, PLACES, POND, S_GATE, SPRING, STREAM, toWorld, TRACKS, XZ } from '../fort/geo';

const NS = 'http://www.w3.org/2000/svg';
const FIT = { x: -900, y: -260, w: 1480, h: 1840 };
const d = (l: XZ[], close = false) => l.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(0)} ${p[1].toFixed(0)}`).join('') + (close ? 'Z' : '');

export class SiteMap {
  private svg: SVGSVGElement; private you: SVGGElement; private view = { ...FIT }; private pins: SVGGElement; private era = '';
  constructor(box: HTMLElement, private places: () => Place[], private travel: (p: Place) => void, private tap: (X: number, Z: number) => void) {
    const ram = OUTLINE.map((a, i) => ({ a, b: OUTLINE[(i + 1) % OUTLINE.length], k: EDGE[i] }));
    const hach = ram.flatMap(({ a, b, k }) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(L / 22), nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L; return Array.from({ length: n }, (_, j) => { const t = (j + 0.5) / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, s = OUTLINE.length && sign(x + nx * 4, z + nz * 4) ? 1 : -1, len = k === 'e' ? 55 : 26; return `M${(x + nx * s * 5).toFixed(0)} ${(z + nz * s * 5).toFixed(0)}l${(nx * s * len).toFixed(0)} ${(nz * s * len).toFixed(0)}`; }); }).join('');
    function sign(X: number, Z: number) { let c = true; for (let i = 0, j = OUTLINE.length - 1; i < OUTLINE.length; j = i++) { const a = OUTLINE[i], b = OUTLINE[j]; if (a[1] > Z !== b[1] > Z && X < ((b[0] - a[0]) * (Z - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
    box.innerHTML = `<div class="mapbar"><button type="button" data-z="in" aria-label="Zoom in">+</button><button type="button" data-z="out" aria-label="Zoom out">−</button><button type="button" data-z="fit">Whole fort</button><button type="button" data-z="me">Where I am</button></div>
    <svg viewBox="${FIT.x} ${FIT.y} ${FIT.w} ${FIT.h}" role="group" aria-label="Plan of Oldbury hillfort. North is up.">
      <path class="mfort" d="${d(OUTLINE, true)}"/><path class="mhach" d="${hach}"/><path class="mram" d="${d(OUTLINE, true)}"/>
      <path class="mstream" d="${d(STREAM)}"/><circle class="mpond" cx="${POND[0]}" cy="${POND[1]}" r="18"/><circle class="mpond" cx="${SPRING[0]}" cy="${SPRING[1]}" r="9"/>
      <path class="mroad" d="${d(OLD_ROAD)}"/>${TRACKS.map((t) => `<path class="mtrack" d="${d(t)}"/>`).join('')}
      <circle class="mgate" cx="${NE_GATE[0]}" cy="${NE_GATE[1]}" r="14"/><circle class="mgate" cx="${S_GATE[0].toFixed(0)}" cy="${S_GATE[1].toFixed(0)}" r="14"/>
      <g transform="translate(470 -150)"><path class="mnorth" d="M0-70L26 25 0 8-26 25Z"/><text y="80" text-anchor="middle">N</text></g>
      <g transform="translate(-860 1490)"><path class="mscale" d="M0-14V0H250V-14"/><text x="125" y="54" text-anchor="middle">250 m (approx.)</text></g>
      <g class="pins"></g><g class="you"><path class="cone" d="M0 0L-70-150A165 165 0 0 1 70-150Z"/><circle r="17"/></g>
    </svg>
    <p class="mlegend"><span><i class="k-ram"></i>Rampart</span><span><i class="k-road"></i>Old road</span><span><i class="k-water"></i>Spring and pond</span><span><i class="k-gate"></i>Gate</span><span><i class="k-you"></i>You</span></p>`;
    this.svg = box.querySelector('svg')!; this.you = box.querySelector('g.you')!; this.pins = box.querySelector('g.pins')!;
    box.querySelectorAll<HTMLButtonElement>('.mapbar button').forEach((b) => b.addEventListener('click', () => { const z = b.dataset.z; if (z === 'fit') this.view = { ...FIT }; else if (z === 'me') this.view = { x: this.at[0] - 190, y: this.at[1] - 235, w: 380, h: 470 }; else this.zoom(z === 'in' ? 0.66 : 1.5); this.apply(); }));
    const ptr = new Map<number, [number, number]>(); let moved = 0, pinch = 0;
    this.svg.addEventListener('pointerdown', (e) => { if ((e.target as Element).closest('.pin')) return; ptr.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; try { this.svg.setPointerCapture(e.pointerId); } catch { /* synthetic */ } });
    this.svg.addEventListener('pointermove', (e) => {
      const p = ptr.get(e.pointerId); if (!p) return; const r = this.svg.getBoundingClientRect(), k = Math.max(this.view.w / r.width, this.view.h / r.height);
      if (ptr.size === 1) { moved += Math.hypot(e.clientX - p[0], e.clientY - p[1]); if (moved > 6) { this.view.x -= (e.clientX - p[0]) * k; this.view.y -= (e.clientY - p[1]) * k; this.apply(); } }
      ptr.set(e.pointerId, [e.clientX, e.clientY]);
      if (ptr.size === 2) { const [a, b] = [...ptr.values()], q = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch && q) { this.zoom(pinch / q); this.apply(); } pinch = q; moved = 99; }
    });
    const up = (e: PointerEvent, ok: boolean) => { if (!ptr.delete(e.pointerId)) return; pinch = 0; if (ok && moved <= 6 && !ptr.size) { const [X, Z] = this.world(e.clientX, e.clientY); this.tap(X, Z); } };
    this.svg.addEventListener('pointerup', (e) => up(e, true)); this.svg.addEventListener('pointercancel', (e) => up(e, false));
    this.svg.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.exp(e.deltaY * 0.0012)); this.apply(); }, { passive: false });
  }
  private at: XZ = [0, 0];
  private zoom(k: number) { const v = this.view, w = Math.min(FIT.w * 1.3, Math.max(180, v.w * k)), h = (w * v.h) / v.w; v.x += (v.w - w) / 2; v.y += (v.h - h) / 2; v.w = w; v.h = h; }
  private apply() { const v = this.view; this.svg.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`); this.scale(); }
  private scale() { const s = Math.min(1.25, Math.max(0.3, this.view.w / FIT.w)); this.pins.querySelectorAll<SVGGElement>('.pin').forEach((p) => p.setAttribute('transform', `translate(${p.dataset.x} ${p.dataset.y}) scale(${s})`)); this.you.setAttribute('transform', `translate(${this.at[0]} ${this.at[1]}) rotate(${this.head}) scale(${s})`); }
  /** screen point to world metres */
  world(cx: number, cy: number): XZ { const m = this.svg.getScreenCTM()!, p = new DOMPoint(cx, cy).matrixTransform(m.inverse()); return [p.x, p.y]; }
  setEra(id: string) {
    this.era = id; this.pins.innerHTML = '';
    this.places().forEach((p, n) => {
      const g = document.createElementNS(NS, 'g'); g.setAttribute('class', `pin${p.era ? ' special' : ''}`); g.setAttribute('role', 'button'); g.setAttribute('tabindex', '0'); g.setAttribute('aria-label', `Travel to ${p.label}`); g.dataset.id = p.id; g.dataset.x = p.at[0].toFixed(0); g.dataset.y = p.at[1].toFixed(0);
      g.innerHTML = `<circle r="58"/><text y="22" text-anchor="middle">${n + 1}</text>`; g.addEventListener('click', () => this.travel(p)); g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.travel(p); } }); this.pins.appendChild(g);
    });
    this.scale(); void this.era;
  }
  private head = 0;
  update(x: number, z: number, yaw: number) {
    this.at = toWorld(x, z); // the site is turned 45 degrees; yaw 0 faces site -z
    this.head = 45 - (yaw * 180) / Math.PI; this.scale();
  }
}
export const placeList = (era: string, team: XZ, village: XZ): Place[] => PLACES.filter((p) => !p.era || p.era === era).map((p) => (p.id === 'dig-1984' ? { ...p, at: team, look: toWorld(17.45, -0.3) } : p.id === 'settlement' ? { ...p, at: village, look: toWorld(-6, 46) } : p));
