"""Generate every surface texture used by the app (original, procedural, seeded).
Run: python3 tools/generate_textures.py   -> public/assets/common/
Each surface = <name>_c.webp (sRGB colour) + <name>_n.jpg (R,G = normal xy, B = height). All tile."""
import os, numpy as np, cv2
from PIL import Image
N = 1024
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'assets', 'common')
R = np.random.default_rng(1938)
fx = np.fft.fftfreq(N)[None, :] * N; fy = np.fft.fftfreq(N)[:, None] * N

def noise(beta=1.6, lo=1, hi=400, sx=1., sy=1.):
    """periodic noise: spectrum f^-beta between lo and hi cycles per tile, stretched by sx, sy"""
    f = np.sqrt((fx * sx) ** 2 + (fy * sy) ** 2); f[0, 0] = 1
    a = f ** -beta * (f >= lo) * (f <= hi)
    n = np.fft.ifft2(np.fft.fft2(R.standard_normal((N, N))) * a).real
    return ((n - n.mean()) / n.std()).astype(np.float32)

def mix(a, b, t): return a + (b - a) * t[..., None]
def s(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def col(*c): return np.array(c, np.float32)[None, None] / 255

def save(name, rgb, h, strength):
    h = h.astype(np.float32)
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    l = np.sqrt(gx * gx + gy * gy + 1); hh = (h - h.min()) / (np.ptp(h) + 1e-6)
    n = np.dstack([-gx / l * .5 + .5, gy / l * .5 + .5, hh])
    Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/{name}_c.webp', quality=84, method=5)
    Image.fromarray((np.clip(n, 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/{name}_n.jpg', quality=76, subsampling=0)

def wrapped(x, y, r):
    for ox in (-N, 0, N):
        for oy in (-N, 0, N):
            if -r < x + ox < N + r and -r < y + oy < N + r: yield x + ox, y + oy

def soil():
    b = noise(1.3, 1, 300); f = noise(.5, 60, 500); d = noise(1.9, 2, 40)
    h = b * .35 + f * .16 + d * .4
    c = mix(col(112, 88, 60) * np.ones((N, N, 1)), col(158, 130, 92), s(b * .6 + f * .4, -1.3, 1.6))
    c = mix(c, col(84, 64, 44), s(d, .5, 2.2) * .6)
    img = (c * 255).astype(np.uint8).copy(); hh = h.copy()
    for _ in range(1500):                                   # grit and ironstone pebbles
        x, y = R.integers(0, N, 2); r = int(1.5 + R.pareto(2.6) * 3); r = min(r, 17)
        k = R.uniform(.7, 1.25); base = np.array([[150, 126, 94], [128, 92, 60], [168, 152, 124]][R.integers(3)]) * k
        ang = R.uniform(0, 180); ax = (r, max(1, int(r * R.uniform(.55, .95))))
        for X, Y in wrapped(int(x), int(y), 20):
            cv2.ellipse(img, (X + 1, Y + 2), ax, ang, 0, 360, (58, 44, 30), -1, cv2.LINE_AA)
            cv2.ellipse(img, (X, Y), ax, ang, 0, 360, tuple(np.clip(base, 0, 255).tolist()), -1, cv2.LINE_AA)
            if r > 4: cv2.ellipse(img, (X - r // 4, Y - r // 4), (ax[0] // 2, max(1, ax[1] // 2)), ang, 0, 360, tuple(np.clip(base * 1.12, 0, 255).tolist()), -1, cv2.LINE_AA)
            m = np.zeros((N, N), np.uint8) if r > 5 else None
            if m is not None:
                cv2.ellipse(m, (X, Y), ax, ang, 0, 360, 255, -1); hh = np.where(m > 0, hh * .3 + 1.0 + r * .04, hh)
    c = img.astype(np.float32) / 255 * (1 + noise(.3, 100, 500)[..., None] * .07)
    save('soil', c, cv2.GaussianBlur(hh, (3, 3), .8, borderType=cv2.BORDER_WRAP) if False else hh, 1.1)

def grass():
    img = np.full((N, N, 3), (58, 54, 32), np.uint8); h = np.zeros((N, N), np.float32)
    patch = noise(1.8, 1, 12)
    for i in range(46000):
        t = i / 46000; x, y = R.uniform(0, N, 2); a = R.uniform(0, 2 * np.pi); L = R.uniform(14, 46)
        p = patch[int(y), int(x)]; dry = R.random() < .26 + .13 * p
        base = np.array([168, 150, 98]) if dry else np.array([92, 108, 46]) + R.uniform(-1, 1) * np.array([22, 14, 10])
        c = base * (.38 + .72 * t) * R.uniform(.8, 1.18); bend = R.uniform(-.7, .7)
        pts = [(x, y)]
        for k in range(3):
            aa = a + bend * k / 2; pts.append((pts[-1][0] + np.cos(aa) * L / 3, pts[-1][1] + np.sin(aa) * L / 3))
        P = np.array(pts)
        for X, Y in wrapped(x, y, 50):
            q = np.round((P + [X - x, Y - y]) * 8).astype(np.int32)
            cv2.polylines(img, [q], False, tuple(np.clip(c, 0, 255).tolist()), 1 + (i % 3 == 0), cv2.LINE_AA, 3)
            cv2.polylines(h, [q], False, float(t + R.random() * .2), 1, cv2.LINE_8, 3)
    c = img.astype(np.float32) / 255 * (1 + patch[..., None] * .05)
    save('grass', c, h * 2.2, .9)

def leafpoly(L, kind):
    u = np.linspace(0, 1, 22); w = np.sin(np.pi * u ** .82) ** .85 * L * (.2 if kind else .25)
    if kind == 0: w = w * (1 + .3 * np.sin(u * np.pi * 9))          # lobed (oak)
    top = np.stack([u * L - L / 2, w], 1); return np.concatenate([top, (top * [1, -1])[::-1]])

def litter():
    soilish = noise(1.5, 2, 200); c0 = mix(col(66, 48, 32) * np.ones((N, N, 1)), col(92, 68, 45), s(soilish, -1, 1.5))
    img = (c0 * 255).astype(np.uint8).copy(); h = soilish * .1
    pal = np.array([[128, 82, 46], [152, 100, 54], [106, 66, 40], [170, 122, 70], [92, 62, 42], [140, 74, 38], [178, 140, 84]])
    n = 3400
    for i in range(n):
        t = i / n; x, y = R.uniform(0, N, 2); L = R.uniform(34, 74); kind = int(R.random() < .6)
        a = R.uniform(0, 2 * np.pi); rot = np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]]); sq = np.array([1, R.uniform(.45, 1)])
        P = (leafpoly(L, kind) * sq) @ rot.T; c = pal[R.integers(len(pal))] * (.5 + .5 * t) * R.uniform(.72, 1.12)
        side = P[:22]; rib = np.array([[-L * .56, 0], [L * .5, 0]]) @ rot.T
        for X, Y in wrapped(x, y, 60):
            o = np.array([X, Y]); q = lambda v: np.round((v + o) * 8).astype(np.int32)
            cv2.fillPoly(img, [q(P + [2.5, 3.5])], (34, 24, 17), cv2.LINE_AA, 3)
            cv2.fillPoly(img, [q(P)], tuple(np.clip(c, 0, 255).tolist()), cv2.LINE_AA, 3)
            cv2.fillPoly(img, [q(side)], tuple(np.clip(c * 1.13, 0, 255).tolist()), cv2.LINE_AA, 3)
            cv2.polylines(img, [q(rib)], False, tuple(np.clip(c * .68, 0, 255).tolist()), 1, cv2.LINE_AA, 3)
            cv2.fillPoly(h, [q(P)], float(t * 2 + R.random() * .5), cv2.LINE_8, 3)
            cv2.fillPoly(h, [q(side)], float(t * 2 + R.random() * .5 + .1), cv2.LINE_8, 3)
    c = img.astype(np.float32) / 255 * (1 + noise(.6, 30, 400)[..., None] * .08)
    save('litter', c, h, .9)

def stone():
    strata = noise(1.2, 2, 90, 1., .16); g = noise(.35, 90, 510); m = noise(1.7, 1, 60); pits = noise(1.0, 14, 120)
    h = strata * .5 + m * .55 + g * .1 - s(pits, 1.4, 2.9) * .8
    c = mix(col(126, 108, 82) * np.ones((N, N, 1)), col(176, 156, 122), s(strata * .6 + noise(.9, 6, 300) * .7, -1.4, 1.7))
    c = mix(c, col(150, 104, 62), s(noise(1.3, 1, 120, 1, .5), .5, 2.0) * .65)        # iron staining
    c = mix(c, col(120, 112, 96), s(m, .4, 2.2) * .55)                                # grey weathering
    c *= (1 - s(pits, 1.3, 2.8) * .3)[..., None] * (1 + g[..., None] * .075)
    li = noise(1.1, 4, 300); c = mix(c, col(164, 168, 146), s(li, 1.3, 2.0) * .45)    # lichen
    save('stone', c, h + noise(1.1, 12, 200) * .45, 1.5)

def bark():
    w = noise(1.9, 1, 9) * 14; yy, xx = np.mgrid[0:N, 0:N]
    r = noise(1.35, 5, 110, .24, 1.); r2 = noise(.8, 30, 400, .3, 1.)
    r = r[yy, (xx + w.astype(int)) % N]
    crack = s(-np.abs(r), -.55, 0); h = -crack * 2.6 + r2 * .3
    c = mix(col(104, 92, 76) * np.ones((N, N, 1)), col(136, 124, 104), s(r2, -1.2, 1.8)); c = mix(c, col(26, 21, 17), crack * .95)
    c = mix(c, col(94, 104, 62), s(noise(1.0, 1, 200), .5, 2.2) * .4)                    # algae
    save('bark', c, h, 1.6)

def timber():
    yy, xx = np.mgrid[0:N, 0:N]; w = (noise(1.9, 1, 12, 1, .5) * 22).astype(int)
    g = noise(1.1, 6, 400, .035, 1.)[yy, (xx + w) % N]; k = noise(.9, 20, 300, .05, 1.); ch = s(noise(1.1, 5, 60, .06, 1.), 1.15, 1.8)
    c = mix(col(70, 55, 40) * np.ones((N, N, 1)), col(166, 144, 112), s(g, -1.7, 1.7)); c = mix(c, col(116, 112, 104), s(noise(1.1, 1, 200, .3, 1), -.6, 2.2) * .5)
    c *= (1 - ch * .72)[..., None] * (1 + k[..., None] * .06)
    save('timber', c, g * .4 + k * .15 - ch * 2.2, 1.2)

def foliage():
    """2x2 atlas: broadleaf spray | fern frond / scrub sprig | dry-leaf spray. RGBA."""
    S = 1024; A = np.zeros((S, S, 4), np.uint8); H = S // 2
    def leaf(im, x, y, a, L, c, kind=1, wid=1.):
        rot = np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]]); P = leafpoly(L, kind) * [1, wid] + [L / 2, 0]
        q = lambda v: np.round((v @ rot.T + [x, y]) * 8).astype(np.int32)
        cc = np.clip(c, 0, 255)
        cv2.fillPoly(im, [q(P)], (*cc.tolist(), 255), cv2.LINE_AA, 3)
        cv2.fillPoly(im, [q(np.vstack([P[:22]]))], (*np.clip(cc * 1.14, 0, 255).tolist(), 255), cv2.LINE_AA, 3)
        cv2.polylines(im, [q(np.array([[0, 0], [L * .95, 0]]))], False, (*np.clip(cc * 1.28, 0, 255).tolist(), 255), 1, cv2.LINE_AA, 3)
    def spray(pal, n, bg):
        im = np.zeros((H, H, 4), np.uint8); im[..., :3] = bg; c0 = np.array([H / 2, H * .5])
        twigs = []
        for i in range(9):
            a = i / 9 * 2 * np.pi + R.uniform(-.3, .3); L = R.uniform(150, 225); p = c0.copy(); pts = [p.copy()]
            for k in range(6):
                a += R.uniform(-.28, .28); p = p + np.array([np.cos(a), np.sin(a)]) * L / 6; pts.append(p.copy()); twigs.append((p.copy(), a))
            cv2.polylines(im, [np.round(np.array(pts) * 8).astype(np.int32)], False, (66, 54, 40, 255), 3, cv2.LINE_AA, 3)
        for i in range(n):
            p, a = twigs[R.integers(len(twigs))]; c = np.array(pal[R.integers(len(pal))]) * (.5 + .62 * i / n) * R.uniform(.85, 1.15)
            leaf(im, *(p + R.normal(0, 7, 2)), a + R.choice([-1, 1]) * R.uniform(.3, 1.5), R.uniform(30, 54), c, int(R.random() < .5), 1.15)
        return im
    A[:H, :H] = spray([[74, 92, 38], [92, 108, 44], [112, 118, 46], [66, 82, 36], [134, 126, 48]], 330, (76, 90, 38))
    A[H:, H:] = spray([[156, 116, 48], [140, 92, 42], [172, 136, 58], [112, 104, 46], [124, 78, 40]], 290, (130, 100, 46))
    im = np.zeros((H, H, 4), np.uint8); im[..., :3] = (66, 88, 36)                    # fern: base at bottom centre
    cv2.line(im, (H // 2, H - 4), (H // 2, 14), (104, 110, 52, 255), 4, cv2.LINE_AA)
    for i in range(17):
        t = i / 16; y = H - 70 - t * (H - 88); L = 235 * np.sin(np.pi * (.16 + .84 * (1 - t))) ** .8 * (1 - t * .55) + 8
        for sd in (-1, 1):
            a = -np.pi / 2 + sd * (1.28 - .3 * t)
            for k in range(int(L / 7)):
                d = k * 7; q = np.array([H / 2 + np.cos(a) * d, y + np.sin(a) * d]); l2 = (1 - k * 7 / L) * 13 + 4
                g = np.array([84, 112, 42]) * R.uniform(.75, 1.2)
                for s2 in (-1, 1): leaf(im, *q, a + s2 * 1.05, l2, g, 1, 1.5)
    A[:H, H:] = im
    im = np.zeros((H, H, 4), np.uint8); im[..., :3] = (62, 74, 38)                    # scrub sprig (gorse / broom like)
    for i in range(46):
        a = -np.pi / 2 + R.normal(0, .55); p = np.array([H / 2 + R.normal(0, 30), H - 6.]); L = R.uniform(230, 460); pts = [p.copy()]
        for k in range(9): a += R.uniform(-.16, .16); p = p + np.array([np.cos(a), np.sin(a)]) * L / 9; pts.append(p.copy())
        cv2.polylines(im, [np.round(np.array(pts) * 8).astype(np.int32)], False, (78, 70, 44, 255), 3, cv2.LINE_AA, 3)
        for j in range(110):
            u = R.uniform(.18, 1) * 8.99; k = int(u); q = pts[k] + (pts[k + 1] - pts[k]) * (u - k); g = np.array([[70, 86, 40], [90, 102, 48], [54, 68, 34]][R.integers(3)]) * R.uniform(.7, 1.25)
            aa = R.uniform(0, 6.28); e = q + np.array([np.cos(aa), np.sin(aa)]) * R.uniform(8, 20)
            cv2.line(im, tuple(np.round(q * 8).astype(int).tolist()), tuple(np.round(e * 8).astype(int).tolist()), (*np.clip(g, 0, 255).tolist(), 255), 2, cv2.LINE_AA, 3)
    A[H:, :H] = im
    Image.fromarray(A, 'RGBA').save(f'{OUT}/foliage.webp', quality=88, method=5, exact=True)

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for f in (soil, grass, litter, stone, bark, timber, foliage): f(); print(f.__name__)
