import * as THREE from 'three';

export type VehicleLedSymbolId = 'solid' | 'halo' | 'chevron' | 'star' | 'bolt' | 'smile';

export interface VehicleLedSymbolSpec {
  id: VehicleLedSymbolId;
  label: string;
  icon: string;
  glowColor: string;
}

export const VEHICLE_LED_SYMBOLS: readonly VehicleLedSymbolSpec[] = [
  { id: 'solid', label: 'Solid Beam', icon: '⚪', glowColor: '#fff8e7' },
  { id: 'halo', label: 'Halo Ring', icon: '⭕', glowColor: '#e0f2fe' },
  { id: 'chevron', label: 'Sport Chevron', icon: '⏩', glowColor: '#fef08a' },
  { id: 'star', label: 'Star Emblem', icon: '⭐', glowColor: '#fde047' },
  { id: 'bolt', label: 'Turbo Bolt', icon: '⚡', glowColor: '#38bdf8' },
  { id: 'smile', label: 'Cozy Eyes', icon: '😊', glowColor: '#fed7aa' },
];

/** Brightness steps: 0 = Off, 0.35 = Low Beam, 0.75 = High Beam, 1.25 = Max Off-Road Boost. */
export const VEHICLE_LED_BRIGHTNESS_STEPS = [0, 0.35, 0.75, 1.25] as const;

export function getVehicleLedBrightnessLabel(on: boolean, dimmerLevel = 1): string {
  if (!on || dimmerLevel <= 0.05) return 'Off';
  if (dimmerLevel <= 0.45) return 'Low';
  if (dimmerLevel <= 0.9) return 'High';
  return 'Max';
}

export function nextVehicleLedBrightness(
  currentOn: boolean,
  currentLevel = 0.75
): { on: boolean; dimmerLevel: number; label: string } {
  if (!currentOn || currentLevel <= 0.05) {
    return { on: true, dimmerLevel: 0.35, label: 'Low Beam (35%)' };
  }
  if (currentLevel <= 0.45) {
    return { on: true, dimmerLevel: 0.75, label: 'High Beam (75%)' };
  }
  if (currentLevel <= 0.9) {
    return { on: true, dimmerLevel: 1.25, label: 'Max Boost (100%)' };
  }
  return { on: false, dimmerLevel: 0.75, label: 'Off' };
}

export function nextVehicleLedSymbol(current?: VehicleLedSymbolId): VehicleLedSymbolSpec {
  const idx = VEHICLE_LED_SYMBOLS.findIndex((s) => s.id === (current ?? 'solid'));
  return VEHICLE_LED_SYMBOLS[(idx + 1) % VEHICLE_LED_SYMBOLS.length];
}

export function getVehicleLedSymbolSpec(id?: VehicleLedSymbolId): VehicleLedSymbolSpec {
  return VEHICLE_LED_SYMBOLS.find((s) => s.id === id) ?? VEHICLE_LED_SYMBOLS[0];
}

const textureCache = new Map<VehicleLedSymbolId, THREE.CanvasTexture>();

