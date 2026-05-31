'use strict';

/**
 * Generates assets/icon.png (256x256) — a rounded gradient badge with a
 * lightning bolt — using only Node's built-in zlib. No external deps.
 * electron-builder converts this PNG to .ico for the Windows installer.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SIZE = 256;

/** Write a PNG file from raw RGBA pixel data. */
function writePng(filePath, width, height, rgba) {
  const crcTable = (() => {
    const t = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crc]);
  }

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  // Add filter byte (0) at the start of each scanline.
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });

  const png = Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(filePath, png);
}

/** Linear interpolate between two colors. */
function lerp(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

// Lightning bolt polygon (normalized 0..1 within the badge).
const BOLT = [
  [0.56, 0.08],
  [0.30, 0.55],
  [0.47, 0.55],
  [0.40, 0.92],
  [0.72, 0.42],
  [0.53, 0.42],
];

function pointInPoly(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function build() {
  const rgba = Buffer.alloc(SIZE * SIZE * 4);
  const radius = 52; // rounded corners
  const top = [0x18, 0x22, 0x44];
  const bottom = [0x0b, 0x0f, 0x1a];
  const boltA = [0x38, 0xe1, 0xb0];
  const boltB = [0x5b, 0x8c, 0xff];

  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = (y * SIZE + x) * 4;

      // Rounded-rect alpha mask.
      let inside = true;
      const corners = [
        [radius, radius],
        [SIZE - radius, radius],
        [radius, SIZE - radius],
        [SIZE - radius, SIZE - radius],
      ];
      if (x < radius && y < radius) inside = dist(x, y, corners[0]) <= radius;
      else if (x > SIZE - radius && y < radius) inside = dist(x, y, corners[1]) <= radius;
      else if (x < radius && y > SIZE - radius) inside = dist(x, y, corners[2]) <= radius;
      else if (x > SIZE - radius && y > SIZE - radius) inside = dist(x, y, corners[3]) <= radius;

      if (!inside) {
        rgba[i] = rgba[i + 1] = rgba[i + 2] = rgba[i + 3] = 0;
        continue;
      }

      // Background vertical gradient.
      const t = y / SIZE;
      let [r, g, b] = lerp(top, bottom, t);

      // Lightning bolt overlay with its own gradient.
      const nx = x / SIZE;
      const ny = y / SIZE;
      if (pointInPoly(nx, ny, BOLT)) {
        [r, g, b] = lerp(boltA, boltB, ny);
      }

      rgba[i] = r;
      rgba[i + 1] = g;
      rgba[i + 2] = b;
      rgba[i + 3] = 255;
    }
  }

  const outDir = path.join(__dirname, '..', 'assets');
  fs.mkdirSync(outDir, { recursive: true });
  const out = path.join(outDir, 'icon.png');
  writePng(out, SIZE, SIZE, rgba);
  console.log('Wrote', out);
}

function dist(x, y, c) {
  return Math.hypot(x - c[0], y - c[1]);
}

build();
