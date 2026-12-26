// Generate 192 and 512 PNG icons. No external deps (zlib from node).
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

function crc32(buf) {
  let c = 0xffffffff;
  const table = crc32.table || (crc32.table = (function () {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c;
    }
    return t;
  })());
  for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  const c = crc32(Buffer.concat([t, data]));
  crc.writeUInt32BE(c, 0);
  return Buffer.concat([len, t, data, crc]);
}

function makePng(size, maskable = false) {
  const w = size,
    h = size;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0; // filter 0
    for (let x = 0; x < w; x++) {
      const i = y * (w * 4 + 1) + 1 + x * 4;
      // background dark
      let r = 0x1a,
        g = 0x14,
        b = 0x10,
        a = 255;
      // diamond gem in center
      const cx = w / 2,
        cy = h / 2;
      const dx = Math.abs(x - cx),
        dy = Math.abs(y - cy);
      const s = size * (maskable ? 0.19 : 0.28);
      if (dx + dy < s) {
        r = 0xf5;
        g = 0xc5;
        b = 0x18;
      }
      // white outline for diamond
      if (Math.abs(dx + dy - s) < size * 0.025 && dx + dy < s + size * 0.04) {
        r = 255;
        g = 255;
        b = 255;
      }
      // rounded corners mask (maskable icons stay full-bleed for safe cropping)
      if (!maskable) {
        const rr = size * 0.18;
        const qx = Math.max(0, Math.abs(x - (w - 1) / 2) - (w / 2 - rr));
        const qy = Math.max(0, Math.abs(y - (h - 1) / 2) - (h / 2 - rr));
        if (qx * qx + qy * qy > rr * rr) {
          a = 0;
        }
      }
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
      raw[i + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = deflateSync(raw);
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', makePng(192));
writeFileSync('public/icons/icon-512.png', makePng(512));
writeFileSync('public/icons/icon-maskable-512.png', makePng(512, true));
console.log('icons written');
