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

/** Paints a slightly-worn warm analog automotive gauge background with subtle aged patina & glass vignette. */
function paintWornAnalogDialBase(ctx: CanvasRenderingContext2D, tintInner: string): void {
  const cx = 128;
  const cy = 128;

  // Warm charcoal-patina analog face (not flat digital black)
  const bg = ctx.createRadialGradient(cx - 10, cy - 14, 12, cx, cy, 124);
  bg.addColorStop(0, tintInner);
  bg.addColorStop(0.68, '#1b1c1f');
  bg.addColorStop(0.92, '#121214');
  bg.addColorStop(1, '#2a2622');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(cx, cy, 124, 0, Math.PI * 2);
  ctx.fill();

  // Subtle worn grain speckles & aged concentric brush rings
  ctx.strokeStyle = 'rgba(255, 232, 195, 0.045)';
  ctx.lineWidth = 1.5;
  for (let r = 34; r <= 108; r += 18) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(235, 210, 175, 0.05)';
  for (let i = 0; i < 42; i++) {
    const a = i * 2.399;
    const rad = 22 + ((i * 37) % 90);
    ctx.fillRect(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, 2, 2);
  }

  // Brushed vintage bezel ring + subtle curved glass reflection arc at top-left
  ctx.strokeStyle = '#9a9286';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, 120, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 245, 225, 0.14)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, 112, Math.PI * 1.12, Math.PI * 1.62);
  ctx.stroke();
}

/** Backlit 0–60 MPH warm analog speedometer with contrasting emerald/amber/crimson zones. */
export function getSpeedometerDialTexture(): THREE.CanvasTexture | null {
  if (cachedSpeedoTex) return cachedSpeedoTex;
  const c = makeDialCanvas();
  if (!c) return null;
  const { canvas, ctx } = c;
  const cx = 128;
  const cy = 128;

  paintWornAnalogDialBase(ctx, '#282622');

  // Contrasting analog speed zones: teal cruise (0–35), warm amber (35–50), crimson high-speed (50–60)
  const arc = (v0: number, v1: number, color: string) => {
    const a0 = ((-130 + (v0 / 60) * 260 - 90) * Math.PI) / 180;
    const a1 = ((-130 + (v1 / 60) * 260 - 90) * Math.PI) / 180;
    ctx.strokeStyle = color;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(cx, cy, 108, a0, a1);
    ctx.stroke();
  };
  arc(0, 35, 'rgba(52, 211, 153, 0.55)');
  arc(35, 50, 'rgba(251, 191, 36, 0.72)');
  arc(50, 60, 'rgba(239, 68, 68, 0.85)');

  for (let mph = 0; mph <= 60; mph += 5) {
    const frac = mph / 60;
    const rad = ((-130 + frac * 260 - 90) * Math.PI) / 180;
    const major = mph % 10 === 0;
    ctx.strokeStyle = mph >= 50 ? '#f87171' : mph >= 35 ? '#fcd34d' : '#f5ebd6';
    ctx.lineWidth = major ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * (major ? 84 : 93), cy + Math.sin(rad) * (major ? 84 : 93));
    ctx.lineTo(cx + Math.cos(rad) * 105, cy + Math.sin(rad) * 105);
    ctx.stroke();

    if (major) {
      ctx.fillStyle = mph >= 50 ? '#fca5a5' : '#f7ead0';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(mph), cx + Math.cos(rad) * 66, cy + Math.sin(rad) * 66);
    }
  }

  // Vintage mechanical odometer window + warm amber MPH label
  ctx.fillStyle = '#0d0e10';
  ctx.fillRect(cx - 34, 154, 68, 18);
  ctx.strokeStyle = '#575047';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(cx - 34, 154, 68, 18);
  ctx.fillStyle = '#e7dec8';
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('042819', cx, 164);

  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('MPH', cx, 192);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedSpeedoTex = tex;
  return tex;
}

/** Backlit 0–7 (x1000 RPM) warm analog tachometer with green eco band, amber shift & crimson redline. */
export function getTachometerDialTexture(): THREE.CanvasTexture | null {
  if (cachedTachTex) return cachedTachTex;
  const c = makeDialCanvas();
  if (!c) return null;
  const { canvas, ctx } = c;
  const cx = 128;
  const cy = 128;

  paintWornAnalogDialBase(ctx, '#262421');

  const arc = (v0: number, v1: number, color: string) => {
    const a0 = ((-130 + (v0 / 7) * 260 - 90) * Math.PI) / 180;
    const a1 = ((-130 + (v1 / 7) * 260 - 90) * Math.PI) / 180;
    ctx.strokeStyle = color;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(cx, cy, 104, a0, a1);
    ctx.stroke();
  };
  arc(1.0, 3.5, 'rgba(52, 211, 153, 0.55)');
  arc(4.5, 5.5, 'rgba(251, 191, 36, 0.78)');
  arc(5.5, 7.0, 'rgba(239, 68, 68, 0.90)');

  for (let k = 0; k <= 7; k++) {
    const rad = ((-130 + (k / 7) * 260 - 90) * Math.PI) / 180;
    ctx.strokeStyle = k >= 6 ? '#f87171' : k >= 5 ? '#fcd34d' : '#f5ebd6';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * 84, cy + Math.sin(rad) * 84);
    ctx.lineTo(cx + Math.cos(rad) * 106, cy + Math.sin(rad) * 106);
    ctx.stroke();

    ctx.fillStyle = k >= 6 ? '#fca5a5' : '#f7ead0';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(k), cx + Math.cos(rad) * 66, cy + Math.sin(rad) * 66);
  }

  ctx.fillStyle = '#6ee7b7';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('RPM x1000', cx, 186);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedTachTex = tex;
  return tex;
}

