import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { useGameStore } from '../../store/useGameStore';
import { useLifeStore, PickTarget, Order, furnitureName } from '../../store/useLifeStore';
import {
  FURNITURE_INTERACTIONS,
  ELECTRONICS_COUNTER_POS,
  LUMBER_COUNTER_POS,
  DELIVERY_STOP,
  MATERIALS,
  NEED_DRAIN_PER_SEC,
  NEED_INFO,
  NeedKey,
  Needs,
  PALLET_POS,
} from '../../data/interactions';
import {
  hoverLabelFor,
  lifePickers,
  runMenuAction,
  targetInReach,
} from '../../engine/lifeActions';
import { soundFX } from '../../engine/soundEffects';
import { cameraHandoff, easeInOutCubic } from '../../engine/cameraHandoff';
import { isPointInsideHouse } from '../../engine/houseFootprint';
import {
  activityRuntime,
  chairPull,
  extraObstacles,
  furnitureFootprints,
  NON_BLOCKING_TYPES,
} from '../../engine/furnitureCollision';
import {
  BlueTarpRoll,
  Bucket,
  DeliveryTruck,
  DrywallSheet,
  DropClothFolded,
  GroundMaterial,
  InsulationRoll,
  LumberBundle,
  OsbSheet,
  ShingleBundle,
  SidingBundle,
  WoodPallet,
} from './MaterialModels';

/**
 * Life & Supply system, in the 3D world:
 * - Finds what the mouse / crosshair is pointing at (furniture, walls, pallet, dropped materials)
 * - Shows Bloxburg-style action bubbles and hover labels
 * - Ticks the need bars and timed activities
 * - Draws the supply pallet, dropped materials, activity props and the delivery truck
 */

// ---------------------------------------------------------------------------
// Picking
// ---------------------------------------------------------------------------
type FurnLite = { id: string; position: [number, number, number] };

function meshIsPickable(obj: THREE.Object3D): boolean {
  const mesh = obj as THREE.Mesh;
  if (!(mesh as unknown as { isMesh?: boolean }).isMesh) return false;
  let n: THREE.Object3D | null = obj;
  while (n) {
    if (!n.visible) return false;
    n = n.parent;
  }
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  return mats.some((m) => m && m.visible !== false && !(m.transparent && m.opacity < 0.1));
}

const tmpWorld = new THREE.Vector3();

function classifyHit(hit: THREE.Intersection, furniture: FurnLite[]): PickTarget | 'skip' | 'block' {
  if (!meshIsPickable(hit.object)) return 'skip';
  const point: [number, number, number] = [hit.point.x, hit.point.y, hit.point.z];
  let n: THREE.Object3D | null = hit.object;
  while (n) {
    const ud = n.userData || {};
    if (ud.isPlayerAvatar || ud.noPick) return 'skip';
    if (ud.lifeFurnitureId) return { kind: 'furniture', id: ud.lifeFurnitureId as string, point };
    if (ud.lifePick) {
      const lp = ud.lifePick as
        | { kind: 'pallet' }
        | { kind: 'truck' }
        | { kind: 'dropped'; id: string }
        | { kind: 'counter'; store: 'lumber' | 'electronics' };
      if (lp.kind === 'pallet') return { kind: 'pallet', point };
      if (lp.kind === 'truck') return { kind: 'truck', point };
      if (lp.kind === 'counter') return { kind: 'counter', store: lp.store, point };
      return { kind: 'dropped', id: lp.id, point };
    }
    if (ud.wallId) {
      const walls = useGameStore.getState().blueprint.walls as unknown as {
        id: string;
        start: [number, number];
        end: [number, number];
        layers: { drywallPanels: boolean[] };
      }[];
      const wall = walls.find((w) => w.id === ud.wallId);
      let panelIndex = 0;
      if (wall) {
        const dx = wall.end[0] - wall.start[0];
        const dz = wall.end[1] - wall.start[1];
        const len = Math.max(0.1, Math.hypot(dx, dz));
        const along = ((point[0] - wall.start[0]) * dx + (point[2] - wall.start[1]) * dz) / len;
        panelIndex = Math.max(0, Math.min(wall.layers.drywallPanels.length - 1, Math.floor(along / 4)));
      }
      return { kind: 'wall', wallId: ud.wallId as string, point, panelIndex };
    }
    if (ud.glowGroup) {
      n.getWorldPosition(tmpWorld);
      const match = furniture.find(
        (f) => Math.abs(f.position[0] - tmpWorld.x) < 0.25 && Math.abs(f.position[2] - tmpWorld.z) < 0.25
      );
      if (match) return { kind: 'furniture', id: match.id, point };
    }
    n = n.parent;
  }
  return 'block';
}

// ---------------------------------------------------------------------------
// Supply pallet: shows what you've bought
// ---------------------------------------------------------------------------
/** Dynamic house footprint check derived from exterior walls (replaces hard-coded rectangle) */
const isInsideHouse = (x: number, z: number) =>
  isPointInsideHouse(x, z, useGameStore.getState().blueprint);

