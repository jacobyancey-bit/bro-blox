/**
 * Deterministic generator for Hearth & Beam CozyAvatar & AvatarAccessories textures (Project-Original):
 * - public/textures/avatar/fabric_weave.png (256x256 neutral woven cloth albedo so outfit colors tint cleanly)
 * - public/textures/avatar/fabric_normal.png (256x256 seamless cloth weave tangent-space normal map)
 * - public/textures/avatar/skin_soft.png (256x256 subtle neutral warm organic skin micro-grain)
 * - public/textures/avatar/eye_iris.png (128x128 cozy iris + pupil + specular catchlight, neutral tintable)
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT_DIR = path.resolve(process.cwd(), 'public', 'textures', 'avatar');
fs.mkdirSync(OUT_DIR, { recursive: true });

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
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function writePngRgb(filePath, w, h, rgb) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const stride = w * 3 + 1;
  const raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    raw[y * stride] = 0;
    rgb.copy(raw, y * stride + 1, y * w * 3, (y + 1) * w * 3);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  const png = Buffer.concat([sig, makeChunk('IHDR', ihdr), makeChunk('IDAT', idat), makeChunk('IEND', Buffer.alloc(0))]);
  fs.writeFileSync(filePath, png);
  console.log(`Wrote ${path.relative(process.cwd(), filePath)} (${(png.length / 1024).toFixed(1)} KB)`);
}
function clampByte(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

// 1 & 2. Woven Fabric Albedo + Normal Map (256x256 seamless)
{
  const S = 256;
  const col = Buffer.alloc(S * S * 3);
  const hgt = new Float32Array(S * S);
  const PI2 = Math.PI * 2;
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const warp = Math.sin(u * PI2 * 32) * 0.5 + 0.5;
      const weft = Math.sin(v * PI2 * 32) * 0.5 + 0.5;
      const checker = ((Math.floor(u * 32) + Math.floor(v * 32)) & 1) === 0;
      const weave = checker ? warp * 0.75 + weft * 0.25 : weft * 0.75 + warp * 0.25;
      const macro = Math.sin(u * PI2 * 4 + v * PI2 * 2) * 0.04;
      const h = weave * 0.8 + macro;
      hgt[y * S + x] = h;
      const shade = clampByte(228 + weave * 24 + macro * 20);
      const idx = (y * S + x) * 3;
      col[idx] = shade;
      col[idx + 1] = shade;
      col[idx + 2] = shade;
    }
  }
  const norm = Buffer.alloc(S * S * 3);
  const strength = 1.4;
  for (let y = 0; y < S; y++) {
    const ym = (y - 1 + S) % S;
    const yp = (y + 1) % S;
    for (let x = 0; x < S; x++) {
      const xm = (x - 1 + S) % S;
      const xp = (x + 1) % S;
      const dx = (hgt[y * S + xp] - hgt[y * S + xm]) * strength;
      const dy = (hgt[yp * S + x] - hgt[ym * S + x]) * strength;
      const inv = 1 / Math.hypot(-dx, -dy, 1);
      const idx = (y * S + x) * 3;
      norm[idx] = clampByte((-dx * inv * 0.5 + 0.5) * 255);
      norm[idx + 1] = clampByte((-dy * inv * 0.5 + 0.5) * 255);
      norm[idx + 2] = clampByte((inv * 0.5 + 0.5) * 255);
    }
  }
  writePngRgb(path.join(OUT_DIR, 'fabric_weave.png'), S, S, col);
  writePngRgb(path.join(OUT_DIR, 'fabric_normal.png'), S, S, norm);
}

// 3. Soft Neutral Skin Micro-Grain (256x256 seamless, high-brightness so skinTone tints accurately)
{
  const S = 256;
  const col = Buffer.alloc(S * S * 3);
  const PI2 = Math.PI * 2;
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const soft =
        Math.sin(u * PI2 * 6 + v * PI2 * 4) * 0.35 +
        Math.cos(u * PI2 * 13 - v * PI2 * 11) * 0.35 +
        Math.sin(u * PI2 * 29 + v * PI2 * 23) * 0.3;
      const idx = (y * S + x) * 3;
      col[idx] = clampByte(247 + soft * 6);
      col[idx + 1] = clampByte(244 + soft * 6);
      col[idx + 2] = clampByte(242 + soft * 5);
    }
  }
  writePngRgb(path.join(OUT_DIR, 'skin_soft.png'), S, S, col);
}

// 4. Cozy Stylized Eye Iris + Pupil + Catchlight (128x128 RGB, neutral tintable by eyeColor)
{
  const S = 128;
  const col = Buffer.alloc(S * S * 3);
  const cx = (S - 1) / 2;
  const cy = (S - 1) / 2;
  const R = S * 0.48;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = (x - cx) / R;
      const dy = (y - cy) / R;
      const r = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      // Warm-bright iris with subtle radial fibers, dark pupil center, crisp specular highlight
      let lum = 220;
      if (r < 0.34) {
        // Pupil
        lum = 28;
      } else if (r < 0.88) {
        const fiber = Math.sin(angle * 22) * 14 + Math.cos(r * 16) * 8;
        const limbal = r > 0.74 ? (1 - (r - 0.74) / 0.14) : 1;
        lum = (185 + fiber) * (0.45 + 0.55 * limbal);
      } else {
        // Soft sclera rim
        lum = 248;
      }
      // Cozy upper-left specular catchlight
      const spec1 = Math.hypot(dx + 0.24, dy + 0.24);
      const spec2 = Math.hypot(dx - 0.18, dy - 0.22);
      if (spec1 < 0.16) lum = 255;
      else if (spec2 < 0.08) lum = Math.max(lum, 240);

      const b = clampByte(lum);
      const idx = (y * S + x) * 3;
      col[idx] = b;
      col[idx + 1] = b;
      col[idx + 2] = b;
    }
  }
  writePngRgb(path.join(OUT_DIR, 'eye_iris.png'), S, S, col);
}
