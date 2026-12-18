/**
 * Deterministic generator for Hearth & Beam atmosphere & water textures (Project-Original):
 * - public/textures/atmosphere/night_stars_moon.png (1024x512 equirectangular starfield + moon)
 * - public/textures/atmosphere/rain_streak.png (64x256 RGBA tapered raindrop sprite)
 * - public/textures/atmosphere/snowflake.png (128x128 RGBA 6-pointed snowflake sprite)
 * - public/textures/atmosphere/creek_water_normal.png (512x512 seamless water ripple normal map)
 */
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const OUT_DIR = path.resolve(process.cwd(), 'public/textures/atmosphere');
fs.mkdirSync(OUT_DIR, { recursive: true });

// Minimal CRC32 + PNG encoder (RGB or RGBA)
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}
function writePng(filePath, width, height, channels, pixels) {
  const colorType = channels === 4 ? 6 : 2;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * channels;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const png = Buffer.concat([sig, makeChunk('IHDR', ihdr), makeChunk('IDAT', idat), makeChunk('IEND', Buffer.alloc(0))]);
  fs.writeFileSync(filePath, png);
  console.log(`Wrote ${path.relative(process.cwd(), filePath)} (${(png.length / 1024).toFixed(1)} KB)`);
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 1. Night Sky Stars + Moon (1024x512 RGB additive texture)
{
  const W = 1024;
  const H = 512;
  const buf = Buffer.alloc(W * H * 3);
  const rand = mulberry32(20261218);

  const addGlow = (cx, cy, radius, r, g, b, intensity) => {
    const rInt = Math.ceil(radius);
    for (let dy = -rInt; dy <= rInt; dy++) {
      const y = cy + dy;
      if (y < 0 || y >= H) continue;
      for (let dx = -rInt; dx <= rInt; dx++) {
        const x = ((cx + dx) % W + W) % W;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > radius) continue;
        const falloff = Math.pow(1 - dist / radius, 2.2) * intensity;
        const idx = (y * W + x) * 3;
        buf[idx] = Math.min(255, Math.round(buf[idx] + r * falloff));
        buf[idx + 1] = Math.min(255, Math.round(buf[idx + 1] + g * falloff));
        buf[idx + 2] = Math.min(255, Math.round(buf[idx + 2] + b * falloff));
      }
    }
  };

  // Scatter ~950 stars across upper hemisphere (y in 8..252)
  for (let i = 0; i < 950; i++) {
    const sx = Math.floor(rand() * W);
    const sy = Math.floor(8 + rand() * (H * 0.48));
    const bright = 0.25 + Math.pow(rand(), 2.4) * 0.85;
    const size = bright > 0.75 ? 2.4 + rand() * 1.4 : 1.1 + rand() * 1.0;
    const tint = rand();
    const sr = tint < 0.2 ? 255 : tint < 0.75 ? 240 : 195;
    const sg = tint < 0.2 ? 228 : tint < 0.75 ? 245 : 220;
    const sb = tint < 0.2 ? 185 : tint < 0.75 ? 255 : 255;
    addGlow(sx, sy, size, sr, sg, sb, bright);
  }

  // Luminous Cozy Moon in upper-northeast sky (u ~ 0.68, v ~ 0.24)
  const mx = Math.floor(W * 0.68);
  const my = Math.floor(H * 0.24);
  const moonR = 22;
  // Soft outer halo
  addGlow(mx, my, moonR * 3.8, 180, 210, 255, 0.32);
  // Crisp moon disc with gentle craters
  for (let dy = -moonR - 2; dy <= moonR + 2; dy++) {
    const y = my + dy;
    if (y < 0 || y >= H) continue;
    for (let dx = -moonR - 2; dx <= moonR + 2; dx++) {
      const x = ((mx + dx) % W + W) % W;
      // Equirectangular aspect correction at this latitude (~cos(lat))
      const lat = (0.5 - y / H) * Math.PI;
      const dxCorr = dx * Math.max(0.35, Math.cos(lat));
      const d = Math.sqrt(dxCorr * dxCorr + dy * dy);
      if (d <= moonR + 1.5) {
        const edge = Math.max(0, Math.min(1, (moonR + 1.2 - d) / 2.2));
        // Subtle maria/crater shading
        const crater =
          0.9 +
          0.06 * Math.sin(dx * 0.35 + dy * 0.22) * Math.cos(dy * 0.31 - dx * 0.18) -
          (Math.hypot(dxCorr + 6, dy - 4) < 6 ? 0.1 : 0) -
          (Math.hypot(dxCorr - 7, dy + 6) < 4.5 ? 0.08 : 0);
        const idx = (y * W + x) * 3;
        buf[idx] = Math.min(255, Math.round(buf[idx] * (1 - edge) + 252 * crater * edge));
        buf[idx + 1] = Math.min(255, Math.round(buf[idx + 1] * (1 - edge) + 247 * crater * edge));
        buf[idx + 2] = Math.min(255, Math.round(buf[idx + 2] * (1 - edge) + 225 * crater * edge));
      }
    }
  }
  writePng(path.join(OUT_DIR, 'night_stars_moon.png'), W, H, 3, buf);
}