const SupplyPallet: React.FC = () => {
  const pallet = useLifeStore((s) => s.pallet);
  const mode = useGameStore((s) => s.mode);
  const [indoors, setIndoors] = useState(false);
  useFrame(() => {
    const inside = mode === 'builder' && isInsideHouse(cameraHandoff.playerPos.x, cameraHandoff.playerPos.z);
    if (inside !== indoors) setIndoors(inside);
  });
  const creative = useLifeStore((s) => s.creative);
  const hoverKey = useLifeStore((s) => s.hover?.key);
  const shown = (n: number, cap: number) => (creative ? Math.max(1, Math.min(n, cap)) : Math.min(n, cap));

  const lumberBundles = shown(pallet.lumber, 5);
  const sheathingSheets = shown(pallet.sheathing, 12);
  const drywall = shown(pallet.drywall, 16);
  const rolls = shown(pallet.insulation, 6);
  const mud = shown(pallet.mud, 4);
  const primer = shown(pallet.primer, 4);
  const sidingBundles = shown(pallet.siding, 5);
  const shingleBundles = shown(pallet.shingles, 6);
  const tarps = shown(pallet.tarp, 3);
  const cloths = shown(pallet.dropcloth, 3);

  return (
    <group position={PALLET_POS} userData={{ lifePick: { kind: 'pallet' }, noGlow: true }}>
      <WoodPallet />
      {/* 2×4 bundles, left half */}
      {Array.from({ length: lumberBundles }, (_, i) => (
        <group key={`l${i}`} position={[-2.3, 0.45 + i * 0.27, 0]}>
          <LumberBundle rows={6} layers={2} />
        </group>
      ))}
      {/* Drywall stack, right half */}
      {Array.from({ length: drywall }, (_, i) => (
        <group key={`d${i}`} position={[2.3, 0.45 + i * 0.045, 0]}>
          <DrywallSheet />
        </group>
      ))}
      {/* Insulation rolls & buckets on the grass in front */}
      {Array.from({ length: rolls }, (_, i) => (
        <group key={`r${i}`} position={[-3.4 + (i % 3) * 1.45, i >= 3 ? 1.0 : 0, 5.1]}>
          <InsulationRoll />
        </group>
      ))}
      {Array.from({ length: mud }, (_, i) => (
        <group key={`m${i}`} position={[1.4 + (i % 2) * 0.95, 0, 4.9 + Math.floor(i / 2) * 0.95]}>
          <Bucket kind="mud" />
        </group>
      ))}
      {Array.from({ length: primer }, (_, i) => (
        <group key={`p${i}`} position={[3.4 + (i % 2) * 0.7, 0, 4.8 + Math.floor(i / 2) * 0.7]}>
          <Bucket kind="primer" />
        </group>
      ))}
      {Array.from({ length: cloths }, (_, i) => (
        <group key={`c${i}`} position={[-3.6, i * 0.28, -5.0]}>
          <DropClothFolded />
        </group>
      ))}
      {/* Stage 3b weatherproofing & exterior materials along back edge of pallet */}
      {Array.from({ length: sheathingSheets }, (_, i) => (
        <group key={`osb${i}`} position={[-0.2, 0.45 + i * 0.05, -5.2]}>
          <OsbSheet />
        </group>
      ))}
      {Array.from({ length: sidingBundles }, (_, i) => (
        <group key={`sid${i}`} position={[2.6, 0.1 + i * 0.28, -5.2]}>
          <SidingBundle />
        </group>
      ))}
      {Array.from({ length: shingleBundles }, (_, i) => (
        <group key={`shg${i}`} position={[4.8, i * 0.22, -1.2 + (i % 2) * 0.15]}>
          <ShingleBundle />
        </group>
      ))}
      {Array.from({ length: tarps }, (_, i) => (
        <group key={`trp${i}`} position={[-4.9, i * 0.34, -2.2]}>
          <BlueTarpRoll />
        </group>
      ))}
      {/* Little wooden sign post */}
      <mesh position={[4.9, 1.6, -3.6]} castShadow>
        <boxGeometry args={[0.25, 3.2, 0.25]} />
        <meshStandardMaterial color="#8a5a3c" roughness={0.8} />
      </mesh>
      <mesh position={[4.9, 3.0, -3.45]} castShadow>
        <boxGeometry args={[2.2, 1.0, 0.12]} />
        <meshStandardMaterial color="#f3dcb4" roughness={0.8} />
      </mesh>
      {hoverKey !== 'pallet' && !indoors && (
        <Html position={[4.9, 4.2, -3.4]} center distanceFactor={22} zIndexRange={[20, 10]} style={{ pointerEvents: 'none' }}>
          <div className="whitespace-nowrap bg-[#fffaf2]/90 border border-[#e5d5c0] text-[#3c2f2f] text-[13px] font-extrabold px-2.5 py-1 rounded-xl shadow">
            📦 Supply Pallet
          </div>
        </Html>
      )}
    </group>
  );
};

