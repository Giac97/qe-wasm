// Minimal ZIP writer (no dependency): deflate via the browser's CompressionStream('deflate-raw') where available,
// otherwise stored. Enough for a few hundred files of inputs, outputs and pseudopotentials; no ZIP64 (< 4 GB).

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function deflate(bytes) {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch { return null; }   // 'deflate-raw' not supported (older browsers)
}

// DOS date/time of a Date (local time, 2 s resolution)
const dosTime = (d) => (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
const dosDate = (d) => ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
const header = (signature, size) => {
  const b = new DataView(new ArrayBuffer(size));
  b.setUint32(0, signature, true);
  return b;
};

/**
 * files: [{name, data: string | Uint8Array, mode?: 0o755}] → Blob (application/zip). Names use '/' for folders.
 */
export async function makeZip(files, date = new Date()) {
  const enc = new TextEncoder();
  const parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const raw = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const crc = crc32(raw);
    const packed = await deflate(raw);
    const useDeflate = packed && packed.length < raw.length;
    const body = useDeflate ? packed : raw;
    // local file header
    const lh = header(0x04034b50, 30);
    lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);   // version 2.0, UTF-8 names
    lh.setUint16(8, useDeflate ? 8 : 0, true);
    lh.setUint16(10, dosTime(date), true); lh.setUint16(12, dosDate(date), true);
    lh.setUint32(14, crc, true); lh.setUint32(18, body.length, true); lh.setUint32(22, raw.length, true);
    lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), name, body);
    // central directory entry
    const ch = header(0x02014b50, 46);
    ch.setUint16(4, (3 << 8) | 20, true);   // made by Unix (keeps the file mode), version 2.0
    ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint16(10, useDeflate ? 8 : 0, true);
    ch.setUint16(12, dosTime(date), true); ch.setUint16(14, dosDate(date), true);
    ch.setUint32(16, crc, true); ch.setUint32(20, body.length, true); ch.setUint32(24, raw.length, true);
    ch.setUint16(28, name.length, true);
    ch.setUint32(38, ((f.mode ?? 0o644) | 0o100000) << 16 >>> 0, true);   // regular file + permissions
    ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + body.length;
  }
  const size = central.reduce((s, p) => s + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, size, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
}
