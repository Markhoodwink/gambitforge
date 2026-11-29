import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { deflateSync } from 'node:zlib';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter type None
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }

  const compressed = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function pointInPolygon(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function mixColor(base, overlay, t) {
  return [
    base[0] + (overlay[0] - base[0]) * t,
    base[1] + (overlay[1] - base[1]) * t,
    base[2] + (overlay[2] - base[2]) * t,
  ];
}

function roundedRectSdf(px, py, cx, cy, halfW, halfH, radius) {
  const qx = Math.abs(px - cx) - (halfW - radius);
  const qy = Math.abs(py - cy) - (halfH - radius);
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside - radius;
}

/**
 * Renders a crisp GambitForge emblem in normalized [-1, 1] coordinates.
 * @param {number} size Pixel width & height.
 * @param {{ maskable?: boolean }} options Safe-zone scaling for adaptive Android icons.
 */
function renderIconPng(size, options = {}) {
  const maskable = Boolean(options.maskable);
  const rgba = Buffer.alloc(size * size * 4);
  const supersample = 3;
  const invSamples = 1 / (supersample * supersample);

  // Palette (Atelier obsidian + Oxford/Brass gold + Bone accents)
  const obsidian = [19, 18, 16]; // #131210
  const surface = [31, 29, 25]; // #1f1d19
  const brass = [212, 162, 83]; // #d4a253
  const brassLight = [232, 191, 122]; // #e8bf7a
  const bone = [228, 222, 211]; // #e4ded3
  const navyAccent = [0, 50, 98]; // #003262

  // Normalized emblem scale (maskable keeps crown strictly inside the inner 60% safe zone)
  const emblemScale = maskable ? 0.58 : 0.86;

  // Classic royal chess crown polygon inside [-1, 1]
  const crownBody = [
    [-0.50, 0.28],
    [-0.60, -0.24],
    [-0.27, 0.01],
    [0.0, -0.44],
    [0.27, 0.01],
    [0.60, -0.24],
    [0.50, 0.28],
  ];

  const tips = [
    [-0.60, -0.27, 0.085],
    [0.0, -0.47, 0.095],
    [0.60, -0.27, 0.085],
  ];

  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;

      for (let sy = 0; sy < supersample; sy += 1) {
        for (let sx = 0; sx < supersample; sx += 1) {
          const ux = ((px + (sx + 0.5) / supersample) / size) * 2 - 1;
          const uy = ((py + (sy + 0.5) / supersample) / size) * 2 - 1;

          // Full edge-to-edge matte obsidian (#131210) background for maskable icons (zero white border/ring)
          let color = obsidian;
          if (!maskable) {
            const radial = Math.min(1, Math.hypot(ux, uy) / 1.25);
            color = mixColor(surface, obsidian, radial * 0.85);
            const frameSdf = roundedRectSdf(ux, uy, 0, 0, 0.88, 0.88, 0.22);
            if (frameSdf > -0.025 && frameSdf < 0.0) {
              color = mixColor(color, brass, 0.42);
            }
          }

          // Scaled local coordinates for the emblem
          const lx = ux / emblemScale;
          const ly = (uy - 0.02) / emblemScale;

          // Subtle miniature 2x2 checkered plinth cleanly beneath the brass base
          if (Math.abs(lx) <= 0.45 && ly >= 0.47 && ly <= 0.65) {
            const colIdx = lx < 0 ? 0 : 1;
            const rowIdx = ly < 0.56 ? 0 : 1;
            const isLight = (colIdx + rowIdx) % 2 === 0;
            color = isLight ? bone : navyAccent;
          }

          // Base bar beneath the crown
          const baseSdf = roundedRectSdf(lx, ly, 0, 0.39, 0.50, 0.075, 0.038);
          if (baseSdf <= 0) {
            color = mixColor(brass, brassLight, ly < 0.37 ? 0.45 : 0.0);
          }

          // Crown body
          if (pointInPolygon(lx, ly, crownBody)) {
            const grad = Math.max(0, Math.min(1, 0.5 - lx * 0.4 - ly * 0.3));
            color = mixColor(brass, brassLight, grad * 0.6);
          }

          // Crown jewels/orb tips
          for (const [tx, ty, tr] of tips) {
            if (dist(lx, ly, tx, ty) <= tr) {
              color = brassLight;
            }
          }

          // Center bone jewel accent on middle spire
          if (dist(lx, ly, 0.0, -0.02) <= 0.065) {
            color = bone;
          }

          rAcc += color[0];
          gAcc += color[1];
          bAcc += color[2];
        }
      }

      const idx = (py * size + px) * 4;
      rgba[idx] = Math.round(rAcc * invSamples);
      rgba[idx + 1] = Math.round(gAcc * invSamples);
      rgba[idx + 2] = Math.round(bAcc * invSamples);
      rgba[idx + 3] = 255;
    }
  }

  return encodeRgbaPng(size, size, rgba);
}

const outDir = path.resolve('public/icons');
mkdirSync(outDir, { recursive: true });

const targets = [
  { file: 'icon-192.png', size: 192, maskable: false },
  { file: 'icon-512.png', size: 512, maskable: false },
  { file: 'icon-maskable-512.png', size: 512, maskable: true },
  { file: 'apple-touch-icon.png', size: 180, maskable: false },
];

for (const target of targets) {
  const buf = renderIconPng(target.size, { maskable: target.maskable });
  const dest = path.join(outDir, target.file);
  writeFileSync(dest, buf);
  console.log(`Generated ${target.file} (${target.size}x${target.size}, ${buf.length} bytes)`);
}
