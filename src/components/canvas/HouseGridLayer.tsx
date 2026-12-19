import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Grid, Html } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import { useGameStore } from '../../store/useGameStore';
import { commitGridRect, isGridTool, useGridEditStore } from '../../store/useGridEditStore';
import { resolveRenderGrid } from '../../engine/flooringAutoRules';
import {
  FLOOR_LIFT_FT,
  FOOTING_OVERHANG_FT,
  SLAB_BOTTOM_Y,
  cellKey,
  parseKey,
  topOfKind,
  worldToCell,
} from '../../engine/houseGrid';
import { AUTO_FLOOR_RULES, FLOORING_CATALOG, FlooringDef } from '../../data/flooringCatalog';
import type { FlooringId, HouseGrid } from '../../types/houseGrid';

// ── Geometry: one merged mesh for all concrete squares, one per flooring type ──
// UVs are world-aligned (feet / repeat size) so patterns run across squares
// seamlessly instead of repeating identically inside every square.

class QuadBuilder {
  pos: number[] = [];
  nrm: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  constructor(private uvScaleFt: number) {}
  /** Four corners in order; normal n; UVs projected from the axis the quad faces. */
  quad(p: [number, number, number][], n: [number, number, number]) {
    const base = this.pos.length / 3;
    for (const [x, y, z] of p) {
      this.pos.push(x, y, z);
      this.nrm.push(...n);
      if (Math.abs(n[1]) > 0.5) this.uv.push(x / this.uvScaleFt, z / this.uvScaleFt);
      else if (Math.abs(n[0]) > 0.5) this.uv.push(z / this.uvScaleFt, y / this.uvScaleFt);
      else this.uv.push(x / this.uvScaleFt, y / this.uvScaleFt);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  /** Horizontal rectangle facing up. */
  top(x0: number, z0: number, x1: number, z1: number, y: number) {
    this.quad([[x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0]], [0, 1, 0]);
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

export function buildSlabGeometry(grid: HouseGrid): THREE.BufferGeometry {
  const r = grid.resolutionFt;
  const OH = FOOTING_OVERHANG_FT;
  const B = SLAB_BOTTOM_Y;
  const q = new QuadBuilder(4);
  const has = (ix: number, iz: number) => grid.slab[cellKey(ix, iz)];

  for (const [k, kind] of Object.entries(grid.slab)) {
    const [ix, iz] = parseKey(k);
    const y = topOfKind(kind);
    const x0 = ix * r, x1 = x0 + r, z0 = iz * r, z1 = z0 + r;
    q.top(x0, z0, x1, z1, y);

    // [dx, dz, edge coordinate, outward normal]
    const sides: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const [dx, dz] of sides) {
      const nKind = has(ix + dx, iz + dz);
      if (nKind) {
        const ny = topOfKind(nKind);
        if (ny < y - 1e-6) {
          // step down to a lower neighbour (slab → porch)
          if (dx) {
            const xe = dx < 0 ? x0 : x1;
            q.quad([[xe, y, z0], [xe, ny, z0], [xe, ny, z1], [xe, y, z1]], [dx, 0, 0]);
          } else {
            const ze = dz < 0 ? z0 : z1;
            q.quad([[x0, y, ze], [x0, ny, ze], [x1, ny, ze], [x1, y, ze]], [0, 0, dz]);
          }
        }
        continue;
      }
      // exposed edge: overhang lip + side face down to the footing
      if (dx) {
        const xe = dx < 0 ? x0 - OH : x1 + OH;
        q.top(Math.min(xe, dx < 0 ? x0 : x1), z0, Math.max(xe, dx < 0 ? x0 : x1), z1, y);
        q.quad([[xe, y, z0], [xe, B, z0], [xe, B, z1], [xe, y, z1]], [dx, 0, 0]);
      } else {
        const ze = dz < 0 ? z0 - OH : z1 + OH;
        q.top(x0, Math.min(ze, dz < 0 ? z0 : z1), x1, Math.max(ze, dz < 0 ? z0 : z1), y);
        q.quad([[x0, y, ze], [x0, B, ze], [x1, B, ze], [x1, y, ze]], [0, 0, dz]);
      }
    }
    // convex corners: fill the lip square + its two side faces
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as [number, number][]) {
      if (has(ix + dx, iz) || has(ix, iz + dz) || has(ix + dx, iz + dz)) continue;
      const cx = dx < 0 ? x0 : x1;
      const cz = dz < 0 ? z0 : z1;
      const ox = cx + dx * OH;
      const oz = cz + dz * OH;
      q.top(Math.min(cx, ox), Math.min(cz, oz), Math.max(cx, ox), Math.max(cz, oz), y);
      q.quad([[ox, y, cz], [ox, B, cz], [ox, B, oz], [ox, y, oz]], [dx, 0, 0]);
      q.quad([[cx, y, oz], [cx, B, oz], [ox, B, oz], [ox, y, oz]], [0, 0, dz]);
    }
  }
  return q.build();
}

export function buildFloorGeometries(grid: HouseGrid): Map<FlooringId, THREE.BufferGeometry> {
  const r = grid.resolutionFt;
  const builders = new Map<FlooringId, QuadBuilder>();
  for (const [k, cell] of Object.entries(grid.floor)) {
    const kind = grid.slab[k];
    if (!kind) continue;
    const def = FLOORING_CATALOG[cell.flooring];
    let qb = builders.get(cell.flooring);
    if (!qb) builders.set(cell.flooring, (qb = new QuadBuilder(def.patternFt)));
    const [ix, iz] = parseKey(k);
    qb.top(ix * r, iz * r, ix * r + r, iz * r + r, topOfKind(kind) + FLOOR_LIFT_FT);
  }
  const out = new Map<FlooringId, THREE.BufferGeometry>();
  builders.forEach((qb, id) => out.set(id, qb.build()));
  return out;
}

// ── Procedural flooring textures (one canvas per flooring type, cached) ──

const texCache = new Map<FlooringId, THREE.CanvasTexture>();

function shade(hex: string, amt: number) {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, 0, amt);
  return `#${c.getHexString()}`;
}

function flooringTexture(def: FlooringDef): THREE.CanvasTexture {
  const hit = texCache.get(def.id);
  if (hit) return hit;
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  let seed = def.id.length * 9973;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = def.color;
  g.fillRect(0, 0, S, S);

  const px = S / def.patternFt; // pixels per foot
  if (def.pattern === 'planks' || def.pattern === 'deck') {
    const plankW = (def.pattern === 'deck' ? 0.45 : 0.42) * px;
    const rows = Math.round(S / plankW);
    const h = S / rows;
    for (let r = 0; r < rows; r++) {
      let x = -rnd() * px * 2;
      while (x < S) {
        const len = px * (1.5 + rnd() * 2.5);
        g.fillStyle = shade(def.color, (rnd() - 0.5) * 0.09);
        g.fillRect(x, r * h, len, h);
        for (let i = 0; i < 6; i++) {
          g.strokeStyle = shade(def.accent, (rnd() - 0.5) * 0.05);
          g.globalAlpha = 0.18;
          g.beginPath();
          const yy = r * h + rnd() * h;
          g.moveTo(x, yy);
          g.bezierCurveTo(x + len * 0.3, yy + (rnd() - 0.5) * 6, x + len * 0.6, yy + (rnd() - 0.5) * 6, x + len, yy);
          g.stroke();
        }
        g.globalAlpha = 1;
        g.fillStyle = def.accent;
        g.fillRect(x, r * h, 2, h);
        x += len;
      }
      g.fillStyle = def.accent;
      g.fillRect(0, r * h, S, def.pattern === 'deck' ? 5 : 2);
    }
  } else if (def.pattern === 'tile') {
    for (let y = 0; y < def.patternFt; y++)
      for (let x = 0; x < def.patternFt; x++) {
        g.fillStyle = shade(def.color, (rnd() - 0.5) * 0.05);
        g.fillRect(x * px, y * px, px, px);
      }
    g.fillStyle = def.accent;
    for (let i = 0; i <= def.patternFt; i++) {
      g.fillRect(i * px - 3, 0, 6, S);
      g.fillRect(0, i * px - 3, S, 6);
    }
  } else if (def.pattern === 'pavers') {
    const bw = px, bh = px / 2;
    for (let y = 0; y * bh < S; y++)
      for (let x = -1; x * bw < S; x++) {
        g.fillStyle = shade(def.color, (rnd() - 0.5) * 0.12);
        g.fillRect(x * bw + (y % 2) * (bw / 2) + 3, y * bh + 3, bw - 6, bh - 6);
      }
    g.globalCompositeOperation = 'destination-over';
    g.fillStyle = def.accent;
    g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'source-over';
  } else {
    // carpet / concrete: fine speckle
    const dots = def.pattern === 'carpet' ? 26000 : 9000;
    for (let i = 0; i < dots; i++) {
      g.fillStyle = rnd() > 0.5 ? def.accent : shade(def.color, 0.06);
      g.globalAlpha = def.pattern === 'carpet' ? 0.35 : 0.22;
      g.fillRect(rnd() * S, rnd() * S, 2, 2);
    }
    g.globalAlpha = 1;
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  texCache.set(def.id, tex);
  return tex;
}

// The textures HouseRenderer passes in carry their own repeat (e.g. hardwood 4×4) sized for the
// old single box. Our UVs are already world-aligned, so draw them through a copy with repeat 1×1.
const worldTiledCache = new WeakMap<THREE.Texture, THREE.Texture>();
export function worldTiled(tex: THREE.Texture | null | undefined): THREE.Texture | undefined {
  if (!tex) return undefined;
  let copy = worldTiledCache.get(tex);
  if (!copy) {
    copy = tex.clone();
    copy.wrapS = copy.wrapT = THREE.RepeatWrapping;
    copy.repeat.set(1, 1);
    copy.offset.set(0, 0);
    copy.needsUpdate = true;
    worldTiledCache.set(tex, copy);
  }
  return copy;
}

// ── Component ─────────────────────────────────────────────────────────────

interface Props {
  /** Pass the textures HouseRenderer already loads so the look stays the same. */
  concreteMap?: THREE.Texture | null;
  concreteNormalMap?: THREE.Texture | null;
  hardwoodMap?: THREE.Texture | null;
  hardwoodNormalMap?: THREE.Texture | null;
}

const TOOL_COLORS = { slab: '#9fb4c7', floor: '#e2b35d', griderase: '#e0645c' } as const;

export const HouseGridLayer: React.FC<Props> = (props) => {
  const concreteMap = worldTiled(props.concreteMap);
  const concreteNormalMap = worldTiled(props.concreteNormalMap);
  const hardwoodMap = worldTiled(props.hardwoodMap);
  const hardwoodNormalMap = worldTiled(props.hardwoodNormalMap);
  const blueprint = useGameStore((s) => s.blueprint);
  const activeTool = useGameStore((s) => s.activeTool) as string;
  const setHoveredPart = useGameStore((s) => s.setHoveredPart);
  const anchor = useGridEditStore((s) => s.anchor);
  const hover = useGridEditStore((s) => s.hover);

  const grid = useMemo(() => resolveRenderGrid(blueprint), [blueprint]);
  const res = grid.resolutionFt;
  const slabGeo = useMemo(() => buildSlabGeometry(grid), [grid]);
  const floorGeos = useMemo(() => buildFloorGeometries(grid), [grid]);

  useEffect(() => () => slabGeo.dispose(), [slabGeo]);
  useEffect(() => () => floorGeos.forEach((g) => g.dispose()), [floorGeos]);

  const editing = isGridTool(activeTool);

  // Esc cancels a half-drawn rectangle
  useEffect(() => {
    if (!editing) {
      useGridEditStore.getState().setAnchor(null);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') useGridEditStore.getState().setAnchor(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing]);

  // Inspector: each square reports itself (only when the hovered square changes)
  const lastHoverKey = useRef<string>('');
  const onHoverSquare = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const [ix, iz] = worldToCell(e.point.x, e.point.z, res);
    const k = cellKey(ix, iz);
    if (k === lastHoverKey.current) return;
    lastHoverKey.current = k;
    const kind = grid.slab[k];
    if (!kind) return;
    const fl = grid.floor[k];
    const size = res === 1 ? "1′ × 1′" : "½′ × ½′";
    const floorTxt = fl
      ? `${FLOORING_CATALOG[fl.flooring].name} (${
          fl.source === 'manual'
            ? 'placed by you'
            : `auto: ${AUTO_FLOOR_RULES.find((r) => r.id === fl.ruleId)?.label ?? 'rule'}`
        })`
      : 'bare concrete';
    setHoveredPart({
      specId: fl ? 'floor_finish' : kind === 'porch' ? 'porch_deck' : 'foundation_slab',
      detailNote: `Square (${ix}, ${iz}) · ${size} ${kind === 'porch' ? 'porch' : 'slab'} · ${floorTxt}`,
    });
  };

  const onPlaneMove = (e: ThreeEvent<PointerEvent>) => {
    const c = worldToCell(e.point.x, e.point.z, res);
    const h = useGridEditStore.getState().hover;
    if (!h || h[0] !== c[0] || h[1] !== c[1]) useGridEditStore.getState().setHover(c);
  };
  const onPlaneClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const c = worldToCell(e.point.x, e.point.z, res);
    const st = useGridEditStore.getState();
    if (e.nativeEvent.shiftKey) {
      commitGridRect(activeTool as 'slab', c, c);
      st.setAnchor(null);
      return;
    }
    if (!st.anchor) st.setAnchor(c);
    else {
      commitGridRect(activeTool as 'slab', st.anchor, c);
      st.setAnchor(null);
    }
  };

  // Preview rectangle
  const preview = useMemo(() => {
    if (!editing || !hover) return null;
    const a = anchor ?? hover;
    const x0 = Math.min(a[0], hover[0]) * res;
    const x1 = (Math.max(a[0], hover[0]) + 1) * res;
    const z0 = Math.min(a[1], hover[1]) * res;
    const z1 = (Math.max(a[1], hover[1]) + 1) * res;
    const n = Math.round(((x1 - x0) / res) * ((z1 - z0) / res));
    return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, n };
  }, [editing, hover, anchor, res]);

  const fmt = (v: number) => {
    const whole = Math.floor(v + 1e-6);
    const half = v - whole > 0.25;
    return `${whole || !half ? whole : ''}${whole && half ? ' ' : ''}${half ? '½' : ''}′`;
  };

  return (
    <group>
      {/* Concrete squares (slab + porch), with thickened-edge lip */}
      <mesh geometry={slabGeo} receiveShadow castShadow onPointerMove={onHoverSquare}>
        <meshStandardMaterial
          map={concreteMap ?? undefined}
          normalMap={concreteNormalMap ?? undefined}
          color={concreteMap ? '#ffffff' : '#b9b6ae'}
          roughness={0.92}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Flooring overlays: one mesh per flooring type */}
      {[...floorGeos.entries()].map(([id, geo]) => {
        const def = FLOORING_CATALOG[id];
        const useHardwood = id === 'hardwood_oak' && hardwoodMap;
        return (
          <mesh key={id} geometry={geo} receiveShadow onPointerMove={onHoverSquare}>
            <meshStandardMaterial
              map={useHardwood ? hardwoodMap! : flooringTexture(def)}
              normalMap={useHardwood ? hardwoodNormalMap ?? undefined : undefined}
              roughness={def.roughness}
              polygonOffset
              polygonOffsetFactor={-2}
              polygonOffsetUnits={-2}
            />
          </mesh>
        );
      })}

      {editing && (
        <>
          <Grid
            position={[0, 0.045, 0]}
            args={[80, 80]}
            cellSize={res}
            cellThickness={0.6}
            cellColor="#7d93a8"
            sectionSize={res === 1 ? 4 : 1}
            sectionThickness={1.1}
            sectionColor="#41607a"
            fadeDistance={60}
          />
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0.06, 0]}
            onPointerMove={onPlaneMove}
            onClick={onPlaneClick}
            onContextMenu={(e) => {
              e.stopPropagation();
              useGridEditStore.getState().setAnchor(null);
            }}
          >
            <planeGeometry args={[80, 80]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
          {preview && (
            <group position={[preview.cx, 0.09, preview.cz]}>
              <mesh>
                <boxGeometry args={[preview.w, 0.06, preview.d]} />
                <meshBasicMaterial
                  color={TOOL_COLORS[activeTool as keyof typeof TOOL_COLORS]}
                  transparent
                  opacity={anchor ? 0.45 : 0.3}
                  depthWrite={false}
                />
              </mesh>
              {anchor && (
                <Html center position={[0, 0.6, 0]} style={{ pointerEvents: 'none' }}>
                  <div className="whitespace-nowrap rounded-full bg-slate-900/85 px-3 py-1 text-xs font-semibold text-white shadow">
                    {fmt(preview.w)} × {fmt(preview.d)} · {preview.n} squares
                  </div>
                </Html>
              )}
            </group>
          )}
        </>
      )}
    </group>
  );
};
