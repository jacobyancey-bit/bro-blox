import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AVATAR_RIG } from '../avatarPoseRig';
import {
  SHAWL_DEPTH,
  SHAWL_FRONT_OPENING,
  SHAWL_PANEL,
  buildShawlDrapeGeometry,
  shawlPanelSurface,
  SHAWL_PROFILE,
  VEST_SHAPE,
  shawlPanelProfile,
  shawlRadiusAt,
  shirtRadiusAt,
  vestProfile,
} from '../fashionLayerShapes';

describe('Quilted Vest stays inside the shirt silhouette', () => {
  it('hugs the shirt capsule within a thin offset at every height', () => {
    for (const p of vestProfile(40)) {
      const shirt = shirtRadiusAt(p.y);
      expect(shirt, `shirt exists at y=${p.y.toFixed(2)}`).toBeGreaterThan(0);
      expect(p.x - shirt).toBeGreaterThan(0); // never sinks into the shirt
      expect(p.x - shirt).toBeLessThanOrEqual(VEST_SHAPE.offset + 1e-9);
    }
  });

  it('ends above the belly curve, so nothing pokes out below the shirt', () => {
    expect(VEST_SHAPE.yBottom).toBeGreaterThanOrEqual(AVATAR_RIG.torso.yMin);
    // the widest point of the vest is no wider than the shirt plus the offset
    const maxR = Math.max(...vestProfile(40).map((p) => p.x));
    expect(maxR).toBeLessThanOrEqual(AVATAR_RIG.torso.radius + VEST_SHAPE.offset + 1e-9);
  });
});

describe('Starlight Shawl drapes over the shoulders', () => {
  it('covers both shoulder caps (every point of the shoulder ball above its centre sits inside the drape)', () => {
    const [sx, sy] = [Math.abs(AVATAR_RIG.shoulderR[0]), AVATAR_RIG.shoulderR[1]];
    const r = AVATAR_RIG.shoulderRadius;
    for (let a = 0; a <= Math.PI; a += Math.PI / 24) {
      const x = sx + r * Math.cos(a);
      const y = sy + r * Math.sin(a);
      expect(shawlRadiusAt(y), `shoulder point (${x.toFixed(2)}, ${y.toFixed(2)})`).toBeGreaterThan(Math.abs(x) + 0.02);
    }
  });

  it('sits on the collar line at the top and falls to mid-chest, not a ring floating around the neck', () => {
    const top = SHAWL_PROFILE[SHAWL_PROFILE.length - 1];
    const bottom = SHAWL_PROFILE[0];
    expect(top[0]).toBeLessThan(0.4); // narrow at the neck
    expect(top[1]).toBeGreaterThan(AVATAR_RIG.shoulderR[1] + 0.15);
    expect(bottom[1]).toBeLessThan(AVATAR_RIG.shoulderR[1] - 0.25); // reaches down past the shoulders
    // monotonic shoulder slope: widens as it falls
    for (let i = 1; i < SHAWL_PROFILE.length; i++) expect(SHAWL_PROFILE[i][0]).toBeLessThanOrEqual(SHAWL_PROFILE[i - 1][0]);
  });
});

describe('Starlight Shawl front panels lie flat and blend into the drape', () => {
  it('hug the chest within a thin offset (flat, not tubes)', () => {
    for (const p of shawlPanelProfile(40)) {
      const shirt = shirtRadiusAt(p.y);
      expect(shirt).toBeGreaterThan(0);
      expect(p.x - shirt).toBeGreaterThan(0);
      expect(p.x - shirt).toBeLessThanOrEqual(SHAWL_PANEL.offset + 1e-9);
    }
  });

  it('tuck under the drape front edge and start at the drape neckline', () => {
    expect(SHAWL_PANEL.phiOuter).toBeGreaterThan(SHAWL_FRONT_OPENING + 0.1);
    expect(SHAWL_PANEL.phiInner).toBeLessThan(SHAWL_FRONT_OPENING);
    const drapeTopY = SHAWL_PROFILE[SHAWL_PROFILE.length - 1][1];
    expect(Math.abs(SHAWL_PANEL.yTop - drapeTopY)).toBeLessThan(0.1);
    // panels fall well below the drape hem, down the chest
    expect(SHAWL_PANEL.yBottom).toBeLessThan(SHAWL_PROFILE[0][1] - 0.15);
  });
});

describe('Shawl drape blends into the panels (no hard fold line)', () => {
  const geo = buildShawlDrapeGeometry();
  const pos = geo.attributes.position;
  const world = (i: number) => new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i) * SHAWL_DEPTH);

  it('lays the drape front edge just on top of the panel surface', () => {
    // Lathe vertices are column-major: column 0 is phi = +opening, the last column phi = -opening
    const rows = SHAWL_PROFILE.length;
    const cols = pos.count / rows;
    for (const [col, phi] of [[0, SHAWL_FRONT_OPENING], [cols - 1, -SHAWL_FRONT_OPENING]] as const) {
      for (let r = 0; r < rows; r++) {
        const p = world(col * rows + r);
        const panel = shawlPanelSurface(p.y, phi);
        expect(p.distanceTo(panel), `edge col ${col} y=${p.y.toFixed(2)}`).toBeLessThan(0.03);
        // sits on top of the panel, never sinking through it
        expect(Math.hypot(p.x / AVATAR_RIG.torso.scaleX, p.z / AVATAR_RIG.torso.scaleZ)).toBeGreaterThan(
          Math.hypot(panel.x / AVATAR_RIG.torso.scaleX, panel.z / AVATAR_RIG.torso.scaleZ)
        );
      }
    }
  });

  it('curves in smoothly: no jumps between neighbouring columns', () => {
    const rows = SHAWL_PROFILE.length;
    const cols = pos.count / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 1; c < cols; c++) {
        const a = world((c - 1) * rows + r);
        const b = world(c * rows + r);
        expect(a.distanceTo(b)).toBeLessThan(0.2);
      }
    }
  });
});
