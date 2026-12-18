import * as THREE from 'three';

const COZY_WARM_TINT = new THREE.Color('#fff9f0');

export interface HarmonizeOptions {
  /** Override albedo texture (e.g., Quaternius color-palette PNG for OBJ packs) */
  overrideMap?: THREE.Texture;
  /** True for tiny color-palette PNGs so colors stay crisp without UV bleeding */
  isPaletteTexture?: boolean;
  /** Optional subtle warmth tint */
  warmTint?: boolean;
}

/**
 * Unified Cozy Art-Direction Material Harmonizer.
 * Ensures assets from different packs (.glb, .obj, Kenney, Quaternius, AmbientCG)
 * share consistent PBR roughness, shadow reception, color space, and warm sunlit lighting
 * so packs never visually clash with each other!
 */
export function harmonizeObjectMaterials(
  root: THREE.Object3D,
  options: HarmonizeOptions = {}
): void {
  const { overrideMap, isPaletteTexture = false, warmTint = true } = options;

  if (overrideMap) {
    overrideMap.colorSpace = THREE.SRGBColorSpace;
    if (isPaletteTexture) {
      overrideMap.magFilter = THREE.NearestFilter;
      overrideMap.minFilter = THREE.NearestFilter;
      overrideMap.generateMipmaps = false;
    } else {
      overrideMap.anisotropy = 4;
    }
    overrideMap.needsUpdate = true;
  }

  root.traverse((node) => {
    if (!(node as THREE.Mesh).isMesh) return;
    const mesh = node as THREE.Mesh;
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const convertSingle = (orig: THREE.Material): THREE.Material => {
      if (orig instanceof THREE.MeshStandardMaterial || orig instanceof THREE.MeshPhysicalMaterial) {
        const mat = orig.clone();
        if (overrideMap) {
          mat.map = overrideMap;
          mat.color.set('#ffffff');
        }
        if (mat.map) {
          mat.map.colorSpace = THREE.SRGBColorSpace;
          mat.map.needsUpdate = true;
        }
        // Keep stylized leaf/flower alpha cutouts crisp and double-sided
        if (mat.transparent || mat.alphaTest > 0) {
          mat.alphaTest = Math.max(0.42, mat.alphaTest);
          mat.side = THREE.DoubleSide;
        }
        // Normalize roughness & metalness into our cozy stylized band so nothing looks overly plastic or wet
        mat.roughness = Math.max(0.58, Math.min(0.88, mat.roughness || 0.78));
        if (mat.metalness < 0.5) {
          mat.metalness = Math.min(0.12, mat.metalness);
        }
        mat.envMapIntensity = 0.68;
        if (warmTint) {
          mat.color.multiply(COZY_WARM_TINT);
        }
        mat.needsUpdate = true;
        return mat;
      }

      // Upgrade legacy Phong / Lambert / Basic materials (common in OBJ/FBX packs) to harmonized PBR Standard
      const legacyColor =
        'color' in orig && (orig as THREE.MeshPhongMaterial).color instanceof THREE.Color
          ? (orig as THREE.MeshPhongMaterial).color.clone()
          : new THREE.Color('#ffffff');

      const legacyMap =
        overrideMap ??
        ('map' in orig ? ((orig as THREE.MeshPhongMaterial).map ?? null) : null);

      if (legacyMap) {
        legacyMap.colorSpace = THREE.SRGBColorSpace;
        legacyMap.needsUpdate = true;
      }

      const std = new THREE.MeshStandardMaterial({
        color: overrideMap ? new THREE.Color('#ffffff') : legacyColor,
        map: legacyMap,
        roughness: 0.78,
        metalness: 0.06,
        envMapIntensity: 0.68,
      });

      if (warmTint) {
        std.color.multiply(COZY_WARM_TINT);
      }

      return std;
    };

    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map(convertSingle);
    } else if (mesh.material) {
      mesh.material = convertSingle(mesh.material);
    } else {
      mesh.material = new THREE.MeshStandardMaterial({
        color: COZY_WARM_TINT,
        map: overrideMap ?? null,
        roughness: 0.78,
        metalness: 0.06,
      });
    }
  });
}
