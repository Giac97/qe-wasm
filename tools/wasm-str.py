"""Print strings stored at given linear-memory addresses of a wasm module's active data segments."""
import sys
def leb(b, i):
    r = s = 0
    while True:
        x = b[i]; i += 1; r |= (x & 0x7f) << s; s += 7
        if x < 0x80: return r, i
data = open(sys.argv[1], 'rb').read()
i = 8; segs = []
while i < len(data):
    sid = data[i]; i += 1
    size, i = leb(data, i); end = i + size
    if sid == 11:
        n, j = leb(data, i)
        for _ in range(n):
            flag, j = leb(data, j)
            assert flag == 0
            assert data[j] == 0x41; j += 1          # i32.const
            off, j = leb(data, j)
            if off & (1 << 31): off -= 1 << 32
            assert data[j] == 0x0b; j += 1
            sz, j = leb(data, j)
            segs.append((off, data[j:j+sz])); j += sz
    i = end
for a in sys.argv[2:]:
    addr, ln = (int(x) for x in a.split(':'))
    for off, blob in segs:
        if off <= addr < off + len(blob):
            print(addr, repr(blob[addr-off:addr-off+ln].decode('latin1')))
