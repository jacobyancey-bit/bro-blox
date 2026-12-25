/** Lighter shapes for the town's own copies of models (made by scripts/town_lite.sh). The player's pieces keep the full ones. */
import * as THREE from 'three';
import { useGLTF } from '@react-three/drei';

const URL = '/models/town_lite.glb';
useGLTF.preload(URL);
const nameOf = (url: string) => url.split('/').pop()!.replace('.glb', '');
/** The light shape for each mesh of a model, by the order they come in; undefined where the full one is used. */
export function useTownLite(url: string): (k: number) => THREE.BufferGeometry | undefined {
  const { nodes } = useGLTF(URL) as unknown as { nodes: Record<string, THREE.Mesh> }, name = nameOf(url);
  return (k) => nodes[`${name}-${k}`]?.geometry;
}
const swapped = new WeakSet<THREE.Object3D>();
/** Puts the light shapes into a model only the town uses, once. */
export function useLiteScene(url: string): THREE.Group {
  const { scene } = useGLTF(url), lite = useTownLite(url);
  if (!swapped.has(scene)) { swapped.add(scene); let k = 0; scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { const g = lite(k++); if (g) m.geometry = g; } }); }
  return scene as unknown as THREE.Group;
}