// ---------------------------------------------------------------------------
// Dining chairs: the dining table model has none, so draw one at each seat
// ---------------------------------------------------------------------------
const WoodChair: React.FC<{ color: string }> = ({ color }) => (
  <group>
    {/* Seat (top at 1.5 ft — matches the seat height in interactions.ts) */}
    <mesh position={[0, 1.42, 0]} castShadow receiveShadow>
      <boxGeometry args={[1.45, 0.16, 1.4]} />
      <meshStandardMaterial color={color} roughness={0.7} />
    </mesh>
    {/* Legs */}
    {[
      [-0.6, -0.58],
      [0.6, -0.58],
      [-0.6, 0.58],
      [0.6, 0.58],
    ].map(([x, z]) => (
      <mesh key={`${x}${z}`} position={[x, 0.68, z]} castShadow>
        <boxGeometry args={[0.13, 1.36, 0.13]} />
        <meshStandardMaterial color={color} roughness={0.75} />
      </mesh>
    ))}
    {/* Backrest on the far side from the table (chair faces +Z) */}
    <mesh position={[0, 2.45, -0.64]} castShadow>
      <boxGeometry args={[1.45, 0.9, 0.12]} />
      <meshStandardMaterial color={color} roughness={0.7} />
    </mesh>
    {[-0.6, 0.6].map((x) => (
      <mesh key={x} position={[x, 1.95, -0.64]} castShadow>
        <boxGeometry args={[0.13, 1.1, 0.13]} />
        <meshStandardMaterial color={color} roughness={0.75} />
      </mesh>
    ))}
  </group>
);

/** One dining chair that slides back from the table when she pulls it out */
const ChairSlot: React.FC<{ chairKey: string; x: number; z: number; yaw: number; color: string }> = ({
  chairKey,
  x,
  z,
  yaw,
  color,
}) => {
  const ref = useRef<THREE.Group>(null);
  const shown = useRef(0);
  useFrame((_, delta) => {
    if (!ref.current) return;
    const target = chairPull.get(chairKey) ?? 0;
    // Follows BuilderController exactly while she's moving it, eases home afterwards
    const k = activityRuntime.phase === 'none' ? Math.min(1, delta * 6) : 1;
    shown.current += (target - shown.current) * k;
    // "Back" is away from the table = opposite the way the chair faces
    ref.current.position.set(x - Math.sin(yaw) * shown.current, 0, z - Math.cos(yaw) * shown.current);
  });
  return (
    <group ref={ref} position={[x, 0, z]} rotation={[0, yaw, 0]}>
      <WoodChair color={color} />
    </group>
  );
};

const DiningChairs: React.FC = () => {
  const furniture = useGameStore((s) => s.blueprint.furniture) as unknown as {
    id: string;
    type: string;
    position: [number, number, number];
    rotationY: number;
    color?: string;
  }[];
  const seats = FURNITURE_INTERACTIONS.dining.seats ?? [];
  return (
    <>
      {furniture
        .filter((f) => f.type === 'dining')
        .map((f) => (
          <group key={f.id} position={f.position} rotation={[0, f.rotationY, 0]} userData={{ lifeFurnitureId: f.id }}>
            {seats.map((seat, i) => (
              <ChairSlot key={i} chairKey={`${f.id}:${i}`} x={seat.x} z={seat.z} yaw={seat.yaw ?? 0} color={f.color ?? '#b08968'} />
            ))}
          </group>
        ))}
    </>
  );
};

// ---------------------------------------------------------------------------
// Store counters on East Street (appear once "East St & Lumber" is added to the town)
// ---------------------------------------------------------------------------
const StoreCounter: React.FC<{ store: 'lumber' | 'electronics'; position: [number, number, number] }> = ({
  store,
  position,
}) => {
  const isLumber = store === 'lumber';
  const accent = isLumber ? '#9a4a2b' : '#3b6fb6';
  return (
    <group position={[position[0], -0.45, position[2]]} rotation={[0, -Math.PI / 2, 0]} userData={{ lifePick: { kind: 'counter', store }, noGlow: true }}>
      {/* Counter */}
      <mesh position={[0, 1.8, 0]} castShadow receiveShadow>
        <boxGeometry args={[7, 3.6, 2.4]} />
        <meshStandardMaterial color={isLumber ? '#c99b6d' : '#e8edf3'} roughness={0.75} />
      </mesh>
      <mesh position={[0, 3.65, 0.1]} castShadow>
        <boxGeometry args={[7.4, 0.2, 2.8]} />
        <meshStandardMaterial color={isLumber ? '#8a5a3c' : '#c9ccd1'} roughness={0.6} />
      </mesh>
      {/* Awning posts & roof */}
      {[-3.4, 3.4].map((x) => (
        <mesh key={x} position={[x, 4.5, -1.0]} castShadow>
          <boxGeometry args={[0.3, 9, 0.3]} />
          <meshStandardMaterial color={accent} roughness={0.7} />
        </mesh>
      ))}
      <mesh position={[0, 9.1, 0]} castShadow>
        <boxGeometry args={[8.4, 0.35, 4.4]} />
        <meshStandardMaterial color={accent} roughness={0.6} />
      </mesh>
      {/* Little cash register / sample */}
      <mesh position={[1.8, 4.1, 0]}>
        <boxGeometry args={[1.1, 0.7, 0.9]} />
        <meshStandardMaterial color="#4b5563" roughness={0.5} metalness={0.3} />
      </mesh>
      {isLumber ? (
        <group position={[-1.6, 3.8, 0]} scale={0.45}>
          <LumberBundle rows={3} layers={2} />
        </group>
      ) : (
        <mesh position={[-1.6, 4.6, 0]} castShadow>
          <boxGeometry args={[2.4, 1.4, 0.15]} />
          <meshStandardMaterial color="#1f2328" roughness={0.3} emissive="#3b6fb6" emissiveIntensity={0.25} />
        </mesh>
      )}
      <Html position={[0, 10.3, 0]} center distanceFactor={30} zIndexRange={[20, 10]} style={{ pointerEvents: 'none' }}>
        <div className="whitespace-nowrap text-white text-[13px] font-extrabold px-3 py-1 rounded-xl shadow" style={{ backgroundColor: accent }}>
          {isLumber ? '🪵 Sales Counter · Load your truck' : '📺 Bright Spark Electronics'}
        </div>
      </Html>
    </group>
  );
};

