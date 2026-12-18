/**
 * Minimal lossless PNG codec for heightmaps (spec: "read 16-bit PNGs with a decoder that keeps
 * full precision", because a canvas reduces them to 8-bit and causes stepping).
 *
 * Dependency-free: zlib (de)compression uses the platform's CompressionStream('deflate'),
 * available in every supported browser and in Node 18+ (vitest, bake scripts).
 *
 * Decode: bit depth 8 or 16; colour types grey (0), RGB (2), grey+alpha (4), RGBA (6); all five
 * row filters; non-interlaced. Returns the FIRST channel as 16-bit, which is the height for a
 * greyscale export from Blender or Gaea (8-bit values are widened by 257 so 255 → 65535).
 * `samples` also keeps every channel at its own depth (the splat map reads RGBA from it).
 * Encode: 16-bit greyscale (heightmap bake) and 8-bit RGBA (splat-map bake).
 */

export interface DecodedPng {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  /** First channel of every pixel, row-major from the top row, widened to 0..65535 */
  values: Uint16Array;
  /** Channels per pixel (1 grey, 2 grey+alpha, 3 RGB, 4 RGBA) */
  channels: number;
  /** Every channel of every pixel, interleaved, at the file's own depth (0..255 or 0..65535) */
  samples: Uint16Array;
}

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 4: 2, 6: 4 };

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as unknown as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as unknown as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

export async function decodePng(bytes: Uint8Array): Promise<DecodedPng> {
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== SIGNATURE[i]) throw new Error('Not a PNG file');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat: Uint8Array[] = [];
  while (pos + 8 <= bytes.length) {
    const len = view.getUint32(pos);
    const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
    const body = bytes.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = view.getUint32(pos + 8);
      height = view.getUint32(pos + 12);
      bitDepth = body[8];
      colorType = body[9];
      if (body[12] !== 0) throw new Error('Interlaced PNGs are not supported; export without interlacing');
    } else if (type === 'IDAT') {
      idat.push(body);
    } else if (type === 'IEND') {
      break;
    }
    pos += 12 + len;
  }
  const channels = CHANNELS[colorType];
  if (!channels) throw new Error(`PNG colour type ${colorType} is not supported (use greyscale or RGB)`);
  if (bitDepth !== 8 && bitDepth !== 16) throw new Error(`PNG bit depth ${bitDepth} is not supported (use 8 or 16)`);

  const compressed = new Uint8Array(idat.reduce((n, c) => n + c.length, 0));
  let off = 0;
  for (const c of idat) {
    compressed.set(c, off);
    off += c.length;
  }
  const raw = await inflate(compressed);

  const bpp = (channels * bitDepth) / 8; // bytes per pixel
  const stride = width * bpp;
  if (raw.length < height * (stride + 1)) throw new Error('PNG image data is truncated');
  const prev = new Uint8Array(stride);
  const cur = new Uint8Array(stride);
  const values = new Uint16Array(width * height);
  const samples = new Uint16Array(width * height * channels);

  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    const filter = raw[rowStart];
    for (let i = 0; i < stride; i++) {
      const x = raw[rowStart + 1 + i];
      const a = i >= bpp ? cur[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let v: number;
      switch (filter) {
        case 0: v = x; break;
        case 1: v = x + a; break;
        case 2: v = x + b; break;
        case 3: v = x + ((a + b) >> 1); break;
        case 4: v = x + paeth(a, b, c); break;
        default: throw new Error(`Bad PNG row filter ${filter} on row ${y}`);
      }
      cur[i] = v & 0xff;
    }
    const rowSamples = width * channels;
    for (let k = 0; k < rowSamples; k++) {
      samples[y * rowSamples + k] = bitDepth === 16 ? (cur[k * 2] << 8) | cur[k * 2 + 1] : cur[k];
    }
    for (let px = 0; px < width; px++) {
      const first = samples[(y * width + px) * channels];
      values[y * width + px] = bitDepth === 16 ? first : first * 257;
    }
    prev.set(cur);
  }
  return { width, height, bitDepth, colorType, values, channels, samples };
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + body.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, body.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(body, 8);
  view.setUint32(8 + body.length, crc32(out.subarray(4, 8 + body.length)));
  return out;
}

/**
 * Encodes a 16-bit greyscale PNG. Each row uses the filter with the smallest absolute sum
 * (the usual heuristic), which suits smooth heightmaps. `forceFilter` exists for codec tests.
 */
export async function encodePng16Gray(
  width: number,
  height: number,
  values: Uint16Array,
  forceFilter?: 0 | 1 | 2 | 3 | 4
): Promise<Uint8Array> {
  if (values.length !== width * height) throw new Error('values length does not match width × height');
  const bytes = new Uint8Array(width * height * 2);
  for (let i = 0; i < values.length; i++) {
    bytes[i * 2] = values[i] >> 8;
    bytes[i * 2 + 1] = values[i] & 0xff;
  }
  return encodePng(width, height, 16, 0, 2, bytes, forceFilter);
}

/** Encodes an 8-bit RGBA PNG from interleaved bytes (the splat map: R grass, G dirt, B rock, A sand). */
export async function encodePngRgba8(
  width: number,
  height: number,
  rgba: Uint8Array,
  forceFilter?: 0 | 1 | 2 | 3 | 4
): Promise<Uint8Array> {
  if (rgba.length !== width * height * 4) throw new Error('rgba length does not match width × height × 4');
  return encodePng(width, height, 8, 6, 4, rgba, forceFilter);
}

async function encodePng(
  width: number,
  height: number,
  bitDepth: 8 | 16,
  colorType: 0 | 6,
  bpp: number,
  pixels: Uint8Array,
  forceFilter?: 0 | 1 | 2 | 3 | 4
): Promise<Uint8Array> {
  const stride = width * bpp;
  const raw = new Uint8Array(height * (stride + 1));
  const prev = new Uint8Array(stride);
  const candidate = new Uint8Array(stride);
  const best = new Uint8Array(stride);

  for (let y = 0; y < height; y++) {
    const cur = pixels.subarray(y * stride, (y + 1) * stride);
    let bestFilter = 0;
    let bestScore = Infinity;
    for (let f = 0; f <= 4; f++) {
      if (forceFilter !== undefined && f !== forceFilter) continue;
      let score = 0;
      for (let i = 0; i < stride; i++) {
        const a = i >= bpp ? cur[i - bpp] : 0;
        const b = prev[i];
        const c = i >= bpp ? prev[i - bpp] : 0;
        const pred = f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : paeth(a, b, c);
        const d = (cur[i] - pred) & 0xff;
        candidate[i] = d;
        score += d < 128 ? d : 256 - d;
      }
      if (score < bestScore) {
        bestScore = score;
        bestFilter = f;
        best.set(candidate);
      }
    }
    raw[y * (stride + 1)] = bestFilter;
    raw.set(best, y * (stride + 1) + 1);
    prev.set(cur);
  }

  const ihdr = new Uint8Array(13);
  const hv = new DataView(ihdr.buffer);
  hv.setUint32(0, width);
  hv.setUint32(4, height);
  ihdr[8] = bitDepth;
  ihdr[9] = colorType;
  const parts = [
    new Uint8Array(SIGNATURE),
    chunk('IHDR', ihdr),
    chunk('IDAT', await deflate(raw)),
    chunk('IEND', new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}
