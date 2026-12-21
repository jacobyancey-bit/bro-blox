import * as THREE from 'three';
import type { SwatchPatternId } from '../data/assets/finishPalette';

/**
 * Procedural swatch textures generated in code (no image files).
 *
 * UV conventions from the Blender builders:
 *  - Walls, glass panes and siding use world-scale box UVs: 1 UV unit = 4 ft.
 *  - Art canvases use "fit" UVs: 0..1 across the canvas face.
 * Row 0 of each generated image lands at the TOP of the face (glTF V is flipped on export).
 */
export const PATTERN_TEX_SIZE = 128;

export interface PatternPixels {
  /** RGBA8 color map, multiplied by the swatch color (null = keep the material's map). */
  color: Uint8Array | null;
  /** RGBA8 tangent-space normal map (null = no relief). */
  normal: Uint8Array | null;
  /** Texture repeats per UV unit. */
  repeat: [number, number];
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeBuffer(): Uint8Array {
  return new Uint8Array(PATTERN_TEX_SIZE * PATTERN_TEX_SIZE * 4);
}

function fill(buf: Uint8Array, fn: (x: number, y: number) => [number, number, number]) {
  const n = PATTERN_TEX_SIZE;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const [r, g, b] = fn(x, y);
      const i = (y * n + x) * 4;
      buf[i] = Math.max(0, Math.min(255, Math.round(r)));
      buf[i + 1] = Math.max(0, Math.min(255, Math.round(g)));
      buf[i + 2] = Math.max(0, Math.min(255, Math.round(b)));
      buf[i + 3] = 255;
    }
  }
}

/** Encode a normal from slope (dx, dy) in tangent space. */
function encodeNormal(dx: number, dy: number): [number, number, number] {
  const len = Math.hypot(dx, dy, 1);
  return [((dx / len) * 0.5 + 0.5) * 255, ((dy / len) * 0.5 + 0.5) * 255, ((1 / len) * 0.5 + 0.5) * 255];
}

const gray = (v: number): [number, number, number] => [v, v, v];

function hexRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function mix(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function generatePatternPixels(pattern: SwatchPatternId): PatternPixels {
  const n = PATTERN_TEX_SIZE;
  switch (pattern) {
    case 'glass_fluted': {
      // 16 vertical reeds per tile, 3 tiles per 4 ft => ~1 in reeds
      const normal = makeBuffer();
      fill(normal, (x) => encodeNormal(Math.sin((x / n) * Math.PI * 2 * 16) * 0.9, 0));
      return { color: null, normal, repeat: [3, 3] };
    }
    case 'glass_seeded': {
      // Gentle wave plus scattered tiny bubbles ("seeds")
      const rand = mulberry32(7331);
      const bubbles = Array.from({ length: 70 }, () => ({ x: rand() * n, y: rand() * n, r: 1.2 + rand() * 2.4 }));
      const normal = makeBuffer();
      fill(normal, (x, y) => {
        let dx = Math.sin((y / n) * Math.PI * 6) * 0.12;
        let dy = Math.cos((x / n) * Math.PI * 4) * 0.1;
        for (const b of bubbles) {
          let ox = x - b.x;
          let oy = y - b.y;
          if (ox > n / 2) ox -= n;
          if (ox < -n / 2) ox += n;
          if (oy > n / 2) oy -= n;
          if (oy < -n / 2) oy += n;
          const d = Math.hypot(ox, oy);
          if (d < b.r) {
            dx += (ox / b.r) * 0.8;
            dy += (oy / b.r) * 0.8;
          }
        }
        return encodeNormal(dx, dy);
      });
      return { color: null, normal, repeat: [2, 2] };
    }
    case 'wallpaper_stripe': {
      const color = makeBuffer();
      fill(color, (x) => {
        const u = (x / n) * 8;
        const f = u - Math.floor(u);
        if (f < 0.42) return gray(255);
        if (f < 0.47 || f > 0.95) return gray(205);
        return gray(228);
      });
      return { color, normal: null, repeat: [1, 1] };
    }
    case 'wallpaper_floral': {
      const color = makeBuffer();
      const cell = n / 4;
      fill(color, (x, y) => {
        const row = Math.floor(y / cell);
        const ox = (x + (row % 2) * cell * 0.5) % cell;
        const oy = y % cell;
        const cx = ox - cell / 2;
        const cy = oy - cell / 2;
        const d = Math.hypot(cx, cy);
        const ang = Math.atan2(cy, cx);
        const petal = 6 + 3.2 * Math.cos(ang * 5);
        if (d < 2.6) return [255, 236, 170];
        if (d < petal) return gray(210);
        // little leaf below each blossom
        if (Math.hypot(cx - 5, cy - 10) < 3) return [196, 216, 190];
        return gray(255);
      });
      return { color, normal: null, repeat: [1, 1] };
    }
    case 'wallpaper_lattice': {
      const color = makeBuffer();
      const cell = n / 6;
      fill(color, (x, y) => {
        const a = ((x + y) % cell) / cell;
        const b = ((x - y + n * 4) % cell) / cell;
        const line = Math.min(a, 1 - a, b, 1 - b);
        if (line < 0.06) return gray(255);
        const cx = (x % cell) - cell / 2;
        const cy = (y % cell) - cell / 2;
        if (Math.abs(cx) + Math.abs(cy) < 3) return gray(255);
        return gray(206);
      });
      return { color, normal: null, repeat: [1, 1] };
    }
    case 'wallpaper_gingham': {
      const color = makeBuffer();
      const cell = n / 8;
      fill(color, (x, y) => {
        const bx = Math.floor(x / (cell / 2)) % 2 === 0;
        const by = Math.floor(y / (cell / 2)) % 2 === 0;
        if (bx && by) return gray(190);
        if (bx || by) return gray(226);
        return gray(255);
      });
      return { color, normal: null, repeat: [1, 1] };
    }
    case 'siding_clapboard': {
      // 8 laps per 4 ft (6 in exposure); shadow line at the bottom of each board
      const laps = 8;
      const color = makeBuffer();
      const normal = makeBuffer();
      fill(color, (_x, y) => {
        const f = ((y / n) * laps) % 1;
        if (f > 0.92) return gray(150);
        return gray(255 - f * 30);
      });
      fill(normal, (_x, y) => {
        const f = ((y / n) * laps) % 1;
        return encodeNormal(0, f > 0.92 ? -0.9 : 0.18);
      });
      return { color, normal, repeat: [1, 1] };
    }
    case 'siding_shingle': {
      const rows = 10;
      const rand = mulberry32(4242);
      const widths = Array.from({ length: rows * 12 }, () => 0.6 + rand() * 0.8);
      const shades = Array.from({ length: rows * 12 }, () => 215 + rand() * 40);
      const color = makeBuffer();
      fill(color, (x, y) => {
        const row = Math.floor((y / n) * rows);
        const fy = ((y / n) * rows) % 1;
        const u = (x / n) * 8;
        // Walk shingle widths across the row (staggered every other row) to find the one under u
        let acc = (row % 2) * 0.5 - 1;
        let idx = 0;
        while (acc + widths[row * 12 + (idx % 12)] <= u) {
          acc += widths[row * 12 + (idx % 12)];
          idx++;
        }
        const edge = u - acc < 0.05;
        if (edge || fy > 0.9) return gray(140);
        return gray(shades[row * 12 + (idx % 12)] - fy * 20);
      });
      return { color, normal: null, repeat: [1, 1] };
    }
    case 'art_sunset_hills': {
      const color = makeBuffer();
      const sky1 = hexRgb('#f7c38a');
      const sky2 = hexRgb('#e0706a');
      const sun = hexRgb('#fff1c9');
      const hillA = hexRgb('#7f9d6c');
      const hillB = hexRgb('#4f6e4e');
      fill(color, (x, y) => {
        const u = x / n;
        const v = y / n;
        if (v > 0.72 + Math.sin(u * 7 + 1) * 0.05) return hillB;
        if (v > 0.6 + Math.sin(u * 5) * 0.07) return hillA;
        if (Math.hypot(u - 0.66, v - 0.42) < 0.12) return sun;
        return mix(sky2, sky1, v / 0.7);
      });
      return { color, normal: null, repeat: [1, 1] };
    }
    case 'art_abstract_blocks': {
      const color = makeBuffer();
      const bg = hexRgb('#f3ece0');
      const c1 = hexRgb('#d9774f');
      const c2 = hexRgb('#2f4f6a');
      const c3 = hexRgb('#e8b84a');
      const c4 = hexRgb('#8aa58d');
      fill(color, (x, y) => {
        const u = x / n;
        const v = y / n;
        if (Math.hypot(u - 0.62, v - 0.34) < 0.2) return c1;
        if (u > 0.12 && u < 0.46 && v > 0.18 && v < 0.62) return c2;
        if (u > 0.3 && u < 0.88 && v > 0.7 && v < 0.84) return c3;
        if (u > 0.08 && u < 0.24 && v > 0.68 && v < 0.92) return c4;
        return bg;
      });
      return { color, normal: null, repeat: [1, 1] };
    }
    case 'art_botanical': {
      const color = makeBuffer();
      const paper = hexRgb('#f4efe3');
      const stem = hexRgb('#4c6b48');
      const leaf = hexRgb('#7fa17a');
      fill(color, (x, y) => {
        const u = x / n - 0.5;
        const v = y / n;
        if (Math.abs(u + Math.sin(v * 3) * 0.03) < 0.012 && v > 0.12 && v < 0.9) return stem;
        for (let k = 0; k < 6; k++) {
          const ly = 0.2 + k * 0.11;
          const side = k % 2 === 0 ? 1 : -1;
          const lx = side * 0.12;
          const du = (u - lx) / 0.11;
          const dv = (v - ly) / 0.045;
          if (du * du + dv * dv < 1) return leaf;
        }
        return paper;
      });
      return { color, normal: null, repeat: [1, 1] };
    }
    case 'art_ocean_waves': {
      const color = makeBuffer();
      const sky = hexRgb('#cfe3ea');
      const deep = hexRgb('#2c5d7c');
      const mid = hexRgb('#4f8fae');
      const foam = hexRgb('#f2f7f5');
      fill(color, (x, y) => {
        const u = x / n;
        const v = y / n;
        if (v < 0.38) return sky;
        const band = Math.floor((v - 0.38) * 10);
        const crest = 0.38 + band * 0.1 + Math.sin(u * Math.PI * 6 + band) * 0.02;
        if (Math.abs(v - crest) < 0.012) return foam;
        return mix(mid, deep, (v - 0.38) / 0.62);
      });
      return { color, normal: null, repeat: [1, 1] };
    }
    default:
      return { color: null, normal: null, repeat: [1, 1] };
  }
}

export interface PatternTextures {
  map: THREE.DataTexture | null;
  normalMap: THREE.DataTexture | null;
}

const CACHE = new Map<SwatchPatternId, PatternTextures>();

function toTexture(pixels: Uint8Array, repeat: [number, number], srgb: boolean): THREE.DataTexture {
  const tex = new THREE.DataTexture(pixels as Uint8Array<ArrayBuffer>, PATTERN_TEX_SIZE, PATTERN_TEX_SIZE, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Shared (cached) textures for a swatch pattern. */
export function getPatternTextures(pattern: SwatchPatternId): PatternTextures {
  const hit = CACHE.get(pattern);
  if (hit) return hit;
  const px = generatePatternPixels(pattern);
  const out: PatternTextures = {
    map: px.color ? toTexture(px.color, px.repeat, true) : null,
    normalMap: px.normal ? toTexture(px.normal, px.repeat, false) : null,
  };
  CACHE.set(pattern, out);
  return out;
}
