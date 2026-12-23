import { VIEWPOINTS, ViewId } from '../world/ViewpointManager';
import { pathX } from '../world/Terrain';
/** Schematic plan with nominal north at the top. */
export class Orientation {
  private me: SVGGElement;
  constructor(host: HTMLElement, go: (id: ViewId) => void) {
    const P = (x: number, z: number) => [120 + 0.7071 * (x - z) * 2.35, 108 + 0.7071 * (x + z) * 2.35], pt = (x: number, z: number) => P(x, z).map((v) => v.toFixed(1)).join(','), ln = (a: [number, number][]) => a.map(([x, z]) => pt(x, z)).join(' ');
    const bank = (s: number) => `<polygon points="${ln([[s * 2.5, -4], [s * 30, -4], [s * 30, 6], [s * 5, 6], [s * 2.5, 2]])}" fill="#a58d5f" fill-opacity=".75" stroke="none"/><polyline points="${ln([[s * 4, -9.6], [s * 30, -9.6]])}" stroke="#5f7f88" stroke-width="7" stroke-opacity=".6"/>`;
    host.innerHTML = `<svg viewBox="0 0 240 216" role="group" aria-label="Schematic map with three viewpoints">${bank(-1)}${bank(1)}<polyline points="${ln(Array.from({ length: 30 }, (_, k) => { const z = -40 + k * 2.4; return [pathX(z), z] as [number, number]; }))}" stroke="#e3d5ae" stroke-width="2" stroke-dasharray="4 3"/>
    <text x="${P(30, 9)[0] - 34}" y="${P(30, 9)[1] - 4}">bank</text><text x="${P(-26, -9)[0] + 12}" y="${P(-26, -9)[1] - 2}">ditch</text><text x="14" y="${P(0, 30)[1]}">interior</text><text x="190" y="24">downhill</text><g stroke="#f2f1e9"><path d="M20 38V14M15 21l5-8 5 8"/></g><text x="17" y="50">N</text>
    ${VIEWPOINTS.map((v) => { const [x, y] = P(v.pos[0], v.pos[1]); return `<g role="button" tabindex="0" data-v="${v.id}" aria-label="Go to ${v.long}"><circle cx="${x}" cy="${y}" r="15" fill="transparent" stroke="none"/><circle cx="${x}" cy="${y}" r="5" fill="#242c26" stroke="#cfe0a8" stroke-width="2"/><text x="${x + 9}" y="${y + 13}">${v.label}</text></g>`; }).join('')}
    <g class="me"><path d="M0-9 5 6 0 3-5 6z" fill="#cfe0a8" stroke="#1d2614"/></g></svg>`;
    this.me = host.querySelector('.me')!; host.querySelectorAll<SVGGElement>('[data-v]').forEach((g) => { const f = () => go(g.dataset.v as ViewId); g.addEventListener('click', f); g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(); } }); });
    this.P = P;
  }
  private P: (x: number, z: number) => number[];
  update(x: number, z: number, yaw: number) { const [a, b] = this.P(x, z); this.me.setAttribute('transform', `translate(${a.toFixed(1)} ${b.toFixed(1)}) rotate(${(45 - (yaw * 180) / Math.PI).toFixed(0)})`); }
}