const StoreCounters: React.FC = () => {
  const eastOpen = useGameStore((s) => s.unlockedStreets.east);
  // The counters are solid
  useEffect(() => {
    if (!eastOpen) return;
    for (const [key, pos] of [
      ['counter-lumber', LUMBER_COUNTER_POS],
      ['counter-electronics', ELECTRONICS_COUNTER_POS],
    ] as const) {
      extraObstacles.set(key, { cx: pos[0], cz: pos[2], hx: 3.6, hz: 1.3, rot: -Math.PI / 2, top: 3.6, lx: 0, lz: 0 });
    }
    return () => {
      extraObstacles.delete('counter-lumber');
      extraObstacles.delete('counter-electronics');
    };
  }, [eastOpen]);
  if (!eastOpen) return null;
  return (
    <>
      <StoreCounter store="lumber" position={LUMBER_COUNTER_POS} />
      <StoreCounter store="electronics" position={ELECTRONICS_COUNTER_POS} />
    </>
  );
};

// ---------------------------------------------------------------------------
// Dropped materials
// ---------------------------------------------------------------------------
const DroppedItems: React.FC = () => {
  const dropped = useLifeStore((s) => s.dropped);
  return (
    <>
      {dropped.map((d) => (
        <group
          key={d.id}
          position={[d.x, 0, d.z]}
          rotation={[0, d.yaw, 0]}
          userData={{ lifePick: { kind: 'dropped', id: d.id }, noGlow: true }}
        >
          <GroundMaterial material={d.material} spread={d.spread} />
        </group>
      ))}
    </>
  );
};

// ---------------------------------------------------------------------------
// Delivery truck: drives in, drops the order on the pallet, drives away
// ---------------------------------------------------------------------------
type TruckPhase = 'idle' | 'in' | 'unload' | 'out';
const TRUCK_IN_SECONDS = 7;
const TRUCK_UNLOAD_SECONDS = 3;
const TRUCK_OUT_SECONDS = 5;
const TRUCK_START_X = -70;
const TRUCK_END_X = 75;

