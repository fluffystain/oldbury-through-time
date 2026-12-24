#!/usr/bin/env python3
"""Turn the supplied character pack and photographs into the files the app loads.

  python3 -I tools/prepare_private.py <unzipped character pack> [photo list.json]

Everything is written to public/private/. The repository owner approved publishing these; do not add
other people's likenesses or pictures without the same permission. The original GLB files are only read, never changed.
The meshes are used as they are (no reshaping). Added here: a 17-bone skeleton, skin weights,
and a lighter copy for distance made by merging close vertices.
"""
import json, struct, sys, shutil
from pathlib import Path
import numpy as np
from scipy import sparse

BONES = ['pelvis','spine','chest','neck','head','lUpper','lFore','lHand','rUpper','rFore','rHand','lThigh','lShin','lFoot','rThigh','rShin','rFoot']
PEOPLE = {
    'red':   dict(file='person_A_red_jacket.glb', joints=dict(pelvis=(0,.95,-.01), spine=(0,1.08,-.02), chest=(0,1.25,-.02), neck=(0,1.47,-.02), head=(0,1.56,-.01), top=(0,1.75,0),
                  sh=(.19,1.37,-.02), el=(.282,1.12,-.02), wr=(.345,.88,.0), tip=(.35,.75,.01), hip=(.095,.92,-.01), kn=(.122,.50,-.005), an=(.145,.09,-.02), toe=(.15,.02,.13)), arm=(.172,.215), crotch=.79),
    'plaid': dict(file='person_C_blue_plaid.glb', joints=dict(pelvis=(0,.93,-.01), spine=(0,1.05,-.02), chest=(0,1.21,-.02), neck=(0,1.43,-.03), head=(0,1.51,-.02), top=(0,1.71,0),
                  sh=(.165,1.33,-.03), el=(.232,1.09,-.03), wr=(.255,.87,.0), tip=(.262,.75,.01), hip=(.082,.90,-.01), kn=(.100,.49,-.01), an=(.118,.08,-.03), toe=(.122,.02,.13)), arm=(.132,.178), crotch=.77),
}

