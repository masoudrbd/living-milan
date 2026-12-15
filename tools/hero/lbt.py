import gzip, struct, json, numpy as np
def dec(buf, off, c, t, w):
    if t == 'i2':
        n = c // w; cols = []
        for j in range(w):
            lo = np.frombuffer(buf, 'u1', n, off + j * 2 * n); hi = np.frombuffer(buf, 'u1', n, off + j * 2 * n + n)
            z = lo.astype('i4') | (hi.astype('i4') << 8); d = (z >> 1) ^ -(z & 1)
            cols.append(np.cumsum(d).astype('i4').astype('i2'))  # wrap
        a = np.stack(cols, 1); return a if w > 1 else a[:, 0]
    if t == 'u1':
        n = c // w; a = np.frombuffer(buf, 'u1', c, off).reshape(w, n).T
        return np.cumsum(a.astype('i8'), 0).astype('u1') if True else a
    sz = int(t[1]); z = np.zeros(c, 'u8')
    for k in range(sz): z |= np.frombuffer(buf, 'u1', c, off + k * c).astype('u8') << np.uint64(8 * k)
    zi = z.astype('i8'); d = (zi >> 1) ^ -(zi & 1); a = np.cumsum(d)
    if sz == 2: a = a & 0xffff
    a = a.astype('<' + t)
    return a.reshape(-1, w) if w > 1 else a
def load(path):
    b = gzip.open(path).read(); assert b[:4] == b'LBT2', b[:4]
    n = struct.unpack_from('<I', b, 4)[0]; h = json.loads(b[8:8 + n]); base = 8 + n; S = {}
    for k, (o, c, t, w) in h['s'].items(): S[k] = dec(b, base + o, c, t, w)
    return h, S
