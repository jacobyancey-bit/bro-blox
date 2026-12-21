import * as THREE from 'three';
import { getRadioStation } from './vehicleRadio';

let cachedSpeedoTex: THREE.CanvasTexture | null = null;
let cachedTachTex: THREE.CanvasTexture | null = null;
let cachedFuelTex: THREE.CanvasTexture | null = null;

function makeDialCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return { canvas, ctx };
}

/** Backlit 0–60 MPH automotive speedometer dial face texture. */
export function getSpeedometerDialTexture(): THREE.CanvasTexture | null {
  if (cachedSpeedoTex) return cachedSpeedoTex;
  const c = makeDialCanvas();
  if (!c) return null;
  const { canvas, ctx } = c;
  const cx = 128;
  const cy = 128;

  // Dark matte dial face + metallic bezel ring
  const bg = ctx.createRadialGradient(cx, cy, 16, cx, cy, 122);
  bg.addColorStop(0, '#1e242b');
  bg.addColorStop(0.85, '#111418');
  bg.addColorStop(1, '#2d333b');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(cx, cy, 124, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#9ca3af';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, 120, 0, Math.PI * 2);
  ctx.stroke();

  // Ticks from -130° to +130° (0 to 60 MPH)
  for (let mph = 0; mph <= 60; mph += 5) {
    const frac = mph / 60;
    const deg = -130 + frac * 260 - 90;
    const rad = (deg * Math.PI) / 180;
    const major = mph % 10 === 0;
    const rOuter = 108;
    const rInner = major ? 88 : 96;
    ctx.strokeStyle = mph >= 50 ? '#f87171' : '#f8fafc';
    ctx.lineWidth = major ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * rInner, cy + Math.sin(rad) * rInner);
    ctx.lineTo(cx + Math.cos(rad) * rOuter, cy + Math.sin(rad) * rOuter);
    ctx.stroke();

    if (major) {
      const rTxt = 70;
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(mph), cx + Math.cos(rad) * rTxt, cy + Math.sin(rad) * rTxt);
    }
  }

  ctx.fillStyle = '#93c5fd';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('MPH', cx, 184);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedSpeedoTex = tex;
  return tex;
}

/** Backlit 0–7 (x1000 RPM) tachometer dial face texture with redline arc. */
export function getTachometerDialTexture(): THREE.CanvasTexture | null {
  if (cachedTachTex) return cachedTachTex;
  const c = makeDialCanvas();
  if (!c) return null;
  const { canvas, ctx } = c;
  const cx = 128;
  const cy = 128;

  ctx.fillStyle = '#12161b';
  ctx.beginPath();
  ctx.arc(cx, cy, 124, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#9ca3af';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, 120, 0, Math.PI * 2);
  ctx.stroke();

  // Redline zone (5.5 to 7k)
  const startRed = ((-130 + (5.5 / 7) * 260 - 90) * Math.PI) / 180;
  const endRed = ((-130 + 260 - 90) * Math.PI) / 180;
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, 102, startRed, endRed);
  ctx.stroke();

  for (let k = 0; k <= 7; k++) {
    const frac = k / 7;
    const rad = ((-130 + frac * 260 - 90) * Math.PI) / 180;
    ctx.strokeStyle = k >= 6 ? '#f87171' : '#f8fafc';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * 86, cy + Math.sin(rad) * 86);
    ctx.lineTo(cx + Math.cos(rad) * 108, cy + Math.sin(rad) * 108);
    ctx.stroke();

    ctx.fillStyle = k >= 6 ? '#fca5a5' : '#f8fafc';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(k), cx + Math.cos(rad) * 68, cy + Math.sin(rad) * 68);
  }

  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('RPM x1000', cx, 184);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedTachTex = tex;
  return tex;
}

