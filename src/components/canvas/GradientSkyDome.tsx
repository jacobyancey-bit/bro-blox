import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { AERIAL_FOG_GLSL } from '../../engine/heightFog';

/** Inside the 460-unit far plane even after following the camera to the world edge. */
const DOME_RADIUS = 420;

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize( position );
  // Centred on the camera: the dome never gets closer, only the gradient is seen
  vec4 mvPosition = modelViewMatrix * vec4( position + cameraPosition, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
}
`;

const FRAG = /* glsl */ `
uniform vec3 uFogColor;
uniform vec3 uZenith;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uSunStrength;
varying vec3 vDir;
${AERIAL_FOG_GLSL}
void main() {
  vec3 dir = normalize( vDir );
  // Horizon = the colour a fully hazed far hill fades to, so terrain melts into the sky
  vec3 horizon = hbAerialFogColor( uFogColor, 1000.0 );
  float t = pow( smoothstep( -0.02, 0.62, dir.y ), 0.75 );
  vec3 col = mix( horizon, uZenith, t );
  // Sun glow that follows the sun arc: wide warm halo plus a soft disc
  float s = max( dot( dir, uSunDir ), 0.0 );
  col += uSunColor * uSunStrength * ( pow( s, 10.0 ) * 0.22 + pow( s, 90.0 ) * 0.35 + pow( s, 900.0 ) * 1.1 );
  gl_FragColor = vec4( col, 1.0 );
}
`;

type Props = {
  zenithColor: string;
  sunColor: string;
  sunPosition: [number, number, number];
  /** 0 at night (no glow), 1 in daylight */
  sunStrength: number;
};

/**
 * Stylized gradient sky dome (terrain spec "Sky"): horizon colour from the live fog colour
 * (weather tints included), zenith per time of day, a sun glow following the sun arc.
 * Uniforms are written in the renderer's unlit output colour space, the same space three.js
 * uses for fog, so the horizon matches fully fogged geometry exactly.
 */
export const GradientSkyDome: React.FC<Props> = ({ zenithColor, sunColor, sunPosition, sunStrength }) => {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: {
          uFogColor: { value: new THREE.Color() },
          uZenith: { value: new THREE.Color() },
          uSunColor: { value: new THREE.Color() },
          uSunDir: { value: new THREE.Vector3(0, 1, 0) },
          uSunStrength: { value: 1 },
        },
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
        fog: false,
        toneMapped: false,
      }),
    []
  );

  useEffect(() => () => material.dispose(), [material]);

  const zenith = useMemo(() => new THREE.Color(zenithColor), [zenithColor]);
  const sun = useMemo(() => new THREE.Color(sunColor), [sunColor]);
  material.uniforms.uSunDir.value.set(sunPosition[0], sunPosition[1], sunPosition[2]).normalize();
  material.uniforms.uSunStrength.value = sunStrength;

  const onBeforeRender = (renderer: THREE.WebGLRenderer, scene: THREE.Scene) => {
    // three.js' getUnlitUniformColorSpace: output space on screen, linear into a render target
    const space = renderer.getRenderTarget() === null ? renderer.outputColorSpace : THREE.LinearSRGBColorSpace;
    const u = material.uniforms;
    const fogColor = scene.fog ? scene.fog.color : zenith;
    fogColor.getRGB(u.uFogColor.value, space);
    zenith.getRGB(u.uZenith.value, space);
    sun.getRGB(u.uSunColor.value, space);
  };

  return (
    <mesh
      name="gradient-sky-dome"
      material={material}
      renderOrder={-1000}
      frustumCulled={false}
      onBeforeRender={onBeforeRender as unknown as THREE.Object3D['onBeforeRender']}
      userData={{ noGlow: true }}
      raycast={() => null}
    >
      <sphereGeometry args={[DOME_RADIUS, 32, 16]} />
    </mesh>
  );
};