const DeliveryService: React.FC = () => {
  const truckRef = useRef<THREE.Group>(null);
  const boxesRef = useRef<THREE.Group>(null);
  const phaseRef = useRef<TruckPhase>('idle');
  const tRef = useRef(0);
  const orderRef = useRef<Order | null>(null);
  const wheelRef = useRef(0);
  const [visible, setVisible] = useState(false);
  const [wheelSpin, setWheelSpin] = useState(0);
  const lastCheck = useRef(0);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const now = performance.now();

    if (phaseRef.current === 'idle') {
      if (now - lastCheck.current < 500) return;
      lastCheck.current = now;
      const due = useLifeStore
        .getState()
        .orders.find((o) => o.status === 'scheduled' && o.eta <= Date.now());
      if (!due) return;
      orderRef.current = due;
      useLifeStore.getState().setOrderStatus(due.id, 'arriving');
      phaseRef.current = 'in';
      tRef.current = 0;
      setVisible(true);
      soundFX.playHorn();
      useGameStore.getState().showToast('🚚 Your delivery truck is pulling up!');
      return;
    }

    const truck = truckRef.current;
    if (!truck) return;
    tRef.current += dt;
    let x = DELIVERY_STOP[0];
    let speed = 0;

    if (phaseRef.current === 'in') {
      const k = Math.min(1, tRef.current / TRUCK_IN_SECONDS);
      const e = 1 - Math.pow(1 - k, 3); // ease out = brake into the stop
      x = TRUCK_START_X + (DELIVERY_STOP[0] - TRUCK_START_X) * e;
      speed = (1 - k) * 3;
      if (k >= 1) {
        phaseRef.current = 'unload';
        tRef.current = 0;
      }
    } else if (phaseRef.current === 'unload') {
      x = DELIVERY_STOP[0];
      // Three boxes hop from the truck to the pallet
      if (boxesRef.current) {
        boxesRef.current.visible = true;
        boxesRef.current.children.forEach((child, i) => {
          const k = THREE.MathUtils.clamp((tRef.current - i * 0.45) / 1.6, 0, 1);
          const e = easeInOutCubic(k);
          child.visible = k > 0 && k < 1;
          child.position.set(
            DELIVERY_STOP[0] + (PALLET_POS[0] - DELIVERY_STOP[0]) * e,
            3 + Math.sin(e * Math.PI) * 9,
            DELIVERY_STOP[2] + (PALLET_POS[2] - DELIVERY_STOP[2]) * e
          );
          child.rotation.set(e * 4, e * 3, 0);
        });
      }
      if (tRef.current >= TRUCK_UNLOAD_SECONDS) {
        const order = orderRef.current;
        if (order) {
          useLifeStore.getState().addToPallet(order.items);
          useLifeStore.getState().addToStorage(order.furniture ?? {});
          useLifeStore.getState().setOrderStatus(order.id, 'delivered');
          const list = [
            ...(Object.keys(order.items) as (keyof typeof MATERIALS)[])
              .filter((k) => (order.items[k] ?? 0) > 0)
              .map((k) => `${order.items[k]}× ${MATERIALS[k].name}`),
            ...Object.keys(order.furniture ?? {}).map((t) => `${order.furniture![t]}× ${furnitureName(t)} (in storage)`),
          ].join(', ');
          soundFX.playRewardChime();
          useGameStore.getState().showToast(`📦 Delivered to your supply pallet: ${list}`);
        }
        if (boxesRef.current) boxesRef.current.visible = false;
        phaseRef.current = 'out';
        tRef.current = 0;
      }
    } else if (phaseRef.current === 'out') {
      const k = Math.min(1, tRef.current / TRUCK_OUT_SECONDS);
      const e = k * k; // ease in = speed up
      x = DELIVERY_STOP[0] + (TRUCK_END_X - DELIVERY_STOP[0]) * e;
      speed = k * 3;
      if (k >= 1) {
        phaseRef.current = 'idle';
        orderRef.current = null;
        setVisible(false);
      }
    }

    truck.position.set(x, DELIVERY_STOP[1], DELIVERY_STOP[2]);
    wheelRef.current -= speed * dt * 4;
    if (Math.abs(wheelRef.current - wheelSpin) > 0.3) setWheelSpin(wheelRef.current);
  });

  return (
    <>
      <group ref={truckRef} visible={visible} position={[TRUCK_START_X, DELIVERY_STOP[1], DELIVERY_STOP[2]]} userData={{ noGlow: true, noPick: true }}>
        {visible && <DeliveryTruck wheelSpin={wheelSpin} />}
      </group>
      <group ref={boxesRef} visible={false} userData={{ noPick: true }}>
        {[0, 1, 2].map((i) => (
          <mesh key={i} castShadow>
            <boxGeometry args={[1.4, 1.1, 1.4]} />
            <meshStandardMaterial color={['#c8a27a', '#d9b48c', '#b8926b'][i]} roughness={0.9} />
          </mesh>
        ))}
      </group>
    </>
  );
};

// ---------------------------------------------------------------------------
// Activity props (💤, ❤️, 🫧 …) and the dinner plate
// ---------------------------------------------------------------------------
const PROP_EMOJI: Record<string, string> = {
  zzz: '💤',
  heart: '❤️',
  bubbles: '🫧',
  steam: '♨️',
  sparkle: '✨',
  tv: '🎵',
};

const ActivityProps: React.FC = () => {
  const activity = useLifeStore((s) => s.activity);
  if (!activity) return null;
  const [ax, ay, az] = activity.anchor;
  const fx = Math.sin(activity.yaw);
  const fz = Math.cos(activity.yaw);
  // Head position: lying = toward the head of the bed, otherwise above the avatar
  const head: [number, number, number] =
    activity.pose === 'lie' ? [ax - fx * 3.7, ay + 1.0, az - fz * 3.7] : [ax, ay + 5.0, az];
  const emoji = activity.prop ? PROP_EMOJI[activity.prop] : undefined;

  return (
    <>
      {emoji && (
        <Html position={head} center zIndexRange={[15, 5]} style={{ pointerEvents: 'none' }}>
          <div className="hb-float text-2xl select-none">{emoji}</div>
        </Html>
      )}
      {activity.prop === 'plate' && activity.propPos && (
        <group position={activity.propPos} userData={{ noPick: true }}>
          <mesh receiveShadow>
            <cylinderGeometry args={[0.42, 0.36, 0.05, 20]} />
            <meshStandardMaterial color="#fbf8f2" roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.08, 0]}>
            <sphereGeometry args={[0.24, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color="#e7b45a" roughness={0.8} />
          </mesh>
          <mesh position={[0.08, 0.16, 0.05]}>
            <sphereGeometry args={[0.08, 8, 8]} />
            <meshStandardMaterial color="#c0442f" roughness={0.6} />
          </mesh>
        </group>
      )}
    </>
  );
};

// Bubbles render straight into <body> so they always sit above the HUD (crosshair hints etc.)
const BODY_PORTAL = {
  current: typeof document !== 'undefined' ? document.body : null,
} as React.MutableRefObject<HTMLElement>;

