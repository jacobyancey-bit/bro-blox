/**
 * Deterministic seamless 512x512 PBR texture generator (color, normal, roughness PNGs)
 * for Hearth & Beam builder materials: lawn, concrete, hardwood, clapboard, osb, lumber.
 * Zero external dependencies — uses built-in Node zlib for PNG encoding.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const SIZE = 512;

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function encodePngRgb(width, height, rgb) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const stride = width * 3 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0;
    rgb.copy(raw, y * stride + 1, y * width * 3, (y + 1) * width * 3);
  }
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

// Tileable 2D value noise
function hash2(x, y, seed) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function tileNoise2(u, v, fxFreq, fyFreq, seed) {
  const fx = u * fxFreq;
  const fy = v * fyFreq;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const ix0 = ((x0 % fxFreq) + fxFreq) % fxFreq;
  const iy0 = ((y0 % fyFreq) + fyFreq) % fyFreq;
  const ix1 = (ix0 + 1) % fxFreq;
  const iy1 = (iy0 + 1) % fyFreq;
  const a = hash2(ix0, iy0, seed);
  const b = hash2(ix1, iy0, seed);
  const c = hash2(ix0, iy1, seed);
  const d = hash2(ix1, iy1, seed);
  return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
}

function tileNoise(u, v, freq, seed) {
  return tileNoise2(u, v, freq, freq, seed);
}

function fbm(u, v, baseFreq, seed) {
  return (
    tileNoise(u, v, baseFreq, seed) * 0.55 +
    tileNoise(u, v, baseFreq * 2, seed + 17) * 0.3 +
    tileNoise(u, v, baseFreq * 4, seed + 41) * 0.15
  );
}

function clampByte(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function writePbrSet(slotName, evalPixel) {
  const dir = path.resolve(process.cwd(), 'public', 'textures', slotName);
  fs.mkdirSync(dir, { recursive: true });
  const color = Buffer.alloc(SIZE * SIZE * 3);
  const rough = Buffer.alloc(SIZE * SIZE * 3);
  const height = new Float32Array(SIZE * SIZE);

  for (let y = 0; y < SIZE; y++) {
    const v = y / SIZE;
    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE;
      const idx = y * SIZE + x;
      const { r, g, b, h, roughVal } = evalPixel(u, v);
      color[idx * 3] = clampByte(r);
      color[idx * 3 + 1] = clampByte(g);
      color[idx * 3 + 2] = clampByte(b);
      const rb = clampByte(roughVal * 255);
      rough[idx * 3] = rb;
      rough[idx * 3 + 1] = rb;
      rough[idx * 3 + 2] = rb;
      height[idx] = h;
    }
  }

  // Compute Sobel tangent-space normal map from height field
  const normal = Buffer.alloc(SIZE * SIZE * 3);
  const strength = 2.6;
  for (let y = 0; y < SIZE; y++) {
    const ym = (y - 1 + SIZE) % SIZE;
    const yp = (y + 1) % SIZE;
    for (let x = 0; x < SIZE; x++) {
      const xm = (x - 1 + SIZE) % SIZE;
      const xp = (x + 1) % SIZE;
      const dx = (height[y * SIZE + xp] - height[y * SIZE + xm]) * strength;
      const dy = (height[yp * SIZE + x] - height[ym * SIZE + x]) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      const idx = (y * SIZE + x) * 3;
      normal[idx] = clampByte((nx * inv * 0.5 + 0.5) * 255);
      normal[idx + 1] = clampByte((ny * inv * 0.5 + 0.5) * 255);
      normal[idx + 2] = clampByte((nz * inv * 0.5 + 0.5) * 255);
    }
  }

  fs.writeFileSync(path.join(dir, 'color.png'), encodePngRgb(SIZE, SIZE, color));
  fs.writeFileSync(path.join(dir, 'normal.png'), encodePngRgb(SIZE, SIZE, normal));
  fs.writeFileSync(path.join(dir, 'roughness.png'), encodePngRgb(SIZE, SIZE, rough));
}

// 1. Lawn grass
writePbrSet('lawn', (u, v) => {
  const n = fbm(u, v, 12, 11);
  const blades = tileNoise(u, v, 48, 33);
  const h = n * 0.6 + blades * 0.4;
  return {
    r: 108 + h * 36,
    g: 146 + h * 44,
    b: 88 + h * 24,
    h,
    roughVal: 0.84 + (1 - blades) * 0.12,
  };
});

// 2. Concrete slab
writePbrSet('concrete', (u, v) => {
  const n = fbm(u, v, 10, 21);
  const speckle = tileNoise(u, v, 64, 57);
  const joint = (u < 0.008 || v < 0.008) ? -0.25 : 0;
  const h = n * 0.65 + speckle * 0.35 + joint;
  const base = 186 + h * 30;
  return { r: base, g: base - 2, b: base - 6, h, roughVal: 0.78 + speckle * 0.14 };
});

// 3. Hardwood oak planks (strictly integer-periodic in u and v)
writePbrSet('hardwood', (u, v) => {
  const planks = 6;
  const pIdx = Math.floor(v * planks);
  const pLocal = (v * planks) % 1;
  const stagger = (pIdx % 2) * 0.5;
  const uS = (u + stagger) % 1;
  const seam = pLocal < 0.03 || uS < 0.012 ? 0 : 1;
  const grain =
    tileNoise2(u, v, 4, 36, 71 + pIdx) * 0.65 +
    tileNoise2(u, v, 8, 72, 113 + pIdx) * 0.35;
  const tone = 0.88 + hash2(pIdx, Math.floor(uS * 2), 99) * 0.22;
  const h = seam * (0.4 + grain * 0.5);
  return {
    r: (168 + grain * 32) * tone * (0.55 + 0.45 * seam),
    g: (122 + grain * 26) * tone * (0.55 + 0.45 * seam),
    b: (80 + grain * 18) * tone * (0.55 + 0.45 * seam),
    h,
    roughVal: seam ? 0.42 + grain * 0.18 : 0.85,
  };
});

// 4. Clapboard horizontal siding (100% periodic in u and v, smooth lap bevel, neutral white so exteriorColor tints cleanly!)
writePbrSet('clapboard', (u, v) => {
  const boards = 8;
  const bLocal = (v * boards) % 1;
  // Smooth Hermite transition at the board shadow lip so normals never spike
  const lipT = Math.min(1, bLocal / 0.12);
  const lipSmooth = lipT * lipT * (3 - 2 * lipT);
  const bevel = 0.18 + lipSmooth * (0.22 + bLocal * 0.6);
  const grain =
    tileNoise2(u, v, 4, 32, 105) * 0.045 +
    tileNoise2(u, v, 8, 64, 149) * 0.025;
  const h = bevel + grain;
  const shade = 216 + h * 36;
  return { r: shade, g: shade, b: shade, h, roughVal: 0.62 + (1 - bevel) * 0.16 };
});

// 5. OSB structural wood-chip sheathing
writePbrSet('osb', (u, v) => {
  const flakesA = tileNoise2(u, v, 48, 24, 131);
  const flakesB = tileNoise2(u, v, 32, 64, 173);
  const chip = Math.round((flakesA * 0.55 + flakesB * 0.45) * 4) / 4;
  return {
    r: 175 + chip * 45,
    g: 132 + chip * 38,
    b: 76 + chip * 24,
    h: chip,
    roughVal: 0.82 + (1 - chip) * 0.14,
  };
});

// 6. Framing lumber (2x4 kiln-dried pine, strictly integer-periodic in u and v)
writePbrSet('lumber', (u, v) => {
  const grain =
    tileNoise2(u, v, 4, 36, 211) * 0.65 +
    tileNoise2(u, v, 8, 72, 233) * 0.35;
  const ring = Math.sin(v * Math.PI * 14 + grain * 4) * 0.5 + 0.5;
  const h = grain * 0.6 + ring * 0.4;
  return {
    r: 202 + h * 34,
    g: 162 + h * 28,
    b: 108 + h * 22,
    h,
    roughVal: 0.72 + (1 - h) * 0.16,
  };
});

// 7. Painted craftsman wood trim / porch columns (truly seamless vertical fine grain, neutral white so material color tints cleanly)
writePbrSet('woodTrim', (u, v) => {
  const grain =
    tileNoise2(u, v, 32, 4, 251) * 0.65 +
    tileNoise2(u, v, 64, 8, 277) * 0.35;
  const subtle = 0.4 + grain * 0.28;
  const shade = 232 + grain * 18;
  return {
    r: shade,
    g: shade - 1,
    b: shade - 3,
    h: subtle,
    roughVal: 0.44 + (1 - grain) * 0.14,
  };
});

console.log('Generated 7 seamless 512x512 PBR texture sets in public/textures/.');