// 2. Rain Streak Sprite (64x256 RGBA)
{
  const W = 64;
  const H = 256;
  const buf = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++) {
    const ny = y / (H - 1); // 0 = top, 1 = bottom
    // Tapered teardrop streak: thin tail at top, brighter head near bottom
    const yEnv = Math.sin(Math.pow(ny, 0.72) * Math.PI);
    for (let x = 0; x < W; x++) {
      const nx = (x / (W - 1)) * 2 - 1; // -1..1
      const widthAtY = 0.22 + ny * 0.35;
      const xEnv = Math.exp(-(nx * nx) / (widthAtY * widthAtY * 0.45));
      const a = Math.max(0, Math.min(1, yEnv * xEnv));
      const idx = (y * W + x) * 4;
      buf[idx] = 228;
      buf[idx + 1] = 242;
      buf[idx + 2] = 255;
      buf[idx + 3] = Math.round(a * 235);
    }
  }
  writePng(path.join(OUT_DIR, 'rain_streak.png'), W, H, 4, buf);
}

// 3. Snowflake Sprite (128x128 RGBA)
{
  const W = 128;
  const H = 128;
  const buf = Buffer.alloc(W * H * 4);
  const cx = (W - 1) / 2;
  const cy = (H - 1) / 2;
  const maxR = W * 0.44;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const r = Math.sqrt(dx * dx + dy * dy);
      const angle = Math.atan2(dy, dx);
      // 6-fold crystalline snowflake star + soft core
      const rNorm = r / maxR;
      const sixFold = Math.pow(Math.abs(Math.cos(angle * 3)), 6);
      const crystal = Math.max(0, 1 - rNorm / (0.35 + 0.65 * sixFold));
      const core = Math.exp(-rNorm * rNorm * 5.5);
      const softHalo = Math.max(0, 1 - rNorm) * 0.35;
      const alpha = Math.max(0, Math.min(1, Math.max(crystal * 0.95, core) + softHalo * 0.5));
      const idx = (y * W + x) * 4;
      buf[idx] = 246;
      buf[idx + 1] = 251;
      buf[idx + 2] = 255;
      buf[idx + 3] = Math.round(alpha * 245);
    }
  }
  writePng(path.join(OUT_DIR, 'snowflake.png'), W, H, 4, buf);
}

// 4. Seamless Creek Water Normal Map (512x512 RGB)
{
  const W = 512;
  const H = 512;
  const buf = Buffer.alloc(W * H * 3);
  const PI2 = Math.PI * 2;
  const heightAt = (u, v) => {
    // Periodic multi-directional gentle creek ripples
    return (
      0.38 * Math.sin(PI2 * (u * 3 + v * 2)) +
      0.26 * Math.cos(PI2 * (u * 5 - v * 4 + 0.17)) +
      0.18 * Math.sin(PI2 * (u * 8 + v * 7 + 0.41)) +
      0.12 * Math.cos(PI2 * (u * 13 - v * 9 + 0.73)) +
      0.06 * Math.sin(PI2 * (u * 19 + v * 15 + 0.29))
    );
  };
  const eps = 1 / W;
  const strength = 1.65;
  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const dx = (heightAt(u + eps, v) - heightAt(u - eps, v)) * strength;
      const dy = (heightAt(u, v + eps) - heightAt(u, v - eps)) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx /= len;
      ny /= len;
      nz /= len;
      const idx = (y * W + x) * 3;
      buf[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      buf[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      buf[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
    }
  }
  writePng(path.join(OUT_DIR, 'creek_water_normal.png'), W, H, 3, buf);
}