// ---------------------------------------------------------------------------
// Action bubbles (the menu) and the hover label
// ---------------------------------------------------------------------------
const ActionBubbles: React.FC = () => {
  const menu = useLifeStore((s) => s.menu);
  const closeMenu = useLifeStore((s) => s.closeMenu);
  if (!menu) return null;
  const actions = Array.isArray(menu.actions) ? menu.actions : [];
  const firstEnabled = actions.findIndex((a) => !a.disabledReason);

  return (
    <Html position={menu.anchor} center zIndexRange={[60, 50]} portal={BODY_PORTAL}>
      <div
        className="hb-pop pointer-events-auto select-none flex flex-col items-center gap-2"
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 bg-[#3c2f2f]/90 text-[#fff8ee] pl-3 pr-1.5 py-1 rounded-full shadow-lg whitespace-nowrap">
          <span className="text-base">{menu.icon}</span>
          <span className="text-sm font-extrabold">{menu.title}</span>
          <button
            onClick={closeMenu}
            className="ml-1 w-6 h-6 rounded-full bg-white/15 hover:bg-white/30 text-xs font-black cursor-pointer"
            title="Close (Esc)"
          >
            ✕
          </button>
        </div>
        {menu.subtitle && (
          <div className="bg-[#fffaf2]/95 text-[#6d5948] text-[11px] font-bold px-2.5 py-0.5 rounded-full shadow whitespace-nowrap">
            {menu.subtitle}
          </div>
        )}
        <div className="flex flex-wrap justify-center gap-2.5 w-max max-w-[440px]">
          {menu.actions.map((a, i) => {
            const disabled = !!a.disabledReason;
            return (
              <button
                key={a.key}
                onClick={() => runMenuAction(a)}
                title={a.disabledReason ?? a.label}
                className={`group relative flex flex-col items-center gap-1 w-[84px] cursor-pointer ${disabled ? 'opacity-55' : ''}`}
              >
                <span
                  className={`relative w-[62px] h-[62px] rounded-full flex items-center justify-center text-[28px] shadow-lg border-[3px] transition-transform duration-150 ${
                    disabled
                      ? 'bg-[#ece6dc] border-[#d6cbbb] grayscale'
                      : 'bg-[#fffaf2] border-[#c8714e] group-hover:scale-110 group-active:scale-95'
                  }`}
                >
                  {a.icon}
                  {i === firstEnabled && (
                    <kbd className="absolute -top-1 -right-1 text-[10px] font-black bg-[#c8714e] text-white rounded-md px-1.5 py-px shadow">
                      E
                    </kbd>
                  )}
                </span>
                <span className="text-[11px] leading-tight font-extrabold text-center text-[#3c2f2f] bg-[#fffaf2]/95 px-1.5 py-0.5 rounded-lg shadow-sm">
                  {a.label}
                </span>
                {disabled && (
                  <span className="text-[10px] leading-tight font-bold text-center text-[#a5532f] bg-[#fff4e6]/95 px-1 rounded">
                    {a.disabledReason}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </Html>
  );
};

const HoverLabel: React.FC = () => {
  const hover = useLifeStore((s) => s.hover);
  const menu = useLifeStore((s) => s.menu);
  const activity = useLifeStore((s) => s.activity);
  if (!hover || menu || activity) return null;
  return (
    <Html position={hover.anchor} center zIndexRange={[45, 35]} portal={BODY_PORTAL} style={{ pointerEvents: 'none' }}>
      <div className="hb-pop whitespace-nowrap flex items-center gap-1.5 bg-[#fffaf2]/95 border-2 border-[#c8714e] text-[#3c2f2f] text-xs font-extrabold pl-2 pr-1 py-1 rounded-full shadow-lg">
        <span>{hover.icon}</span>
        <span>{hover.label}</span>
        <span
          className={`ml-1 text-[10px] font-black px-1.5 py-0.5 rounded-full ${
            hover.inReach ? 'bg-[#c8714e] text-white' : 'bg-[#ece6dc] text-[#7c6655]'
          }`}
        >
          {hover.inReach ? 'Click / E' : 'Walk closer'}
        </span>
      </div>
    </Html>
  );
};

// ---------------------------------------------------------------------------
// Solid physics boxes for vehicles (must be rendered inside <Physics> — see Scene.tsx)
// ---------------------------------------------------------------------------
export const LifePhysicsColliders: React.FC = () => {
  const eastOpen = useGameStore((s) => s.unlockedStreets.east);
  return (
    <RigidBody type="fixed" colliders={false}>
      {/* Supply pallet + the rolls and buckets in front of it */}
      <CuboidCollider args={[4.6, 1.2, 5.3]} position={[PALLET_POS[0], 0.75, PALLET_POS[2] + 0.9]} />
      {eastOpen && (
        <>
          <CuboidCollider args={[1.3, 2, 3.6]} position={[LUMBER_COUNTER_POS[0], 1.5, LUMBER_COUNTER_POS[2]]} />
          <CuboidCollider args={[1.3, 2, 3.6]} position={[ELECTRONICS_COUNTER_POS[0], 1.5, ELECTRONICS_COUNTER_POS[2]]} />
        </>
      )}
    </RigidBody>
  );
};

// ---------------------------------------------------------------------------
// Controller
// ---------------------------------------------------------------------------
export const InteractionController: React.FC = () => {
  const { camera, scene, gl } = useThree();
  const mode = useGameStore((s) => s.mode);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const ndc = useMemo(() => new THREE.Vector2(), []);
  const mouseNdc = useRef(new THREE.Vector2(0, 0));
  const mouseInside = useRef(false);
  const lastHoverRef = useRef(0);
  const needsAccum = useRef(0);
  const activityKeyRef = useRef(0);
  const elapsedRef = useRef(0);
  /** Was the need already (almost) full when the activity started? Then don't auto-stop it */
  const startedFullRef = useRef(false);

  // ---------- Measure real furniture footprints (for walking collision & sit-down paths) ----------
  const lastMeasure = useRef(0);
  const measure = useMemo(
    () => ({
      inv: new THREE.Matrix4(),
      rel: new THREE.Matrix4(),
      box: new THREE.Box3(),
      part: new THREE.Box3(),
      pos: new THREE.Vector3(),
    }),
    []
  );
  const measureFootprints = () => {
    const furniture = useGameStore.getState().blueprint.furniture as unknown as (FurnLite & {
      type: string;
      rotationY: number;
    })[];
    const seen = new Set<string>();
    scene.traverse((node) => {
      if (!node.userData?.glowGroup) return;
      node.getWorldPosition(measure.pos);
      const item = furniture.find(
        (f) => Math.abs(f.position[0] - measure.pos.x) < 0.25 && Math.abs(f.position[2] - measure.pos.z) < 0.25
      );
      if (!item || NON_BLOCKING_TYPES.has(item.type) || seen.has(item.id)) return;
      node.updateWorldMatrix(true, true);
      measure.inv.copy(node.matrixWorld).invert();
      measure.box.makeEmpty();
      node.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!(mesh as unknown as { isMesh?: boolean }).isMesh || !mesh.geometry) return;
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        if (!mesh.geometry.boundingBox) return;
        measure.rel.multiplyMatrices(measure.inv, mesh.matrixWorld);
        measure.part.copy(mesh.geometry.boundingBox).applyMatrix4(measure.rel);
        measure.box.union(measure.part);
      });
      if (measure.box.isEmpty()) return;
      const b = measure.box;
      // Skip flat things (rugs) and things hanging overhead (lights)
      if (b.max.y < 0.5 || b.min.y > 3) return;
      const lx = (b.min.x + b.max.x) / 2;
      const lz = (b.min.z + b.max.z) / 2;
      const hx = Math.max(0.2, (b.max.x - b.min.x) / 2 - 0.08);
      const hz = Math.max(0.2, (b.max.z - b.min.z) / 2 - 0.08);
      const c = Math.cos(item.rotationY);
      const sn = Math.sin(item.rotationY);
      furnitureFootprints.set(item.id, {
        cx: item.position[0] + lx * c + lz * sn,
        cz: item.position[2] - lx * sn + lz * c,
        hx,
        hz,
        rot: item.rotationY,
        top: b.max.y,
        lx,
        lz,
      });
      seen.add(item.id);
    });
    furnitureFootprints.forEach((_, id) => {
      if (!seen.has(id)) furnitureFootprints.delete(id);
    });
  };

  // The supply pallet (and the rolls & buckets in front of it) is solid too
  useEffect(() => {
    extraObstacles.set('pallet', {
      cx: PALLET_POS[0],
      cz: PALLET_POS[2] + 0.9,
      hx: 4.6,
      hz: 5.3,
      rot: 0,
      top: 1.5,
      lx: 0,
      lz: 0.9,
    });
    return () => {
      extraObstacles.delete('pallet');
    };
  }, []);

  const pickAt = (x: number, y: number): PickTarget | null => {
    ndc.set(x, y);
    raycaster.setFromCamera(ndc, camera);
    raycaster.far = 60;
    const hits = raycaster.intersectObjects(scene.children, true);
    const furniture = useGameStore.getState().blueprint.furniture as unknown as FurnLite[];
    for (const h of hits) {
      const r = classifyHit(h, furniture);
      if (r === 'skip') continue;
      if (r === 'block') return null;
      return r;
    }
    return null;
  };

  // Register pickers for BuilderController's click / E handling
  useEffect(() => {
    lifePickers.crosshair = () => pickAt(0, 0);
    lifePickers.screen = (clientX: number, clientY: number) => {
      const rect = gl.domElement.getBoundingClientRect();
      return pickAt(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
    };
    return () => {
      lifePickers.crosshair = null;
      lifePickers.screen = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, scene, gl]);

  // Track the free mouse (for hover labels when the mouse isn't locked)
  useEffect(() => {
    const dom = gl.domElement;
    const onMove = (e: PointerEvent) => {
      const rect = dom.getBoundingClientRect();
      mouseNdc.current.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      mouseInside.current = true;
    };
    const onLeave = () => {
      mouseInside.current = false;
    };
    dom.addEventListener('pointermove', onMove);
    dom.addEventListener('pointerleave', onLeave);
    return () => {
      dom.removeEventListener('pointermove', onMove);
      dom.removeEventListener('pointerleave', onLeave);
    };
  }, [gl]);

  // Esc closes the bubbles
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && useLifeStore.getState().menu) useLifeStore.getState().closeMenu();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Entering / leaving Play mode
  useEffect(() => {
    const L = useLifeStore.getState();
    if (mode === 'builder') {
      L.grantStarterIfNeeded();
    } else {
      if (L.activity) L.endActivity(undefined, true);
      L.closeMenu();
      L.setHover(null);
    }
  }, [mode]);

  useFrame((_, delta) => {
    const nowMs = performance.now();
    if (nowMs - lastMeasure.current > 1000) {
      lastMeasure.current = nowMs;
      measureFootprints();
    }
    if (mode !== 'builder') return;
    const dt = Math.min(delta, 0.1);
    const game = useGameStore.getState();
    const L = useLifeStore.getState();
    const now = performance.now();

    // ---------- Hover label ----------
    if (now - lastHoverRef.current > 120) {
      lastHoverRef.current = now;
      const locked = document.pointerLockElement === gl.domElement;
      let target: PickTarget | null = null;
      if (!L.menu && !L.activity && !game.drivingVehicleId && (locked || mouseInside.current)) {
        target = locked ? pickAt(0, 0) : pickAt(mouseNdc.current.x, mouseNdc.current.y);
      }
      const info = target ? hoverLabelFor(target) : null;
      if (target && info) {
        lifePickers.lastHover = target;
        const key =
          target.kind === 'furniture'
            ? `f:${target.id}`
            : target.kind === 'dropped'
            ? `d:${target.id}`
            : target.kind === 'wall'
            ? `w:${target.wallId}`
            : target.kind === 'truck'
            ? 'truck'
            : target.kind === 'counter'
            ? `c:${target.store}`
            : 'pallet';
        const anchor: [number, number, number] =
          target.kind === 'pallet'
            ? [PALLET_POS[0], 3.6, PALLET_POS[2]]
            : [target.point[0], Math.max(target.point[1] + 0.9, 1.8), target.point[2]];
        L.setHover({ key, label: info.label, icon: info.icon, anchor, inReach: targetInReach(target) });
      } else {
        lifePickers.lastHover = null;
        L.setHover(null);
      }
    }

    // ---------- Activity timing ----------
    const act = L.activity;
    // Timers & need refills only run once she's actually seated / in position
    const inPosition =
      !!act && (activityRuntime.key !== act.key ? !act.path : activityRuntime.phase === 'active');
    if (act && inPosition && !act.exiting) {
      if (act.key !== activityKeyRef.current) {
        activityKeyRef.current = act.key;
        elapsedRef.current = 0;
        startedFullRef.current = !!act.endWhenFull && L.needs[act.endWhenFull] >= 95;
      }
      elapsedRef.current += dt;
      if (Math.abs(elapsedRef.current - L.activityElapsed) > 0.1) L.setActivityElapsed(elapsedRef.current);
      if (act.duration && elapsedRef.current >= act.duration) {
        if (act.onFinish) L.addNeeds(act.onFinish);
        act.onComplete?.();
        L.endActivity();
        return;
      }
    }

    // ---------- Needs (applied 4× a second) ----------
    if (game.photoMode || L.shopOpen) return;
    needsAccum.current += dt;
    if (needsAccum.current < 0.25) return;
    const step = needsAccum.current;
    needsAccum.current = 0;
    const needDelta: Partial<Needs> = {};
    (Object.keys(NEED_DRAIN_PER_SEC) as NeedKey[]).forEach((k) => {
      const sleeping = act?.pose === 'lie' && act.perSecond?.energy;
      // Sleeping slows hunger & fun loss so she doesn't wake up starving
      const drain = NEED_DRAIN_PER_SEC[k] * (sleeping && k !== 'energy' ? 0.3 : 1);
      needDelta[k] = -drain * step + (inPosition && !act?.exiting ? act?.perSecond?.[k] ?? 0 : 0) * step;
    });
    L.addNeeds(needDelta);

    const full = act?.endWhenFull;
    if (act && inPosition && !act.exiting && full && !startedFullRef.current && useLifeStore.getState().needs[full] >= 99.5) {
      const info = NEED_INFO[full];
      L.endActivity(`${info.icon} ${info.label} is full! All done.`);
      if (full === 'energy') soundFX.playRewardChime();
    }

    // Keep the handoff position fresh for reach checks (BuilderController writes it too)
    void cameraHandoff.playerPos;
  });

  return (
    <>
      {/* (The hb-pop / hb-float CSS animations live in ui/LifeHud.tsx, outside the 3D canvas) */}
      <SupplyPallet />
      <DiningChairs />
      <StoreCounters />
      <DroppedItems />
      <DeliveryService />
      {mode === 'builder' && (
        <>
          <ActivityProps />
          <ActionBubbles />
          <HoverLabel />
        </>
      )}
    </>
  );
};
