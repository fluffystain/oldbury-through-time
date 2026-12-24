/* A pretend headset for the automated tests: two eyes, two controllers, stepped by hand. Not a real device. */
(() => {
  const W = 640, H = 640, X = (window.__xr = { frames: [], ended: false, W, H });
  Object.defineProperty(window, 'XRWebGLBinding', { value: undefined, configurable: true });
  WebGL2RenderingContext.prototype.makeXRCompatible = async function () {};
  window.XRWebGLLayer = class {
    constructor(session, gl) {
      const before = gl.getParameter(gl.FRAMEBUFFER_BINDING), f = gl.createFramebuffer(), c = gl.createRenderbuffer(), d = gl.createRenderbuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.bindRenderbuffer(gl.RENDERBUFFER, c); gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, W * 2, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
      gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W * 2, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
      gl.bindRenderbuffer(gl.RENDERBUFFER, null); gl.bindFramebuffer(gl.FRAMEBUFFER, before);
      this.framebuffer = f; this.framebufferWidth = W * 2; this.framebufferHeight = H; X.gl = gl; X.fb = f;
    }
    getViewport(v) { return { x: v.eye === 'right' ? W : 0, y: 0, width: W, height: H }; }
  };
  const pose = (x, y, z, q = [0, 0, 0, 1]) => {
    const [a, b, c, w] = q, m = new Float32Array([1 - 2 * (b * b + c * c), 2 * (a * b + c * w), 2 * (a * c - b * w), 0, 2 * (a * b - c * w), 1 - 2 * (a * a + c * c), 2 * (b * c + a * w), 0, 2 * (a * c + b * w), 2 * (b * c - a * w), 1 - 2 * (a * a + b * b), 0, x, y, z, 1]);
    return { transform: { matrix: m, position: { x, y, z }, orientation: { x: a, y: b, z: c, w } } };
  };
  const n = 0.08, far = 6000, t = 1, proj = new Float32Array([1 / t, 0, 0, 0, 0, 1 / t, 0, 0, 0, 0, -(far + n) / (far - n), -1, 0, 0, -2 * far * n / (far - n), 0]);
  X.head = { p: [0, 1.6, 0], q: [0, 0, 0, 1] };
  const source = (hand) => ({ handedness: hand, targetRayMode: 'tracked-pointer', targetRaySpace: { p: [hand === 'left' ? -0.2 : 0.2, 1.2, -0.2], q: [-0.2, 0, 0, 0.98] }, gamepad: { axes: [0, 0, 0, 0], buttons: Array.from({ length: 6 }, () => ({ pressed: false, value: 0 })) } });
  class Session extends EventTarget {
    constructor() { super(); this.renderState = {}; this.inputSources = [source('left'), source('right')]; this.environmentBlendMode = 'opaque'; this.cbs = []; X.session = this; }
    updateRenderState(o) { Object.assign(this.renderState, o); }
    async requestReferenceSpace() { return {}; }
    requestAnimationFrame(cb) { this.cbs.push(cb); return this.cbs.length; }
    cancelAnimationFrame() {}
    async end() { X.ended = true; this.dispatchEvent(new Event('end')); }
  }
  X.frame = () => ({
    session: X.session,
    getViewerPose() { const [x, y, z] = X.head.p, q = X.head.q; return { ...pose(x, y, z, q), views: ['left', 'right'].map((eye, k) => ({ eye, projectionMatrix: proj, ...pose(x + (k ? 0.032 : -0.032), y, z, q) })) }; },
    getPose(space) { return pose(...space.p, space.q); },
  });
  let now = 0;
  X.step = (count = 1) => { for (let k = 0; k < count; k++) { now += 1000 / 72; const c = X.session.cbs.splice(0); c.forEach((f) => f(now, X.frame())); } };
  /** point the right controller at a spot in room coordinates and pull the trigger */
  X.click = (target) => {
    const src = X.session.inputSources[1], o = src.targetRaySpace.p, d = target.map((v, k) => v - o[k]), l = Math.hypot(...d); d.forEach((_, k) => (d[k] /= l));
    const w = 1 - d[2], q = [d[1], -d[0], 0, w], m = Math.hypot(...q) || 1; src.targetRaySpace.q = q.map((v) => v / m);
    X.step(1); const e = new Event('select'); e.inputSource = src; e.frame = X.frame(); X.session.dispatchEvent(e); X.step(1);
  };
  /** the two eye images, as a PNG data URL */
  X.shot = () => {
    const gl = X.gl, px = new Uint8Array(W * 2 * H * 4), before = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, X.fb); gl.readPixels(0, 0, W * 2, H, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, before);
    const cv = document.createElement('canvas'); cv.width = W * 2; cv.height = H; const g = cv.getContext('2d'), im = g.createImageData(W * 2, H); for (let y = 0; y < H; y++) im.data.set(px.subarray((H - 1 - y) * W * 8, (H - y) * W * 8), y * W * 8); for (let k = 3; k < im.data.length; k += 4) im.data[k] = 255; g.putImageData(im, 0, 0); return cv.toDataURL('image/png');
  };
  Object.defineProperty(navigator, 'xr', { configurable: true, value: { isSessionSupported: async (m) => m === 'immersive-vr', requestSession: async () => new Session() } });
})();
