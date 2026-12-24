import type { CameraController } from '../world/CameraController';

export interface InputHooks { tap(x: number, y: number, touch: boolean, double: boolean): void; hover(x: number, y: number): void; blocked(): boolean; key(k: string): boolean }

/** Mouse, touch, pen and keyboard. A drag looks around and can never select an object. */
export class InputManager {
  private keys = new Set<string>(); private drag: { id: number; x: number; y: number; sx: number; sy: number; far: boolean } | null = null; private last = 0;
  constructor(private el: HTMLElement, private cam: CameraController, private h: InputHooks) {
    el.addEventListener('pointerdown', (e) => { if (h.blocked() || this.drag) return; this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, far: false }; try { el.setPointerCapture(e.pointerId); } catch { /* synthetic event */ } });
    el.addEventListener('pointermove', (e) => {
      const d = this.drag; if (!d) { if (e.pointerType === 'mouse' && !h.blocked()) h.hover(e.clientX, e.clientY); return; } if (d.id !== e.pointerId) return;
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > (e.pointerType === 'mouse' ? 5 : 10)) d.far = true;
      if (d.far) { const k = (this.cam.camera.fov / 58) * (e.pointerType === 'mouse' ? 0.0029 : 0.0046); this.cam.look(-(e.clientX - d.x) * k, -(e.clientY - d.y) * k); el.classList.add('dragging'); }
      d.x = e.clientX; d.y = e.clientY;
    });
    const up = (e: PointerEvent, ok: boolean) => { const d = this.drag; if (!d || d.id !== e.pointerId) return; this.drag = null; el.classList.remove('dragging'); if (ok && !d.far) { const now = performance.now(), dbl = now - this.last < 350; this.last = dbl ? 0 : now; h.tap(e.clientX, e.clientY, e.pointerType !== 'mouse', dbl); } };
    el.addEventListener('pointerup', (e) => up(e, true)); el.addEventListener('pointercancel', (e) => up(e, false));
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return; if (e.key === 'Shift') cam.jog = true; const t = e.target as HTMLElement, k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (h.key(k)) { e.preventDefault(); return; } if (h.blocked() || /INPUT|SELECT|TEXTAREA/.test(t.tagName)) return;
      if (/^(Arrow|[wasdqerc]$)/.test(k)) { if (k.startsWith('Arrow') && t.closest?.('[role=radiogroup]')) return; this.keys.add(k); e.preventDefault(); this.apply(); }
    });
    window.addEventListener('keyup', (e) => { if (e.key === 'Shift') cam.jog = false; this.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key); this.apply(); });
    window.addEventListener('blur', () => { this.keys.clear(); this.apply(); });
  }
  stop() { this.keys.clear(); this.apply(); }
  private apply() { const k = (...a: string[]) => (a.some((q) => this.keys.has(q)) ? 1 : 0), m = this.cam.move; m.f = k('w', 'ArrowUp') - k('s', 'ArrowDown'); m.s = k('d') - k('a'); m.t = k('e', 'ArrowRight') - k('q', 'ArrowLeft'); m.u = k('r') - k('c'); }
}