/** Backlit E — 1/2 — F fuel gauge dial face texture. */
export function getFuelDialTexture(): THREE.CanvasTexture | null {
  if (cachedFuelTex) return cachedFuelTex;
  const c = makeDialCanvas();
  if (!c) return null;
  const { canvas, ctx } = c;
  const cx = 128;
  const cy = 128;

  ctx.fillStyle = '#12161b';
  ctx.beginPath();
  ctx.arc(cx, cy, 124, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#9ca3af';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, 120, 0, Math.PI * 2);
  ctx.stroke();

  // Reserve red arc near E
  const eStart = ((-120 - 90) * Math.PI) / 180;
  const eEnd = ((-120 + 0.18 * 240 - 90) * Math.PI) / 180;
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, 102, eStart, eEnd);
  ctx.stroke();

  const marks: [number, string][] = [
    [0, 'E'],
    [0.25, ''],
    [0.5, '½'],
    [0.75, ''],
    [1, 'F'],
  ];
  for (const [frac, label] of marks) {
    const rad = ((-120 + frac * 240 - 90) * Math.PI) / 180;
    ctx.strokeStyle = frac <= 0.18 ? '#f87171' : '#f8fafc';
    ctx.lineWidth = label ? 5 : 2.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * 84, cy + Math.sin(rad) * 84);
    ctx.lineTo(cx + Math.cos(rad) * 108, cy + Math.sin(rad) * 108);
    ctx.stroke();
    if (label) {
      ctx.fillStyle = label === 'E' ? '#f87171' : '#86efac';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, cx + Math.cos(rad) * 62, cy + Math.sin(rad) * 62);
    }
  }

  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('FUEL', cx, 188);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedFuelTex = tex;
  return tex;
}

/** Draws a real backlit DIN car stereo LCD screen onto a reusable canvas. */
export function drawRadioFaceplate(
  ctx: CanvasRenderingContext2D,
  stationIndex: number,
  animPhase: number
): void {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const station = getRadioStation(stationIndex);
  const isOn = station.id !== 'off';

  // Dark DIN stereo housing background
  ctx.fillStyle = '#0f1318';
  ctx.fillRect(0, 0, w, h);

  // Subtle brushed aluminum inner border
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  // LCD screen inset
  ctx.fillStyle = isOn ? '#082032' : '#0b1117';
  ctx.fillRect(14, 12, w - 28, h - 38);
  ctx.strokeStyle = isOn ? '#38bdf8' : '#1e293b';
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 12, w - 28, h - 38);

  if (!isOn) {
    ctx.fillStyle = '#475569';
    ctx.font = 'bold 24px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('RADIO OFF', w / 2, h / 2 - 12);
    ctx.font = '12px sans-serif';
    ctx.fillText('PRESS R OR CLICK TO TUNE', w / 2, h / 2 + 12);
  } else {
    // Glowing VFD frequency readout
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 30px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(station.freq, 26, 40);

    // STEREO badge
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('STEREO · FM', w - 24, 28);

    // Station name
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(station.name.toUpperCase(), 26, 68);

    // Animated equalizer bars on the right
    const barCount = 7;
    for (let i = 0; i < barCount; i++) {
      const level = 0.25 + 0.75 * Math.abs(Math.sin(animPhase * 4.2 + i * 0.95));
      const bh = Math.round(level * 30);
      const bx = w - 88 + i * 9;
      const by = 78 - bh;
      ctx.fillStyle = level > 0.78 ? '#fbbf24' : '#38bdf8';
      ctx.fillRect(bx, by, 6, bh);
    }
  }

  // Bottom backlit preset buttons (1 2 3 4)
  for (let i = 1; i <= 4; i++) {
    const bx = 22 + (i - 1) * 56;
    const active = stationIndex === i;
    ctx.fillStyle = active ? '#0284c7' : '#1e293b';
    ctx.fillRect(bx, h - 22, 46, 14);
    ctx.fillStyle = active ? '#ffffff' : '#94a3b8';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i), bx + 23, h - 15);
  }
}
