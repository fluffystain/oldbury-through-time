import * as THREE from 'three';
import eraData from './data/eras.json';
import evidence from './data/evidence.json';
import terrainMeta from './data/terrain.json';
import { Artifact, ARTIFACTS, HotspotManager, standing } from './interaction/HotspotManager';
import { InputManager } from './interaction/InputManager';
import { Inspector } from './interaction/Inspector';
import { Ambience } from './ui/Ambience';
import { $, segmented, store, toast } from './ui/dom';
import { placeList, SiteMap } from './ui/SiteMap';
import { Place, toSite, toWorld } from './fort/geo';
import { loadArchive, Photo } from './people/archive';
import { animateTeam, loadTeam, portrait, TEAM, TEAM_VIEW } from './people/team';
import { EraId, ERA_IDS, Heightmap } from './world/Terrain';
import { Quality, QUALITY } from './world/Vegetation';
import { nearestView, ViewId, VIEWPOINTS } from './world/ViewpointManager';
import { isHeadset, pause, World } from './world/World';
import { VrMode } from './xr/VrMode';

declare const __HAS_PRIVATE__: boolean;
/** the two likenesses and the owner's pictures are only in copies built with public/private/ present */
const HAS_PRIVATE = typeof __HAS_PRIVATE__ !== 'undefined' && __HAS_PRIVATE__;
type EraInfo = (typeof eraData)[number];
const info = (id: EraId): EraInfo => eraData.find((e) => e.id === id)!, cls = evidence.classes, icon = (k: string) => cls.find((c) => c.key === k)!.icon;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const canvas = $<HTMLCanvasElement>('view'), ghost = $<HTMLCanvasElement>('ghost');
const osCalm = matchMedia('(prefers-reduced-motion: reduce)');
const state = { era: 'present' as EraId, view: 'exterior' as ViewId | null, selected: null as string | null, evidence: false, timber: true, look: false, hidden: false, calm: osCalm.matches, quality: 'high' as Quality['name'], busy: false };