def load(path):
    b = path.read_bytes(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20+n]); data = b[20+n+8:]
    def acc(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; k = {'SCALAR':1,'VEC2':2,'VEC3':3}[a['type']]
        t = {5126:np.float32, 5123:np.uint16, 5125:np.uint32}[a['componentType']]
        return np.frombuffer(data, t, a['count']*k, v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(a['count'], k).copy()
    prims = []
    for p in j['meshes'][0]['primitives']:
        tex = j['materials'][p['material']]['pbrMetallicRoughness']['baseColorTexture']['index']
        prims.append(dict(P=acc(p['attributes']['POSITION']), N=acc(p['attributes']['NORMAL']), UV=acc(p['attributes']['TEXCOORD_0']), I=acc(p['indices']).ravel().astype(np.int64), img=j['textures'][tex]['source']))
    images = []
    for im in j['images']:
        v = j['bufferViews'][im['bufferView']]; images.append(data[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']])
    return prims, images

def weights(P, I, spec):
    """rigid labels from the A-pose, then smoothed across the surface so joints bend rather than tear"""
    J = {k: np.array(v, float) for k, v in spec['joints'].items()}
    key = np.round(P / 2e-4).astype(np.int64); _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel(); n = inv.max()+1
    Q = np.zeros((n,3)); Q[inv] = P
    x, y = np.abs(Q[:,0]), Q[:,1]; side = Q[:,0] >= 0
    lab = np.zeros(n, int)
    lab[y >= J['pelvis'][1]+.06] = 1; lab[y >= J['chest'][1]-.03] = 2; lab[y >= J['neck'][1]] = 3; lab[y >= J['head'][1]-.015] = 4
    # arms: outside the gap between sleeve and body
    lo, hi = spec['arm']; line = np.interp(y, [.70, .95, J['el'][1], J['sh'][1]-.14, J['sh'][1]-.05, J['sh'][1]+.06], [hi, hi, (lo+hi)/2, lo, J['sh'][0]-.005, J['sh'][0]+.03])
    arm = (x > line) & (y < J['sh'][1]+.06) & (y > .70)
    a = np.where(arm)[0]
    up = y[a] >= J['el'][1]; hand = y[a] < J['wr'][1]+.005
    lab[a] = np.where(up, 5, np.where(hand, 7, 6)) + np.where(side[a], 0, 3)
    # legs and feet
    hipline = J['hip'][1] - .02
    leg = (y < hipline) & ~arm & ((y < spec['crotch']) | (x > .045))
    l = np.where(leg)[0]; lab[l] = np.where(y[l] >= J['kn'][1], 11, np.where(y[l] >= J['an'][1]+.025, 12, 13)) + np.where(side[l], 0, 3)
    T = I.reshape(-1,3); T = inv[T]; e = np.vstack([T[:,[0,1]], T[:,[1,2]], T[:,[2,0]]]); e = np.vstack([e, e[:,::-1]])
    A = sparse.csr_matrix((np.ones(len(e), np.float32), (e[:,0], e[:,1])), shape=(n,n)); A.data[:] = 1
    A = A + sparse.identity(n, dtype=np.float32, format='csr'); A = sparse.diags(1/np.asarray(A.sum(1)).ravel()) @ A
    W = np.zeros((n, len(BONES)), np.float32); W[np.arange(n), lab] = 1
    head = lab == 4
    hands = (lab == 7) | (lab == 10)
    for it in range(110):
        W = (A @ W).astype(np.float32)
        W[head & (y > J['head'][1]+.05)] = np.eye(len(BONES), dtype=np.float32)[4]   # faces, hair and spectacles stay rigid
        if it % 10 == 0: W[W < 1e-4] = 0
    order = np.argsort(-W, axis=1)[:, :4]; w = np.take_along_axis(W, order, 1); w /= w.sum(1, keepdims=True)
    b = np.round(w*255).astype(np.int32); b[:,0] += 255 - b.sum(1)
    return order.astype(np.uint8)[inv], b.astype(np.uint8)[inv]

def cluster(p, cell):
    """lighter copy: merge vertices that share a small cube (the head is left alone)"""
    P = p['P']; keep = P[:,1] > 1.42
    key = np.round(P/cell).astype(np.int64); key[keep] = np.round(P[keep]/1e-5).astype(np.int64)
    key = np.column_stack([key, np.round(p['UV']*24).astype(np.int64)])
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    T = inv[p['I'].reshape(-1,3)]; T = T[(T[:,0]!=T[:,1]) & (T[:,1]!=T[:,2]) & (T[:,2]!=T[:,0])]
    return first, T.ravel()

def person(name, spec, pack, out):
    prims, images = load(pack / 'models' / spec['file'])
    P = np.vstack([p['P'] for p in prims]); base = np.cumsum([0]+[len(p['P']) for p in prims])
    I = np.concatenate([p['I']+base[k] for k, p in enumerate(prims)])
    bi, bw = weights(P, I, spec)
    blob = bytearray(); meta = dict(bones=BONES, joints=spec['joints'], images=[], levels={})
    def put(a):
        while len(blob) % 4: blob.append(0)
        off = len(blob); blob.extend(a.tobytes()); return [off, int(a.size)]
    for k, im in enumerate(images):
        (out / f'{name}-{k}.jpg').write_bytes(im); meta['images'].append(f'{name}-{k}.jpg')
    for level, cell in (('full', None), ('lod', .016)):
        groups = []
        for k, p in enumerate(prims):
            vi = slice(base[k], base[k+1])
            if cell is None: sel, idx = np.arange(len(p['P'])), p['I']
            else: sel, idx = cluster(p, cell)
            groups.append(dict(image=p['img'], position=put(p['P'][sel].astype(np.float32)), normal=put(p['N'][sel].astype(np.float32)), uv=put(p['UV'][sel].astype(np.float32)),
                               bones=put(bi[vi][sel].astype(np.uint8)), weights=put(bw[vi][sel].astype(np.uint8)), index=put(idx.astype(np.uint32))))
        meta['levels'][level] = groups
        print(name, level, 'triangles', sum(g['index'][1]//3 for g in groups))
    (out / f'{name}.bin').write_bytes(bytes(blob)); (out / f'{name}.json').write_text(json.dumps(meta))

def main():
    pack = Path(sys.argv[1]); out = Path(__file__).resolve().parent.parent / 'public' / 'private'; out.mkdir(parents=True, exist_ok=True)
    manifest = dict(people=[], photos=[])
    for name, spec in PEOPLE.items():
        person(name, spec, pack, out); manifest['people'].append(name)
    if len(sys.argv) > 2:
        import cv2
        for k, item in enumerate(json.loads(Path(sys.argv[2]).read_text())):
            im = cv2.imread(item.pop('source')); assert im is not None
            s = min(1.0, 1180 / max(im.shape[:2])); im = cv2.resize(im, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
            f = f'photo-{k+1:02d}.jpg'; cv2.imwrite(str(out / f), im, [cv2.IMWRITE_JPEG_QUALITY, 84])   # re-encoding also drops camera metadata
            manifest['photos'].append(dict(item, id=f'archive-{k+1:02d}', file=f, width=im.shape[1], height=im.shape[0]))
    (out / 'manifest.json').write_text(json.dumps(manifest, indent=1))
    print('wrote', out)

if __name__ == '__main__': main()
