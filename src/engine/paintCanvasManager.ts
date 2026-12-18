import * as THREE from 'three';
import type { WallPaintSnapshot } from '../utils/idbStorage';

interface WallCanvasEntry {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  lengthFt: number;
  heightFt: number;
  isMudded: boolean;
  isPrimed: boolean;
  baseColor: string;
  /** Lightweight 16x8 coverage grid for instant Paint % tracking */
  paintedCells: Uint8Array;
  /** True once primer/paint touched this wall (only dirty walls are exported to saves) */
  dirty: boolean;
}

class PaintCanvasManager {
  private entries = new Map<string, WallCanvasEntry>();
  /** Saved wall paint waiting for its wall canvas to be (re)created */
  private pendingRestores = new Map<string, WallPaintSnapshot>();
  private _generation = 0;

  /**
   * Bumps every clearAll(). WallAssembly includes it in its texture memo deps so walls whose
   * id/props did not change (e.g. reloading the same house) still re-acquire a live canvas.
   */
  get generation(): number {
    return this._generation;
  }

  getOrCreate(
    wallId: string,
    lengthFt: number,
    heightFt: number,
    isMudded: boolean,
    isPrimed: boolean,
    baseColor: string,
    isPreFinished: boolean
  ): THREE.CanvasTexture {
    const existing = this.entries.get(wallId);
    if (existing) {
      // If mudded or primed state changed from outside (e.g. tool click), update surface
      if (existing.isMudded !== isMudded || existing.isPrimed !== isPrimed) {
        existing.isMudded = isMudded;
        existing.isPrimed = isPrimed;
        if (isPrimed) {
          this.applyPrimerCoat(wallId);
        } else if (isMudded) {
          this.drawMudSeams(existing);
          existing.texture.needsUpdate = true;
        } else {
          this.drawRawDrywall(existing);
          existing.texture.needsUpdate = true;
        }
      }
      return existing.texture;
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.min(1024, Math.max(256, Math.round(lengthFt * 36)));
    canvas.height = Math.min(512, Math.max(256, Math.round(heightFt * 36)));
    const ctx = canvas.getContext('2d')!;

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.anisotropy = 4;

    const paintedCells = new Uint8Array(16 * 8);
    if (isPreFinished && isPrimed && isMudded) {
      paintedCells.fill(1);
    }

    const entry: WallCanvasEntry = {
      canvas,
      ctx,
      texture,
      lengthFt,
      heightFt,
      isMudded,
      isPrimed,
      baseColor,
      paintedCells,
      dirty: false,
    };

    if (isPreFinished && isPrimed && isMudded) {
      this.fillSolidPaint(entry, baseColor);
    } else if (isPrimed) {
      this.fillSolidPaint(entry, '#f4f2ee');
    } else if (isMudded) {
      this.drawRawDrywall(entry);
      this.drawMudSeams(entry);
    } else {
      this.drawRawDrywall(entry);
    }

    texture.needsUpdate = true;
    this.entries.set(wallId, entry);

    const pending = this.pendingRestores.get(wallId);
    if (pending) {
      this.pendingRestores.delete(wallId);
      this.applySnapshot(wallId, entry, pending);
    }
    return texture;
  }

  /** Paints a saved PNG snapshot back onto a wall canvas (async image decode) */
  private applySnapshot(wallId: string, entry: WallCanvasEntry, snap: WallPaintSnapshot) {
    entry.baseColor = snap.baseColor;
    entry.dirty = true;
    const cells = snap.cells ?? [];
    for (let i = 0; i < entry.paintedCells.length; i++) {
      entry.paintedCells[i] = cells[i] ? 1 : 0;
    }
    const img = new Image();
    img.onload = () => {
      // Entry may have been cleared/replaced while decoding
      if (this.entries.get(wallId) !== entry) return;
      entry.ctx.clearRect(0, 0, entry.canvas.width, entry.canvas.height);
      entry.ctx.drawImage(img, 0, 0, entry.canvas.width, entry.canvas.height);
      entry.texture.needsUpdate = true;
    };
    img.src = snap.dataUrl;
  }

  /** Exports every primed/painted wall canvas as a PNG data URL for permanent saving */
  exportAllPaint(): Record<string, WallPaintSnapshot> {
    const out: Record<string, WallPaintSnapshot> = {};
    this.entries.forEach((entry, wallId) => {
      if (!entry.dirty) return;
      try {
        out[wallId] = {
          dataUrl: entry.canvas.toDataURL('image/png'),
          cells: Array.from(entry.paintedCells),
          baseColor: entry.baseColor,
        };
      } catch {
        // Canvas export failure should never block saving the rest of the build
      }
    });
    // Walls not rendered since load still carry their saved paint forward
    this.pendingRestores.forEach((snap, wallId) => {
      if (!out[wallId]) out[wallId] = snap;
    });
    return out;
  }

  /**
   * Queues saved wall paint to be restored. Call after clearAll(): each wall's PNG is drawn
   * onto its canvas as soon as WallAssembly re-creates it (or immediately if it already exists).
   */
  restoreAllPaint(snapshots: Record<string, WallPaintSnapshot> | undefined) {
    this.pendingRestores.clear();
    if (!snapshots) return;
    for (const [wallId, snap] of Object.entries(snapshots)) {
      const entry = this.entries.get(wallId);
      if (entry) {
        this.applySnapshot(wallId, entry, snap);
      } else {
        this.pendingRestores.set(wallId, snap);
      }
    }
  }

  private drawRawDrywall(entry: WallCanvasEntry) {
    const { ctx, canvas, lengthFt } = entry;
    // Pale warm gypsum board gray-beige
    ctx.fillStyle = '#ddd7cc';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle paper grain
    ctx.fillStyle = 'rgba(130, 120, 105, 0.05)';
    for (let i = 0; i < 180; i++) {
      const x = (i * 73) % canvas.width;
      const y = (i * 41) % canvas.height;
      ctx.fillRect(x, y, 6, 3);
    }

    // 4-foot vertical panel seams
    const panelCount = Math.ceil(lengthFt / 4);
    ctx.strokeStyle = '#9c9488';
    ctx.lineWidth = 3;
    for (let i = 1; i < panelCount; i++) {
      const u = (i * 4) / lengthFt;
      const x = u * canvas.width;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }

    // Horizontal middle seam if taller than 8ft
    if (entry.heightFt > 8) {
      const y = (1 - 8 / entry.heightFt) * canvas.height;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }

    // Drywall screw dimples every 16" (1.333 ft)
    ctx.fillStyle = '#6f6a63';
    const studSpacingFt = 16 / 12;
    for (let dist = studSpacingFt; dist < lengthFt - 0.3; dist += studSpacingFt) {
      const x = (dist / lengthFt) * canvas.width;
      for (let row = 1; row <= 5; row++) {
        const y = (row / 6) * canvas.height;
        ctx.beginPath();
        ctx.arc(x, y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawMudSeams(entry: WallCanvasEntry) {
    const { ctx, canvas, lengthFt } = entry;
    const panelCount = Math.ceil(lengthFt / 4);

    // Feathered bright white joint compound over vertical seams
    for (let i = 1; i < panelCount; i++) {
      const u = (i * 4) / lengthFt;
      const x = u * canvas.width;
      const grad = ctx.createLinearGradient(x - 26, 0, x + 26, 0);
      grad.addColorStop(0, 'rgba(246, 244, 238, 0)');
      grad.addColorStop(0.25, 'rgba(246, 244, 238, 0.92)');
      grad.addColorStop(0.5, 'rgba(250, 248, 243, 0.98)');
      grad.addColorStop(0.75, 'rgba(246, 244, 238, 0.92)');
      grad.addColorStop(1, 'rgba(246, 244, 238, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x - 26, 0, 52, canvas.height);
    }

    // Mud dabs over screw dimples
    ctx.fillStyle = 'rgba(248, 246, 240, 0.92)';
    const studSpacingFt = 16 / 12;
    for (let dist = studSpacingFt; dist < lengthFt - 0.3; dist += studSpacingFt) {
      const x = (dist / lengthFt) * canvas.width;
      for (let row = 1; row <= 5; row++) {
        const y = (row / 6) * canvas.height;
        ctx.beginPath();
        ctx.ellipse(x, y, 6, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private fillSolidPaint(entry: WallCanvasEntry, color: string) {
    const { ctx, canvas } = entry;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle cozy stipple texture
    ctx.fillStyle = 'rgba(255,255,255,0.035)';
    for (let i = 0; i < 240; i++) {
      const x = (i * 97) % canvas.width;
      const y = (i * 53) % canvas.height;
      ctx.fillRect(x, y, 5, 5);
    }
  }

  applyPrimerCoat(wallId: string) {
    const entry = this.entries.get(wallId);
    if (!entry) return;
    entry.isPrimed = true;
    entry.dirty = true;
    this.fillSolidPaint(entry, '#f6f4ef');
    entry.texture.needsUpdate = true;
  }

  fillWallColor(wallId: string, color: string, isPrimed: boolean): number {
    const entry = this.entries.get(wallId);
    if (!entry) return 0;
    this.fillSolidPaint(entry, color);
    entry.paintedCells.fill(1);
    if (!isPrimed) {
      // Unprimed "flashing" effect: faint ghosting of seams
      entry.ctx.fillStyle = 'rgba(255,255,255,0.14)';
      const panelCount = Math.ceil(entry.lengthFt / 4);
      for (let i = 1; i < panelCount; i++) {
        const x = ((i * 4) / entry.lengthFt) * entry.canvas.width;
        entry.ctx.fillRect(x - 16, 0, 32, entry.canvas.height);
      }
    }
    entry.baseColor = color;
    entry.dirty = true;
    entry.texture.needsUpdate = true;
    return 100;
  }

  getCoveragePct(wallId: string): number {
    const entry = this.entries.get(wallId);
    if (!entry) return 0;
    let count = 0;
    for (let i = 0; i < entry.paintedCells.length; i++) {
      if (entry.paintedCells[i]) count++;
    }
    return Math.round((count / entry.paintedCells.length) * 100);
  }

  paintStroke(
    wallId: string,
    u: number,
    v: number,
    color: string,
    tool: 'paintbrush' | 'roller' | 'primer',
    isPrimed: boolean,
    prevUV?: [number, number] | null
  ): number {
    const entry = this.entries.get(wallId);
    if (!entry) return 0;

    const { ctx, canvas } = entry;
    const cx = u * canvas.width;
    const cy = (1 - v) * canvas.height;
    const drawColor = tool === 'primer' ? '#f6f4ef' : color;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const hasPrev = prevUV && Math.hypot(u - prevUV[0], v - prevUV[1]) < 0.25;
    const px = hasPrev ? prevUV[0] * canvas.width : cx;
    const py = hasPrev ? (1 - prevUV[1]) * canvas.height : cy;

    if (tool === 'roller') {
      ctx.globalAlpha = isPrimed ? 0.92 : 0.56;
      ctx.strokeStyle = drawColor;
      ctx.lineWidth = 46;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(cx, cy + 0.1);
      ctx.stroke();
    } else if (tool === 'primer') {
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = '#f6f4ef';
      ctx.lineWidth = 44;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(cx, cy + 0.1);
      ctx.stroke();
    } else {
      // Silky precision paintbrush stroke
      ctx.globalAlpha = isPrimed ? 0.92 : 0.6;
      ctx.strokeStyle = drawColor;
      ctx.lineWidth = 22;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(cx, cy + 0.1);
      ctx.stroke();
    }

    ctx.restore();
    entry.dirty = true;
    entry.texture.needsUpdate = true;

    // Mark painted coverage cells around (u, v)
    if (tool === 'paintbrush' || tool === 'roller') {
      const gx = Math.max(0, Math.min(15, Math.floor(u * 16)));
      const gy = Math.max(0, Math.min(7, Math.floor(v * 8)));
      const rad = tool === 'roller' ? 1 : 0;
      for (let dy = -rad; dy <= rad; dy++) {
        for (let dx = -rad; dx <= rad; dx++) {
          const nx = gx + dx;
          const ny = gy + dy;
          if (nx >= 0 && nx < 16 && ny >= 0 && ny < 8) {
            entry.paintedCells[ny * 16 + nx] = 1;
          }
        }
      }
    }

    return this.getCoveragePct(wallId);
  }

  clearAll() {
    this.entries.forEach((e) => e.texture.dispose());
    this.entries.clear();
    this.pendingRestores.clear();
    this._generation++;
  }

  removeWall(wallId: string) {
    const e = this.entries.get(wallId);
    if (e) {
      e.texture.dispose();
      this.entries.delete(wallId);
    }
  }
}

export const paintCanvasManager = new PaintCanvasManager();
