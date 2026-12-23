export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
/** Radio-style segmented control with roving focus and arrow keys. */
export function segmented<T extends string>(host: HTMLElement, items: { id: T; label: string; title: string }[], pick: (id: T) => void) {
  const btn = items.map((q) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.id = q.id; b.textContent = q.label; b.title = q.title; b.setAttribute('aria-label', q.title); b.addEventListener('click', () => pick(q.id)); host.appendChild(b); return b; });
  host.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); const k = (btn.indexOf(document.activeElement as HTMLButtonElement) + d + btn.length) % btn.length; btn[k].focus(); pick(items[k].id); });
  return (id: T | null) => btn.forEach((b, k) => { const on = items[k].id === id; b.setAttribute('aria-checked', String(on)); b.tabIndex = on || (id === null && k === 0) ? 0 : -1; });
}
let timer = 0;
export function toast(msg: string, ms = 4200) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(timer); timer = window.setTimeout(() => { t.hidden = true; }, ms); }
export const store = { get(k: string) { try { return localStorage.getItem('oldbury.' + k); } catch { return null; } }, set(k: string, v: string) { try { localStorage.setItem('oldbury.' + k, v); } catch { /* private mode */ } } };