function chooseQuality(): Quality {
  const s = store.get('quality'); if (s === 'low' || s === 'medium' || s === 'high') return QUALITY[s];
  if (isHeadset()) return QUALITY.low; // two eyes at 72 frames a second
  const mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 8, coarse = matchMedia('(pointer: coarse)').matches; return mem <= 3 ? QUALITY.low : coarse || Math.min(screen.width, screen.height) < 700 ? QUALITY.medium : QUALITY.high;
}
/** Everything in the experience as plain text, for browsers without WebGL 2. */
function fallback(why: string) {
  $('load').hidden = true; const f = $('fallback'); f.hidden = false; for (const id of ['card', 'tools', 'dock', 'stick', 'markers', 'move']) $(id).hidden = true;
  f.innerHTML = `<h1>Oldbury Through Time</h1><p>${esc(why)} Here is the same information as text.</p>` + eraData.map((e) => `<section><h2>${esc(e.label)}</h2><p>${esc(e.date)}</p><p>${esc(e.summary)}</p><p><b>Not known:</b> ${esc(e.unknown)}</p>${ARTIFACTS.filter((a) => a.era === e.id).map((a) => `<p><b>${esc(a.title)}</b> (${esc(a.kind)}). ${esc(a.description)} <b>Not known:</b> ${esc(a.unknown)} ${a.sources.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a>`).join(', ')}</p>`).join('')}</section>`).join('');
}
async function loadDem(base: string): Promise<Heightmap | null> {
  const m = terrainMeta as unknown as { source: string; heightmap: null | { file: string; nx: number; nz: number; x0: number; z0: number; step: number } };
  if (m.source !== 'dem' || !m.heightmap) return null;
  try { const r = await fetch(base + m.heightmap.file); if (!r.ok) throw new Error(String(r.status)); const h = new Float32Array(await r.arrayBuffer()); if (h.length !== m.heightmap.nx * m.heightmap.nz) throw new Error('size mismatch'); return { ...m.heightmap, h }; }
  catch (e) { console.warn('Surveyed terrain could not be read; using the illustrative surface.', e); toast('The surveyed terrain file could not be read. Showing the illustrative ground.'); return null; }
}

async function start() {
  const probe = document.createElement('canvas').getContext('webgl2'); if (!probe) return fallback('This browser cannot show the 3D view because WebGL 2 is unavailable.'); probe.getExtension('WEBGL_lose_context')?.loseContext();
  const q = chooseQuality(); state.quality = q.name; const w = new World(canvas, q), base = import.meta.env.BASE_URL, bar = $<HTMLProgressElement>('loadBar');
  const h = location.hash.slice(1), hv = VIEWPOINTS.find((v) => h.endsWith('-' + v.id)), he = ERA_IDS.find((e) => h === e || (hv && h === `${e}-${hv.id}`)); if (he) state.era = he; if (hv) state.view = hv.id;
  const missing = await w.init(base, await loadDem(base), q.name === 'high' ? 5 : q.name === 'medium' ? 3 : 2, state.era, (f, m) => { bar.value = f; $('loadMsg').textContent = m; });
  if (missing.length) toast('Some surface textures did not load, so plain colours are shown instead.');
  const cam = w.walker, sound = new Ambience(), insp = new Inspector(w, $('stage'));
  let lastFocus: HTMLElement | null = null;

  const setTxt = (id: string, t: string) => { $(id).textContent = t; };
  const closePanels = (keep?: string) => { for (const [b, p] of PANELS) if (p !== keep) { $(p).hidden = true; $(b).setAttribute('aria-expanded', 'false'); } document.body.classList.toggle('sheet', PANELS.some(([, p]) => !$(p).hidden)); };
  const PANELS: [string, string][] = [['bList', 'list'], ['bMap', 'map'], ['bSettings', 'settings']];

  // pictures hidden round the 1984 dig
  const found = new Set<string>((store.get('found') ?? '').split(',').filter(Boolean));
  const find = (id: string) => { if (found.has(id)) return; found.add(id); store.set('found', [...found].join(',')); const n = ARTIFACTS.filter((a) => a.archive).length; toast(found.size >= n ? `All ${n} pictures found.` : `Picture ${found.size} of ${n} found.`); context(); };

  const open = (a: Artifact) => {
    lastFocus = document.activeElement as HTMLElement; state.selected = a.id; closePanels(); insp.show(a, state.calm); input.stop(); const c = cls.find((k) => k.key === a.evidenceClass)!;
    const person = a.model === 'person', src = a.sources.length ? a.sources.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a>`).join('') : 'Supplied by the owner of this project';
    $('iBody').innerHTML = `<h2 id="iTitle">${esc(a.title)}</h2><p class="when">Shown in: ${esc(info(a.era).label)}<br>Date: ${esc(a.date)}</p><p class="cls k${c.id}">${c.icon} ${esc(a.kind)}</p>${standing(a) ? `<p><b>${standing(a)}</b></p>` : ''}${a.image ? `<p><a href="${esc(a.image)}" target="_blank" rel="noopener">Open the picture full size</a></p>` : ''}<p>${esc(a.description)}</p><dl>${a.confidence ? `<dt>Confidence</dt><dd>${esc(a.confidence)}</dd>` : ''}<dt>Not known</dt><dd>${esc(a.unknown)}</dd><dt>Material</dt><dd>${esc(a.material)}</dd>${a.archive || person ? '' : `<dt>Size</dt><dd>${esc(a.size)}</dd><dt>Placing</dt><dd>Illustrative. This is not a findspot.</dd>`}<dt>Sources</dt><dd>${src}</dd></dl>`;
    if (a.archive) find(a.id);
    document.body.classList.add('inspecting'); $('inspect').hidden = false; $('markers').hidden = true; closePanels(); document.querySelector('#inspect article')!.scrollTop = 0; $('iClose').focus();
  };
  const close = () => { if (!insp.open) return; insp.clear(); state.selected = null; document.body.classList.remove('inspecting'); $('inspect').hidden = true; $('markers').hidden = false; (lastFocus && lastFocus.isConnected && !lastFocus.hidden ? lastFocus : canvas).focus(); };
  const hot = new HotspotManager(w, $('markers'), open, icon);

  const list = () => {
    const seen = new Set(hot.visible().map((a) => a.id)), L = ARTIFACTS.filter((a) => a.era === state.era && (!a.archive || found.has(a.id))).sort((a, b) => +seen.has(b.id) - +seen.has(a.id)), foc = (document.activeElement as HTMLElement)?.dataset?.id;
    $('list').querySelector('ul')!.innerHTML = L.map((a) => `<li><button type="button" class="${a.evidenceClass}" data-id="${a.id}"><i aria-hidden="true">${icon(a.evidenceClass)}</i>${esc(a.title)}<small>${seen.has(a.id) ? 'In view' : ''}</small></button></li>`).join('') + (state.era === '1984' && ARTIFACTS.some((a) => a.archive && !found.has(a.id)) ? `<li><p class="fine">Some pictures are hidden round the dig. ${found.size} found so far.</p></li>` : '');
    $('list').querySelectorAll('button').forEach((b) => { b.addEventListener('click', () => open(ARTIFACTS.find((a) => a.id === b.dataset.id)!)); if (foc === b.dataset.id) b.focus(); });
  };
  let inVr = false;
  const snapshot = () => { if (state.calm || inVr) return; w.render(clock, true); const g = ghost.getContext('2d')!; ghost.width = Math.round(innerWidth); ghost.height = Math.round(innerHeight); g.drawImage(canvas, 0, 0, ghost.width, ghost.height); ghost.classList.remove('go'); ghost.style.opacity = '1'; };
  const fade = () => requestAnimationFrame(() => requestAnimationFrame(() => { ghost.classList.add('go'); ghost.style.opacity = '0'; }));
  const looks = () => { w.m.shared.uMono.value = state.look && state.era === '1938' ? 1 : 0; w.m.shared.uFilm.value = state.look && state.era === '1984' ? 1 : 0; };
  const hash = () => { try { history.replaceState(null, '', `#${state.era}${state.view ? '-' + state.view : ''}`); } catch { /* sandboxed */ } };

  const context = () => {
    const c = $('context'); c.innerHTML = ''; const add = (label: string, on: boolean | null, f: (b: HTMLButtonElement) => void) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (on !== null) b.setAttribute('aria-pressed', String(on)); f(b); c.appendChild(b); };
    if (state.era === 'iron-age') add('See the living interpretation', null, (b) => { b.id = 'cLiving'; b.onclick = () => void setEra('living'); });
    if (state.era === 'living') {
      add('Compare with evidence-led Iron Age', null, (b) => { b.id = 'cEvidence'; b.onclick = () => void setEra('iron-age'); });
      add('Hide people and animals', state.hidden, (b) => { b.id = 'cHide'; b.onclick = () => setHidden(!state.hidden); });
    }
    if (state.era === '1984') {
      if (HAS_PRIVATE) add('1984 excavation team', null, (b) => { b.id = 'cTeam'; b.onclick = () => visit(places().find((p) => p.id === 'dig-1984')!); });
      const n = ARTIFACTS.filter((a) => a.archive).length; if (n) add(`Pictures found: ${found.size} of ${n}`, null, (b) => { b.id = 'cFound'; b.onclick = () => $('bList').click(); });
      if (!HAS_PRIVATE) add('Team and pictures not in this copy', null, (b) => { b.id = 'cMissing'; b.onclick = () => toast('The two excavators and the archive pictures are kept out of the public copy until their owner agrees to publish them.', 8000); });
    }
    if (state.era === 'iron-age') add('Guessed timber', state.timber, (b) => { b.id = 'cTimber'; b.onclick = () => setTimber(!state.timber); });
    if (state.era === '1938' || state.era === '1984') add(state.era === '1938' ? 'Black and white' : '1980s film', state.look, (b) => { b.id = 'cLook'; b.onclick = () => setLook(!state.look); });
    if (state.era !== 'present') add('Hold to see today', null, (b) => {
      b.id = 'cCompare'; const on = async (e: Event) => { if (e.type === 'keydown' && !['Enter', ' '].includes((e as KeyboardEvent).key)) return; if ((e as KeyboardEvent).repeat || peek) return; e.preventDefault(); peek = true; b.classList.add('held'); await pause(); if (!peek) return; w.show('present'); w.bake(); w.m.shared.uMono.value = w.m.shared.uFilm.value = 0; hot.spots.forEach((s) => { s.el.hidden = true; }); };
      const off = () => { if (!peek) return; peek = false; b.classList.remove('held'); w.show(state.era); w.bake(); looks(); }; b.addEventListener('pointerdown', on); b.addEventListener('keydown', on); for (const k of ['pointerup', 'pointerleave', 'pointercancel', 'keyup', 'blur']) b.addEventListener(k, off); b.addEventListener('contextmenu', (e) => e.preventDefault());
    });
  };
  let peek = false;
  const setHidden = (on: boolean) => { state.hidden = on; const e = w.current; if (e.life) { e.life.life.visible = !on; w.bake(); } hot.setHidden(on && state.era === 'living' ? (a) => a.model.startsWith('beast-') || a.id === 'living-community' : null); context(); hot.update(true); };
  const places = () => placeList(state.era, toWorld(TEAM[0].x + 0.65, TEAM[0].z), toWorld(-3, 45));

  // ---- the parts of an era that arrive after it: people, prints, animals to follow
  let loading: { e: typeof w.current; p: Promise<void> } | null = null; const custom = insp.custom;
  const peopleItems: Artifact[] = TEAM.map((t) => ({ id: t.id, era: '1984', title: t.title, date: '1984 excavation (staged)', evidenceClass: 'reconstruction', kind: 'Photo-based interpretive reconstruction', description: t.desc, material: '3D figure made from images supplied by the owner of this project', unknown: 'Name, role and what this person did on a given day are not stated here. The position and movements are staged.', sources: [], model: 'person', position: [t.x, t.z, 0.8], radius: 0.6, views: [], size: 'Life size', placedInScene: false, rotation: 0, confidence: 'Likeness approximate; poses and placing illustrative' }));
  const dress = (e: typeof w.current) => {
    if (state.era === 'living' && e.life) {
      e.life.life.visible = !state.hidden;
      for (const a of ARTIFACTS) if (a.model.startsWith('beast-')) { const who = e.life.herd[a.model]; if (who) hot.add(a, () => new THREE.Vector3(who.group.position.x, who.group.position.y + a.position[2], who.group.position.z)); }
      if (state.hidden) hot.setHidden((a) => a.model.startsWith('beast-') || a.id === 'living-community');
    }
    if (state.era === '1984' && e.team) for (const m of e.team) { const a = peopleItems.find((p) => p.id === m.def.id)!; hot.add(a, () => m.rig.at.head.clone().setY(m.rig.at.head.y + 0.3).applyEuler(m.root.rotation).add(m.root.position)); custom.set(a.id, () => portrait(m)); }
  };
  /** the excavators and pictures load only when 1984 is first opened */
  const fetchPrivate = () => {
    const e = w.current; if (!HAS_PRIVATE || e.id !== '1984' || e.team) return null;
    if (loading?.e === e) return loading.p; // a load for a scene that has since been rebuilt must not block this one
    const p = (async () => {
      try {
        const meta = await fetch(`${base}private/manifest.json`).then((r) => r.json()) as { photos: Photo[] };
        const [team, arch] = await Promise.all([loadTeam(base, w.m, e.group, e.terrain), loadArchive(base, meta.photos, w.m, e.group, e.terrain)]);
        e.team = team; for (const a of [...peopleItems, ...arch.items]) if (!ARTIFACTS.some((q) => q.id === a.id)) ARTIFACTS.push(a);
        arch.inspect.forEach((f, id) => custom.set(id, f));
        if (w.current === e && state.era === '1984') { animateTeam(e.team, clock, cam.eye, 9); hot.setEra(e); dress(e); w.bake(); context(); hot.update(true); list(); }
      } catch (err) { console.warn('The 1984 team or pictures could not be loaded.', err); toast('The 1984 figures and pictures could not be loaded.'); }
      finally { if (loading?.e === e) loading = null; }
    })();
    loading = { e, p }; return p;
  };
  const visit = (p: Place) => {
    close(); closePanels(); snapshot(); state.view = null; viewSeg(null); setFly(false);
    if (p.id === 'dig-1984') cam.travel(TEAM_VIEW.pos[0], TEAM_VIEW.pos[1], TEAM_VIEW.look[0], TEAM_VIEW.look[1]);
    else if (p.id === 'settlement') cam.travel(1.5, 31, -7, 48);
    else cam.travel(...toSite(...p.at), ...toSite(...p.look));
    if (p.id === 'dig-1984') cam.pitch = -0.42;
    cam.sync(); w.refresh(true); w.bake(); hot.update(true); list(); fade(); hash();
  };
  const setFly = (on: boolean) => { if (on === cam.fly) return; cam.setFly(on); $('bFly').setAttribute('aria-pressed', String(on)); $('bUp').hidden = $('bDown').hidden = !on; hot.update(true); };
  const setTimber = (on: boolean) => { state.timber = on; $<HTMLInputElement>('sTimber').checked = on; w.setTimber(on); hot.update(true); context(); list(); };
  const setLook = (on: boolean) => { state.look = on; $<HTMLInputElement>('sLook').checked = on; looks(); context(); };
  const setEvidence = (on: boolean) => { state.evidence = on; $('bEvidence').setAttribute('aria-pressed', String(on)); $('legend').hidden = !on; };
  const describe = () => { const e = info(state.era); setTxt('eraName', e.label); $('eraName').classList.toggle('long', e.label.length > 24); setTxt('eraDate', e.date); setTxt('eraConf', e.confidence); setTxt('eraSummary', e.summary); setTxt('eraUnknown', e.unknown); document.title = `${e.label} – Oldbury Through Time`; };
  const eraSeg = segmented($('eras'), ERA_IDS.map((id) => ({ id, label: info(id).short, title: info(id).label })), (id) => void setEra(id));
  const viewSeg = segmented($('views'), VIEWPOINTS.map((v) => ({ id: v.id, label: v.label, title: v.long })), (id) => setView(id));

  let queued: EraId | null = null;
  async function setEra(id: EraId) {
    if (id === state.era) return; if (state.busy) { queued = id; eraSeg(id); return; } close(); state.busy = true; eraSeg(id); const cold = !w.eras.has(id); peek = false;
    snapshot(); if (cold) { toast(`Building ${info(id).label}`, 20000); await pause(); await pause(); }
    state.era = id; const e = w.show(id), m = cam.setEra(e); hot.setHidden(null); hot.setEra(e); if (e.team) animateTeam(e.team, clock, cam.eye, 9); dress(e); w.bake(); map.setEra(id); void fetchPrivate(); looks(); describe(); context(); sound.era = id; if (!inVr) w.render(clock, !state.calm); hot.update(true); list(); fade(); hash(); $('toast').hidden = true;
    if (m > 0.05) toast(`Moved ${m.toFixed(1)} m: your spot is inside a trench, wall or tree in this period.`); state.busy = false; const n = queued; queued = null; if (n && n !== id) await setEra(n);
  }
  function setView(id: ViewId) { close(); snapshot(); setFly(false); state.view = id; viewSeg(id); cam.goTo(id); w.refresh(false); w.bake(); hot.update(true); list(); fade(); hash(); }

  const input = new InputManager(canvas, cam, {
    tap: (x, y, touch, dbl) => { const s = hot.at(x, y); if (s) return open(s.a); if (PANELS.some(([, p]) => !$(p).hidden)) { closePanels(); if (touch) return; } if (touch || dbl) { const g = hot.ground(x, y); if (g && !cam.fly) cam.walkTo(...g); } },
    hover: (x, y) => canvas.classList.toggle('over', hot.setHover(x, y)), blocked: () => !!insp.open || $<HTMLDialogElement>('help').open,
    key: (k) => { if ($<HTMLDialogElement>('help').open) return false; if (k === 'Escape') { if (insp.open) close(); else closePanels(); return true; } if (insp.open) return false; const t = document.activeElement?.tagName; if (t === 'SELECT' || t === 'INPUT') return false; if (k === 'f') { setFly(!cam.fly); return true; } const n = '123456'.indexOf(k), v = '890'.indexOf(k); if (n >= 0) { void setEra(ERA_IDS[n]); return true; } if (v >= 0) { setView(VIEWPOINTS[v].id); return true; } if (k === 'v') { setEvidence(!state.evidence); return true; } return false; },
  });
  // keep focus inside the inspector while it is open
  $('inspect').addEventListener('keydown', (e) => { if (e.key !== 'Tab') return; const f = [...$('inspect').querySelectorAll<HTMLElement>('button,a,[tabindex="0"]')], a = f.indexOf(document.activeElement as HTMLElement), n = (a + (e.shiftKey ? -1 : 1) + f.length) % f.length; e.preventDefault(); f[n].focus(); });
  $('iClose').onclick = close; $('bEvidence').onclick = () => setEvidence(!state.evidence); $('bSound').onclick = () => $('bSound').setAttribute('aria-pressed', String(sound.toggle()));
  for (const [b, p] of PANELS) $(b).onclick = () => { const on = $(p).hidden; closePanels(p); $(p).hidden = !on; $(b).setAttribute('aria-expanded', String(!!on)); document.body.classList.toggle('sheet', !!on); if (p === 'list') list(); };
  $('cardMore').onclick = () => { const b = $('cardBody'); b.hidden = !b.hidden; $('cardMore').setAttribute('aria-expanded', String(!b.hidden)); };
  $<HTMLInputElement>('sTimber').onchange = (e) => setTimber((e.target as HTMLInputElement).checked); $<HTMLInputElement>('sLook').onchange = (e) => setLook((e.target as HTMLInputElement).checked);
  const calm = (on: boolean) => { state.calm = on; $<HTMLInputElement>('sMotion').checked = on; document.body.classList.toggle('calm', on); }; calm(state.calm || store.get('calm') === '1'); $<HTMLInputElement>('sMotion').onchange = (e) => { calm((e.target as HTMLInputElement).checked); store.set('calm', state.calm ? '1' : '0'); }; osCalm.addEventListener('change', (e) => calm(e.matches));
  const sq = $<HTMLSelectElement>('sQuality'); sq.value = store.get('quality') ?? 'auto'; sq.onchange = () => { store.set('quality', sq.value); location.reload(); };
  $('sReset').onclick = () => { closePanels(); setView(state.view ?? 'exterior'); }; $('sHelp').onclick = () => { closePanels(); $<HTMLDialogElement>('help').showModal(); };
  const src = new Map(ARTIFACTS.flatMap((a) => a.sources).map((s) => [s.url, s.label])); $('helpSources').innerHTML = [...src].map(([u, l]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(l)}</a></li>`).join('');
  $('legend').innerHTML = cls.map((c) => `<div><i class="k${c.id}" style="font-style:normal">${c.icon}</i><p><b>${c.label}</b> <span>${esc(c.text)}</span></p></div>`).join('') + '<p class="fine">Untinted ground and trees are scene-setting.</p>';
  const map = new SiteMap($('mapbox'), places, visit, (X, Z) => { const [x, z] = toSite(X, Z); if (cam.fly) { cam.x = x; cam.z = z; cam.sync(); } else visit({ id: 'point', label: 'Chosen point', at: [X, Z], look: [X, Z - 20], note: '' }); });
  $('bFly').onclick = () => setFly(!cam.fly); $('bJog').onclick = () => { cam.jog = !cam.jog; $('bJog').setAttribute('aria-pressed', String(cam.jog)); };
  for (const [id, dir] of [['bUp', 1], ['bDown', -1]] as const) { const b = $(id); b.addEventListener('pointerdown', (e) => { e.preventDefault(); cam.move.u = dir; }); for (const k of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) b.addEventListener(k, () => { cam.move.u = 0; }); b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cam.move.u = dir; } }); b.addEventListener('keyup', () => { cam.move.u = 0; }); }

  const stick = $('stick'), knob = stick.firstElementChild as HTMLElement; let sid = -1; const sm = (e: PointerEvent) => { const r = stick.getBoundingClientRect(); let x = (e.clientX - r.left - 52) / 42, y = (e.clientY - r.top - 52) / 42; const l = Math.max(1, Math.hypot(x, y)); x /= l; y /= l; knob.style.transform = `translate(${x * 30}px,${y * 30}px)`; cam.move.f = Math.abs(y) > 0.18 ? -y : 0; cam.move.s = Math.abs(x) > 0.3 ? x * 0.8 : 0; };
  stick.addEventListener('pointerdown', (e) => { sid = e.pointerId; try { stick.setPointerCapture(sid); } catch { /* synthetic */ } sm(e); }); stick.addEventListener('pointermove', (e) => { if (e.pointerId === sid) sm(e); }); for (const k of ['pointerup', 'pointercancel'] as const) stick.addEventListener(k, () => { sid = -1; cam.move.f = cam.move.s = 0; knob.style.transform = ''; });

  let clock = 0, prev = performance.now(), running = true, tick = 0;
  cam.goTo(state.view ?? 'exterior'); w.refresh(true); hot.setEra(w.current); dress(w.current); w.bake(); map.setEra(state.era); void fetchPrivate(); eraSeg(state.era); viewSeg(state.view); describe(); context(); sound.era = state.era;
  addEventListener('resize', () => { w.resize(); hot.update(true); });
  // people and animals move only in their own period, and hold still when motion is reduced
  let still = 0;
  const live = () => { const e = w.current; if (!state.calm) still = clock; if (peek) return; if (e.id === '1984' && e.team) animateTeam(e.team, still, cam.eye, 9); if (e.life && e.life.life.visible) e.life.animate(still, cam.x, cam.z); };
  const frame = (dt: number) => {
    clock += dt; const s = w.m.shared, t = state.evidence ? 1 : 0; s.uEvidence.value = state.calm ? t : s.uEvidence.value + (t - s.uEvidence.value) * Math.min(1, dt * 7);
    if (insp.open) { insp.render(dt); return; }
    w.follow(dt); live();
    if (cam.update(dt, state.calm)) { const n = nearestView(cam.x, cam.z), v = n.d < 1.2 ? n.id : null; if (v !== state.view) { state.view = v; viewSeg(v); } }
    w.render(clock, !state.calm); if (!peek && hot.update() && !$('list').hidden) list(); if (!$('map').hidden) map.update(cam.x, cam.z, cam.yaw); sound.update(clock, cam.moved);
    if (++tick % 40 === 0 && !$('settings').hidden) setTxt('sInfo', `${w.fps.toFixed(0)} frames a second · ${q.name} detail · ${(w.renderer.info.render.triangles / 1e6).toFixed(2)} M triangles · ${THREE.REVISION === 'stand-in' ? 'built-in fallback renderer' : 'Three.js r' + THREE.REVISION}`);
  };
  const loop = (now: number) => { if (!running || inVr) return; const dt = Math.min(0.1, (now - prev) / 1000); w.pace((now - prev) / 1000); prev = now; frame(dt); requestAnimationFrame(loop); };
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); running = false; toast('The graphics card dropped the scene. Reload the page to carry on.', 60000); });
  frame(0.016); if ((w.renderer.info as { programs?: { diagnostics?: { runnable: boolean } }[] | null }).programs?.some((p) => p.diagnostics && !p.diagnostics.runnable)) throw new Error('A shader did not compile on this device.');
  hot.update(true); list(); bar.value = 1; $('load').classList.add('done'); setTimeout(() => { $('load').hidden = true; }, 700); requestAnimationFrame(loop);
  if (matchMedia('(pointer: coarse)').matches && !store.get('seen')) { toast('Drag to look. Use the thumb pad or tap the ground to walk.', 6000); store.set('seen', '1'); }
  void VrMode.offer($('bVr'), w, () => ((window as unknown as { __vr?: VrMode }).__vr = new VrMode(w, hot, { // __vr: for the tests
    era: () => state.era, setEra, setView, evidence: () => state.evidence, setEvidence, timber: () => state.timber, setTimber,
    object: (a) => insp.build(a), places,
    begin: () => { close(); closePanels(); setFly(false); input.stop(); peek = false; inVr = true; running = false; },
    end: () => { inVr = false; hot.update(true); list(); prev = performance.now(); if (!running) { running = true; requestAnimationFrame(loop); } },
    frame: (dt) => {
      clock += dt; w.m.shared.uEvidence.value = state.evidence ? 1 : 0;
      const n = nearestView(w.walker.x, w.walker.z), v = n.d < 1.2 ? n.id : null; if (v !== state.view) { state.view = v; viewSeg(v); }
      w.follow(dt); live(); w.render(clock, !state.calm); sound.update(clock, cam.moved);
    },
  })));
  // hooks for the automated acceptance tests
  Object.assign(window, { __oldbury: { state, world: w, cam, hot, insp, setEra, setView, visit, places, setFly, map, ready: () => loading?.p ?? Promise.resolve(), hasPrivate: HAS_PRIVATE, open: (id: string) => open(ARTIFACTS.find((a) => a.id === id)!), close, pose: () => cam.pose(), stop: () => { running = false; }, frame, resume: () => { running = true; prev = performance.now(); requestAnimationFrame(loop); }, artifacts: ARTIFACTS } });
}
start().catch((e) => {
  // preview build only: retry once with the small built-in renderer
  const g = globalThis as { __oldburyRetry?: () => boolean }; if (THREE.REVISION !== 'stand-in' && g.__oldburyRetry?.()) return; console.error(e); fallback('Something went wrong while starting the 3D view.'); });
