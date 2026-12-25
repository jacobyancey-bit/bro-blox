import React, { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { RetiredDoll as CozyAvatar } from '../canvas/CozyAvatar';
import { ALL_GALLERY_TILES, NPC_TILES, type GalleryTile } from './avatarGalleryTiles';
import { hairModelCache } from '../canvas/HairModelMesh';

declare global {
  interface Window {
    __avatarGalleryReady?: boolean;
    __avatarGalleryTiles?: string[];
  }
}

/** World units per cell: tallest pose (Cheer hands) reaches ~4.6, feet sit at ~-0.12 */
const CELL_WORLD_H = 5.7;
const FEET_MARGIN = 0.45;
/** Head close-up framing: 1.9 world units tall, head centre (4.24 above the feet) in the middle. */
const FACE_FRAME = { worldH: 1.9, feetMargin: 1.9 / 2 - 4.3 } as const;
/** Head-to-hips framing for the 3D hairstyles (long styles reach past the shoulders). */
const HAIR_FRAME = { worldH: 3.4, feetMargin: 3.4 / 2 - 3.55 } as const;
/** Hands close-up: 2.4 ft tall frame centred at hand height (~2.5 ft). */
const HANDS_FRAME = { worldH: 2.4, feetMargin: 2.4 / 2 - 2.5 } as const;
/** Feet close-up: 2.6 ft tall frame from just below the soles. */
const FEET_FRAME = { worldH: 2.6, feetMargin: 0.15 } as const;

const GalleryAvatar: React.FC<{ tile: GalleryTile }> = ({ tile }) => {
  const animStateRef = useRef({
    walkPhase: tile.gamePose?.walkPhase ?? 0,
    isMoving: tile.gamePose?.isMoving ?? false,
    isRunning: tile.gamePose?.isRunning ?? false,
    isCrouching: false,
    swing: 0,
    pose: tile.gamePose?.pose,
    carryKind: tile.gamePose?.carryKind ?? null,
    seated: tile.gamePose?.seated ?? false,
  });
  // Seated chair pose lowers the avatar onto the chair so boots plant cleanly on the floor (y = 0)
  const seatDropY = tile.prop === 'chair' ? -0.92 : 0;
  return (
    <group rotation={[0, tile.view === 'side' ? Math.PI / 2 : tile.view === 'back' ? Math.PI : 0, 0]}>
      <group position={[0, seatDropY, 0]}>
        <CozyAvatar
          appearance={tile.appearance}
          heldOverride={tile.held ?? 'none'}
          studioPose={tile.studioPose ?? 'idle'}
          animStateRef={tile.gamePose ? animStateRef : undefined}
          frozenTime={tile.t}
          forcedExpression={tile.expression}
        />
      </group>
      {tile.prop === 'chair' && <GalleryChair />}
    </group>
  );
};

/** Plain chair: seat top at 1.02 ft so the seated avatar's boots rest flat on the floor at y = 0.000 ft. */
const GalleryChair: React.FC = () => {
  const wood = <meshStandardMaterial color="#b98a5e" roughness={0.8} />;
  return (
    <group>
      <mesh position={[0, 0.96, 0.2]}>
        <boxGeometry args={[1.3, 0.12, 1.0]} />
        {wood}
      </mesh>
      <mesh position={[0, 1.66, -0.36]}>
        <boxGeometry args={[1.3, 1.3, 0.1]} />
        {wood}
      </mesh>
      {[-0.56, 0.56].flatMap((x) =>
        [-0.24, 0.62].map((z) => (
          <mesh key={`${x}-${z}`} position={[x, 0.45, z]}>
            <boxGeometry args={[0.1, 0.96, 0.1]} />
            {wood}
          </mesh>
        ))
      )}
    </group>
  );
};

/** Flags the page as ready once a few frames have rendered with every texture in place. */
const ReadyFlag: React.FC = () => {
  const frames = useRef(0);
  const settled = useRef(0);
  useFrame(() => {
    frames.current += 1;
    // Wait for any 3D hairstyle GLBs too (they swap in over the procedural hair once loaded).
    if (frames.current >= 20 && hairModelCache.pendingCount() === 0 && !window.__avatarGalleryReady) {
      if (settled.current === 0) settled.current = frames.current;
      if (frames.current - settled.current >= 10) window.__avatarGalleryReady = true;
    }
  });
  return null;
};

const AvatarSheet: React.FC<{
  title?: string;
  tiles: GalleryTile[];
  cols: number;
  cellW: number;
  cellH: number;
  testId: string;
  /** World height one cell shows (default: the whole body). */
  worldH?: number;
  /** Feet height above the cell bottom (negative pushes the feet below to frame the head). */
  feetMargin?: number;
}> = ({ title, tiles, cols, cellW, cellH, testId, worldH = CELL_WORLD_H, feetMargin = FEET_MARGIN }) => {
  const rows = Math.ceil(tiles.length / cols);
  const zoom = cellH / worldH;
  const cellWorldW = cellW / zoom;
  const width = cols * cellW;
  const height = rows * cellH;
  // Cropped frames (faces / hairmodels) render one clipped Canvas per row so legs never bleed into the row below.
  const splitRows = worldH < CELL_WORLD_H && rows > 1;
  const rowSlices = useMemo(() => {
    const out: { rowIdx: number; items: { tile: GalleryTile; x: number; y: number }[] }[] = [];
    if (splitRows) {
      for (let r = 0; r < rows; r++) {
        const items: { tile: GalleryTile; x: number; y: number }[] = [];
        for (let c = 0; c < cols; c++) {
          const tile = tiles[r * cols + c];
          if (!tile) continue;
          const x = (c - (cols - 1) / 2) * cellWorldW;
          items.push({ tile, x, y: -worldH / 2 + feetMargin });
        }
        out.push({ rowIdx: r, items });
      }
    } else {
      const items = tiles.map((tile, i) => {
        const c = i % cols;
        const r = Math.floor(i / cols);
        const x = (c - (cols - 1) / 2) * cellWorldW;
        const cellBottom = ((rows - 1) / 2 - r) * worldH - worldH / 2;
        return { tile, x, y: cellBottom + feetMargin };
      });
      out.push({ rowIdx: 0, items });
    }
    return out;
  }, [tiles, cols, rows, cellWorldW, worldH, feetMargin, splitRows]);

  return (
    <section className="mb-8">
      {title && <h2 className="text-lg font-black mb-2">{title}</h2>}
      <div
        data-testid={testId}
        className="relative bg-gradient-to-b from-[#dbeefa] to-[#f4eadc] border-2 border-[#e5d5c0] rounded-xl overflow-hidden"
        style={{ width, height }}
      >
        {rowSlices.map(({ rowIdx, items }) => {
          const sliceH = splitRows ? cellH : height;
          return (
            <div key={rowIdx} className="overflow-hidden" style={{ width, height: sliceH }}>
              <Canvas
                orthographic
                gl={{ preserveDrawingBuffer: true, antialias: true, alpha: true }}
                camera={{ position: [0, 0, 40], zoom, near: 0.1, far: 200 }}
                style={{ width, height: sliceH }}
                dpr={1}
              >
                <ambientLight intensity={0.85} color="#fff7eb" />
                <directionalLight position={[3, 6, 8]} intensity={1.15} />
                <directionalLight position={[-6, 3, 4]} intensity={0.35} />
                {items.map(({ tile, x, y }) => (
                  <group key={tile.id} position={[x, y, 0]}>
                    <GalleryAvatar tile={tile} />
                  </group>
                ))}
                {rowIdx === rowSlices.length - 1 && <ReadyFlag />}
              </Canvas>
            </div>
          );
        })}
        {/* Cell grid + labels */}
        <div
          className="absolute inset-0 grid pointer-events-none"
          style={{ gridTemplateColumns: `repeat(${cols}, ${cellW}px)`, gridAutoRows: `${cellH}px` }}
        >
          {tiles.map((tile) => (
            <div key={tile.id} className="border border-white/50 flex items-end justify-center">
              <span className="mb-1 px-2 py-0.5 rounded-md bg-white/80 text-[11px] font-extrabold text-[#3c2f2f]">
                {tile.label}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

/**
 * Dev-only CozyAvatar v2 gallery (`/?avatarGallery=1`): every pose front + side and every
 * outfit + fashion layer from the front. `&tile=<id>` renders one large tile;
 * `&sheet=poses|outfits` renders one sheet. `npm run avatar:snap` screenshots these pages.
 */
export const AvatarGallery: React.FC = () => {
  const params = new URLSearchParams(window.location.search);
  const tileId = params.get('tile');
  const sheet = params.get('sheet');

  useEffect(() => {
    window.__avatarGalleryTiles = ALL_GALLERY_TILES.map((t) => t.id);
  }, []);

  if (tileId) {
    const tile = ALL_GALLERY_TILES.find((t) => t.id === tileId);
    const face = tile?.group === 'faces';
    const hair = tile?.group === 'hairmodels';
    const hands = tile?.group === 'hands';
    const feet = tile?.group === 'feet';
    return (
      <div className="min-h-screen bg-[#f6efe5] p-4 font-sans text-[#3c2f2f]">
        {tile ? (
          <AvatarSheet
            tiles={[tile]}
            cols={1}
            cellW={420}
            cellH={face || hair || hands || feet ? 420 : 620}
            testId="avatar-sheet"
            {...(face ? FACE_FRAME : hair ? HAIR_FRAME : hands ? HANDS_FRAME : feet ? FEET_FRAME : {})}
          />
        ) : (
          <p>Unknown tile “{tileId}”.</p>
        )}
      </div>
    );
  }

  const poses = ALL_GALLERY_TILES.filter((t) => t.group === 'poses');
  const outfits = ALL_GALLERY_TILES.filter((t) => t.group === 'outfits');
  const faces = ALL_GALLERY_TILES.filter((t) => t.group === 'faces');
  const modularTiles = ALL_GALLERY_TILES.filter((t) => t.group === 'modular');
  const hairModelTiles = ALL_GALLERY_TILES.filter((t) => t.group === 'hairmodels');
  const handTiles = ALL_GALLERY_TILES.filter((t) => t.group === 'hands');
  const feetTiles = ALL_GALLERY_TILES.filter((t) => t.group === 'feet');
  const show = (id: string) => !sheet || sheet === id;

  return (
    <div className="min-h-screen bg-[#f6efe5] p-6 font-sans text-[#3c2f2f]">
      <div className="mb-4">
        <h1 className="text-2xl font-black">CozyAvatar v2 — Pose &amp; Outfit Gallery</h1>
        <p className="text-sm font-semibold text-[#6e5645]">
          Dev-only (`?avatarGallery=1`). Frozen animation time, orthographic camera. Snapshot with `npm run avatar:snap`.
        </p>
      </div>
      {show('poses') && (
        <AvatarSheet title="Poses (front + side)" tiles={poses} cols={4} cellW={230} cellH={330} testId="avatar-sheet-poses" />
      )}
      {show('outfits') && (
        <AvatarSheet title="Outfits + fashion layers (front)" tiles={outfits} cols={5} cellW={200} cellH={300} testId="avatar-sheet-outfits" />
      )}
      {show('faces') && (
        <AvatarSheet title="Live expressions + face styles (head)" tiles={faces} cols={5} cellW={220} cellH={220} testId="avatar-sheet-faces" {...FACE_FRAME} />
      )}
      {show('modular') && (
        <AvatarSheet title="Modular hair + accessories" tiles={modularTiles} cols={6} cellW={190} cellH={280} testId="avatar-sheet-modular" />
      )}
      {show('hairmodels') && (
        <AvatarSheet title="3D hairstyles (mint.gg CC0)" tiles={hairModelTiles} cols={6} cellW={200} cellH={200} testId="avatar-sheet-hairmodels" {...HAIR_FRAME} />
      )}
      {show('hands') && (
        <AvatarSheet title="Hands: fingers + thumb per action" tiles={handTiles} cols={4} cellW={240} cellH={240} testId="avatar-sheet-hands" {...HANDS_FRAME} />
      )}
      {show('npcs') && (
        <AvatarSheet title="Base NPC factory: 2 seeded NPCs per role" tiles={NPC_TILES} cols={7} cellW={180} cellH={280} testId="avatar-sheet-npcs" worldH={CELL_WORLD_H * 1.15} />
      )}
      {show('feet') && (
        <AvatarSheet title="Feet: toes + shoes through the walk cycle" tiles={feetTiles} cols={4} cellW={240} cellH={200} testId="avatar-sheet-feet" {...FEET_FRAME} />
      )}
    </div>
  );
};

export default AvatarGallery;