/** Backlit E — 1/2 — F warm analog fuel gauge with crimson reserve, amber mid & emerald full band. */
export function getFuelDialTexture(): THREE.CanvasTexture | null {
  if (cachedFuelTex) return cachedFuelTex;
  const c = makeDialCanvas();
  if (!c) return null;
  const { canvas, ctx } = c;
  const cx = 128;
  const cy = 128;

  paintWornAnalogDialBase(ctx, '#262320');

  const arc = (f0: number, f1: number, color: string) => {
    const a0 = ((-120 + f0 * 240 - 90) * Math.PI) / 180;
    const a1 = ((-120 + f1 * 240 - 90) * Math.PI) / 180;
    ctx.strokeStyle = color;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(cx, cy, 102, a0, a1);
    ctx.stroke();
  };
  arc(0, 0.2, 'rgba(239, 68, 68, 0.90)');
  arc(0.2, 0.5, 'rgba(251, 191, 36, 0.65)');
  arc(0.5, 1.0, 'rgba(74, 222, 128, 0.62)');

  const marks: [number, string][] = [
    [0, 'E'],
    [0.25, ''],
    [0.5, '½'],
    [0.75, ''],
    [1, 'F'],
  ];
  for (const [frac, label] of marks) {
    const rad = ((-120 + frac * 240 - 90) * Math.PI) / 180;
    ctx.strokeStyle = frac <= 0.2 ? '#f87171' : '#f5ebd6';
    ctx.lineWidth = label ? 5 : 2.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * 82, cy + Math.sin(rad) * 82);
    ctx.lineTo(cx + Math.cos(rad) * 106, cy + Math.sin(rad) * 106);
    ctx.stroke();
    if (label) {
      ctx.fillStyle = label === 'E' ? '#fca5a5' : label === 'F' ? '#86efac' : '#fde68a';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, cx + Math.cos(rad) * 60, cy + Math.sin(rad) * 60);
    }
  }

  ctx.fillStyle = '#fcd34d';
  ctx.font = 'bold 17px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('FUEL', cx, 188);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedFuelTex = tex;
  return tex;
}

/** Draws a real warm backlit DIN car stereo LCD screen onto a reusable canvas. */
export function drawRadioFaceplate(
  ctx: CanvasRenderingContext2D,
  stationIndex: number,
  animPhase: number
): void {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const station = getRadioStation(stationIndex);
  const isOn = station.id !== 'off';

  ctx.fillStyle = '#151413';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#47423c';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  ctx.fillStyle = isOn ? '#112229' : '#121315';
  ctx.fillRect(14, 12, w - 28, h - 38);
  ctx.strokeStyle = isOn ? '#f59e0b' : '#2c2926';
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 12, w - 28, h - 38);

  if (!isOn) {
    ctx.fillStyle = '#6b655d';
    ctx.font = 'bold 22px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('RADIO OFF', w / 2, h / 2 - 12);
    ctx.font = '11px sans-serif';
    ctx.fillText('PRESS R OR CLICK TO TUNE', w / 2, h / 2 + 12);
  } else {
    ctx.fillStyle = '#fcd34d';
    ctx.font = 'bold 28px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(station.freq, 26, 40);

    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('STEREO · FM', w - 24, 28);

    ctx.fillStyle = '#f5ebd6';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(station.name.toUpperCase(), 26, 68);

    const barCount = 7;
    for (let i = 0; i < barCount; i++) {
      const level = 0.25 + 0.75 * Math.abs(Math.sin(animPhase * 4.2 + i * 0.95));
      const bh = Math.round(level * 28);
      const bx = w - 88 + i * 9;
      const by = 78 - bh;
      ctx.fillStyle = level > 0.78 ? '#ef4444' : level > 0.5 ? '#fbbf24' : '#34d399';
      ctx.fillRect(bx, by, 6, bh);
    }
  }

  for (let i = 1; i <= 4; i++) {
    const bx = 22 + (i - 1) * 56;
    const active = stationIndex === i;
    ctx.fillStyle = active ? '#d97706' : '#262320';
    ctx.fillRect(bx, h - 22, 46, 14);
    ctx.fillStyle = active ? '#ffffff' : '#a8a095';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i), bx + 23, h - 15);
  }
}