/** Generates a cached crisp glowing 128×128 symbol texture for vehicle LED lenses. */
export function getVehicleLedSymbolTexture(symbol: VehicleLedSymbolId): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const cached = textureCache.get(symbol);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const spec = getVehicleLedSymbolSpec(symbol);
  ctx.fillStyle = '#090b10';
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = spec.glowColor;
  ctx.fillStyle = spec.glowColor;
  ctx.shadowColor = spec.glowColor;
  ctx.shadowBlur = 12;
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (symbol === 'solid') {
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 58);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.65, spec.glowColor);
    grad.addColorStop(1, '#475569');
    ctx.fillStyle = grad;
    ctx.fillRect(8, 8, 112, 112);
  } else if (symbol === 'halo') {
    ctx.beginPath();
    ctx.arc(64, 64, 42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(64, 64, 14, 0, Math.PI * 2);
    ctx.fill();
  } else if (symbol === 'chevron') {
    for (const ox of [-18, 14]) {
      ctx.beginPath();
      ctx.moveTo(46 + ox, 26);
      ctx.lineTo(78 + ox, 64);
      ctx.lineTo(46 + ox, 102);
      ctx.stroke();
    }
  } else if (symbol === 'star') {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 44 : 18;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const x = 64 + Math.cos(a) * r;
      const y = 64 + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  } else if (symbol === 'bolt') {
    ctx.beginPath();
    ctx.moveTo(74, 16);
    ctx.lineTo(36, 68);
    ctx.lineTo(62, 68);
    ctx.lineTo(52, 112);
    ctx.lineTo(94, 58);
    ctx.lineTo(66, 58);
    ctx.closePath();
    ctx.fill();
  } else if (symbol === 'smile') {
    // Cozy Nintendo happy arc ^
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(64, 78, 36, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  textureCache.set(symbol, tex);
  return tex;
}

/** Headlights automatically turn off after 1 minute (60,000 ms) of the vehicle being turned off. */
export const VEHICLE_LIGHTS_AUTO_OFF_MS = 60_000;

/** Interior cab dome light automatically turns off 5 seconds (5,000 ms) after the vehicle starts. */
export const CAB_DOME_AUTO_OFF_MS = 5_000;

/** Returns UIDs of vehicles whose auto-off cab dome light timer has expired. */
export function findExpiredCabDomeLights(
  items: readonly {
    uid: string;
    specId: string;
    cabLightOn?: boolean;
    cabLightAutoOffAtMs?: number;
  }[],
  nowMs: number
): string[] {
  const expired: string[] = [];
  for (const item of items) {
    if (!item.specId.startsWith('base_chassis_')) continue;
    if (!item.cabLightOn) continue;
    if (typeof item.cabLightAutoOffAtMs === 'number' && nowMs >= item.cabLightAutoOffAtMs) {
      expired.push(item.uid);
    }
  }
  return expired;
}

/** Returns UIDs of parked vehicles whose headlights have been on for >= 1 minute since engine-off. */
export function findExpiredParkedVehicleLights(
  items: readonly {
    uid: string;
    specId: string;
    partStates: Readonly<Record<string, boolean>>;
    engineOffAtMs?: number;
  }[],
  drivingVehicleUid: string | null,
  nowMs: number
): string[] {
  const expired: string[] = [];
  for (const item of items) {
    if (!item.specId.startsWith('base_chassis_')) continue;
    if (item.uid === drivingVehicleUid) continue;
    if (!item.partStates.Lamp_Bulb_Emissive) continue;
    if (typeof item.engineOffAtMs === 'number' && nowMs - item.engineOffAtMs >= VEHICLE_LIGHTS_AUTO_OFF_MS) {
      expired.push(item.uid);
    }
  }
  return expired;
}

const haloCache = new Map<string, THREE.CanvasTexture>();

/** Soft radial glow halo texture for physical lit LED headlight lenses. */
export function getHeadlightLensHaloTexture(colorHex: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const cached = haloCache.get(colorHex);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.28, colorHex);
  grad.addColorStop(0.65, `${colorHex}55`);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  haloCache.set(colorHex, tex);
  return tex;
}

/**
 * Soft Fresnel-faded volumetric headlight beam ShaderMaterial:
 * - Edges fade smoothly to 0 via view-normal Fresnel (zero hard cone edges)
 * - Longitudinal gradient fades smoothly to 0 away from the lens (zero hard end cutoff)
 */
export function createSoftBeamShaderMaterial(colorHex: string, opacity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vNormalView = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vec3 viewDir = normalize(vViewPos);
        // Smooth edge feathering: 0 at grazing silhouette edges, 1 down beam core
        float fresnel = pow(abs(dot(normalize(vNormalView), viewDir)), 2.4);
        // Cone UV.y = 1.0 at apex (headlight lens), 0.0 at far base
        float nearFade = smoothstep(1.0, 0.86, vUv.y);
        float farFade = pow(clamp(vUv.y, 0.0, 1.0), 1.9);
        float alpha = fresnel * nearFade * farFade * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}
