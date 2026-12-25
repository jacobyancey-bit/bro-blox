/**
 * Every light in the town after dark: street lamps, shop and house interiors, headlights, tail lights and walkers' torches.
 *
 * three.js slows down with each light it is given and stutters whenever the number changes, so these are not three.js
 * lights. They are one table of numbers that every lit material reads (added to three's own lighting step below), so a
 * lamp lights walls, people, cars and ground alike, none are dropped for being far away, and switching them costs nothing.
 * Walls stop them: a light inside a shop stays in that shop and spills out of its front, and street light stays outside.
 * Units: feet, with brightness as candela per square foot on the same scale as the sun in TileLabScene.
 */
import * as THREE from 'three';
import { NEIGHBOUR_HOUSES, SHOPS, SHOP_DEPTH_FT, SHOP_FRONT_Z, STREET_LAMPS, type StreetLamp } from './layout';
import { surfaceY } from './ground';
import { HOUSE_D_FT, HOUSE_MIN, HOUSE_W_FT } from './housePlan';
import { GARAGE } from './garage';

export type LampKind = StreetLamp['kind'] | 'shop' | 'house' | 'pump' | 'porch';
export interface TownLamp { kind: LampKind; x: number; y: number; z: number; color: string; power: number; cut: number; /** Index into ROOMS, -1 open air, -2 open air and shining down only. */ room: number; /** Stands for all the light leaving that building; not seen inside it. */ spill?: true }

/** What each fitting is: where its bulb sits, how bright, and how far it carries. */
export const LAMP_SPEC: Record<StreetLamp['kind'], { specId: string; bulbY: number; arm: number; color: string; power: number; cut: number; down: boolean }> = {
  cobra: { specId: 'street_light_cobra_30ft', bulbY: 29.7, arm: 9, color: '#ffe2b4', power: 1660, cut: 74, down: true },
  post: { specId: 'street_light_post_top_12ft', bulbY: 11.7, arm: 0, color: '#ffd59a', power: 330, cut: 44, down: false },
  lantern: { specId: 'ext_lantern_post', bulbY: 6.85, arm: 0, color: '#ffc27a', power: 74, cut: 25, down: false },
};

export interface Room { x0: number; x1: number; z0: number; z1: number; top: number }
/** Closed buildings: shops, then the neighbour houses, then the mechanic shop, then the player's own house once it has its roof. */
export const ROOMS: readonly Room[] = [
  ...SHOPS.map((s) => ({ x0: s.x0, x1: s.x0 + s.modules * 4, z0: SHOP_FRONT_Z, z1: SHOP_FRONT_Z + SHOP_DEPTH_FT, top: 8.2 })),
  ...NEIGHBOUR_HOUSES.map((h) => ({ x0: h.minX, x1: h.minX + HOUSE_W_FT, z0: h.minZ, z1: h.minZ + HOUSE_D_FT, top: 8.2 + (h.y ?? 0) })),
  { x0: GARAGE.x0, x1: GARAGE.x1, z0: GARAGE.z0, z1: GARAGE.z1, top: GARAGE.top },
  { x0: HOUSE_MIN.x, x1: HOUSE_MIN.x + HOUSE_W_FT, z0: HOUSE_MIN.z, z1: HOUSE_MIN.z + HOUSE_D_FT, top: 0 },
];
export const OWN_ROOM = ROOMS.length - 1, GARAGE_ROOM = OWN_ROOM - 1;

/** The bulb of the lantern beside each front door, just off the wall. */
export const PORCH_LIGHTS = NEIGHBOUR_HOUSES.map((h) => ({ x: h.minX + 8.15, y: (h.y ?? 0) + 6.1, z: h.minZ + HOUSE_D_FT + 0.62 }));

/** Candela of one ceiling lamp: about 4,000 lumens in a shop, 2,300 in a home. */
const INDOOR_POWER = { shop: 325, home: 185 };
const OUT: TownLamp[] = [
  ...STREET_LAMPS.map((l): TownLamp => {
    const s = LAMP_SPEC[l.kind];
    return { kind: l.kind, x: l.x + Math.sin(l.yaw) * s.arm, y: surfaceY(l.x, l.z) + s.bulbY, z: l.z + Math.cos(l.yaw) * s.arm, color: s.color, power: s.power, cut: s.cut, room: s.down ? -2 : -1 };
  }),
  // Four lamps under the fuel canopy.
  ...[[295, 145], [311, 145], [295, 157], [311, 157]].map(([x, z]): TownLamp => ({ kind: 'pump', x, y: 13.2, z, color: '#f3f6ff', power: 150, cut: 40, room: -2 })),
  // What leaves each building through its windows: the only indoor light anything outside is checked against.
  ...SHOPS.map((s, i): TownLamp => ({ kind: 'shop', x: s.x0 + s.modules * 2, y: 7.3, z: SHOP_FRONT_Z + 4, color: '#ffe0b0', power: 190, cut: 32, room: i, spill: true })),
  ...NEIGHBOUR_HOUSES.map((h, i): TownLamp => ({ kind: 'house', x: h.minX + HOUSE_W_FT / 2, y: 7 + (h.y ?? 0), z: h.minZ + HOUSE_D_FT - 3, color: '#ffc988', power: 180, cut: 34, room: SHOPS.length + i, spill: true })),
  // The mechanic shop's open front lights its driveway.
  { kind: 'shop', x: (GARAGE.x0 + GARAGE.x1) / 2, y: 11.2, z: GARAGE.z0 + 3, color: '#eef3ff', power: 420, cut: 40, room: SHOPS.length + NEIGHBOUR_HOUSES.length, spill: true },
  // A wall lantern beside every front door.
  ...PORCH_LIGHTS.map((p): TownLamp => ({ kind: 'porch', x: p.x, y: p.y, z: p.z, color: '#ffcf94', power: 78, cut: 24, room: -1 })),
];
export const OUTDOOR_LAMPS = OUT.length;
/** The ceiling lamps themselves, room by room: rows of them, spaced so no corner is left dark. */
const INDOOR: TownLamp[] = ROOMS.slice(0, OWN_ROOM).flatMap((r, room) => {
  // Strip lights high over both bays: close work needs three times a shop's light.
  if (room === GARAGE_ROOM) return Array.from({ length: 12 }, (_, i): TownLamp => ({ kind: 'shop', x: r.x0 + ((i % 4) + 0.5) * ((r.x1 - r.x0) / 4), y: r.top - 1.1, z: r.z0 + (Math.floor(i / 4) + 0.5) * ((r.z1 - r.z0) / 3), color: '#eef3ff', power: 620, cut: 34, room }));
  const shop = room < SHOPS.length, cols = shop ? Math.round((r.x1 - r.x0) / 8) : 4, rows = 2, y = r.top - 0.75;
  return Array.from({ length: cols * rows }, (_, i): TownLamp => ({ kind: shop ? 'shop' : 'house', x: r.x0 + ((i % cols) + 0.5) * ((r.x1 - r.x0) / cols), y, z: r.z0 + (Math.floor(i / cols) + 0.5) * ((r.z1 - r.z0) / rows), color: shop ? '#ffe6c0' : '#ffd29c', power: shop ? INDOOR_POWER.shop : INDOOR_POWER.home, cut: 26, room }));
});
export const TOWN_LAMPS: readonly TownLamp[] = [...OUT, ...INDOOR];

// ── The table ──
export const MAX_BEAMS = 40, MAX_PEOPLE = 10, MAX_CARS = 9, MAX_OWN = 14;
const FIXED = TOWN_LAMPS.length, N = FIXED + MAX_OWN, R = ROOMS.length;
const AT = { lamp: 1, color: 1 + N, room: 1 + N * 2, roomTop: 1 + N * 2 + R, beam: 1 + N * 2 + R * 2, dir: 1 + N * 2 + R * 2 + MAX_BEAMS, people: 1 + N * 2 + R * 2 + MAX_BEAMS * 2, car: 1 + N * 2 + R * 2 + MAX_BEAMS * 2 + MAX_PEOPLE };
const SIZE = AT.car + MAX_CARS * 2;
/** x of the first entry: 0 by day, 1 at full night. y: beams in use. */
export const townTable = new Float32Array(SIZE * 4);
/**
 * The table travels as a one-row picture, sent once when it changes. As a plain list it was sent again for every material
 * drawn, near a fifth of the whole frame. Copies of a material's settings must share it, so a copy is the thing itself.
 */
const townTex = new THREE.DataTexture(townTable, SIZE, 1, THREE.RGBAFormat, THREE.FloatType);
townTex.clone = () => townTex;
townTex.needsUpdate = true;
export const townTexture = townTex;
const put = (i: number, x: number, y: number, z: number, w: number) => { const o = i * 4; townTable[o] = x; townTable[o + 1] = y; townTable[o + 2] = z; townTable[o + 3] = w; townTex.needsUpdate = true; };
const tint = TOWN_LAMPS.map((l) => new THREE.Color(l.color));
TOWN_LAMPS.forEach((l, i) => put(AT.lamp + i, l.x, l.y, l.z, l.cut));
// Each room also keeps which lamps are its own, so a wall is only ever checked against the lamps that can reach it.
ROOMS.forEach((r, i) => { put(AT.room + i, r.x0, r.x1, r.z0, r.z1); const a = TOWN_LAMPS.findIndex((l) => l.room === i && !l.spill); put(AT.roomTop + i, r.top, 0, Math.max(0, a), a < 0 ? 0 : a + TOWN_LAMPS.filter((l) => l.room === i && !l.spill).length); });

/** When each lamp comes on as it gets dark (0 to 1): not all in the same instant. */
const wakes = TOWN_LAMPS.map((l, i) => (l.kind === 'shop' ? 0.05 : 0.18 + ((i * 0.61803) % 1) * 0.5));
export const lampOn = (i: number, level: number): number => THREE.MathUtils.smoothstep(level, wakes[i], wakes[i] + 0.12) * (i < STREET_LAMPS.length ? lampFault[i] ?? 1 : 1);
/**
 * How much of any lamp's light the eye can make out. Daylight is thousands of times stronger than a headlight, so by day a
 * beam shows nothing at all; it comes up as the sun goes down. Rooms keep about half: little sun gets in.
 */
export const lampSeen = (level: number): number => THREE.MathUtils.smoothstep(level, 0.12, 0.95) ** 1.3;
export const INDOOR_SEEN = 0.5;
/**
 * Eyes adjust: a room at 10 foot-candles does not look twenty times brighter than a street at half of one. Light is
 * measured in real foot-candles and shown through this curve, which can never pass EYE_TOP, under the sun (2.3).
 */
export const EYE_TOP = 1.7;
export const asSeen = (fc: number): number => fc / (1 + fc / EYE_TOP);
/** Lamps that are broken or under repair: how much light they still give (index into STREET_LAMPS). */
export const lampFault: Record<number, number> = {};
/** Lights that come and go: the campfire, a carried torch, and whatever the player has built. `null` puts one out. */
const own: boolean[] = Array(MAX_OWN).fill(false), ownTint = new THREE.Color();
export function setOwn(i: number, l: { x: number; y: number; z: number; color: string; power: number; cut: number } | null): void {
  own[i] = !!l && l.power > 0;
  if (!l || !own[i]) { put(AT.lamp + FIXED + i, 0, -1e4, 0, 1); return put(AT.color + FIXED + i, 0, 0, 0, -1); }
  ownTint.set(l.color);
  put(AT.lamp + FIXED + i, l.x, l.y, l.z, l.cut);
  put(AT.color + FIXED + i, ownTint.r * l.power, ownTint.g * l.power, ownTint.b * l.power, roomAt(l.x, l.y, l.z));
}
const roomAt = (x: number, y: number, z: number) => { for (let i = 0; i < R; i++) { const b = ROOMS[i], top = townTable[(AT.roomTop + i) * 4]; if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && y < top) return i; } return -1; };
/** Is this spot inside one of the town's rooms? */
export const indoors = (x: number, y: number, z: number): boolean => roomAt(x, y, z) >= 0;
/** How wet the open ground is, and how bright the sky it mirrors. */
export function setWet(wet: number, sky: number): void { townTable[(AT.roomTop + 1) * 4 + 1] = wet; townTable[(AT.roomTop + 2) * 4 + 1] = sky; townTex.needsUpdate = true; }
export function setNight(level: number, ownHouseClosed: boolean): void {
  let used = own.some(Boolean) ? 1 : 0;
  for (let i = 0; i < FIXED; i++) { const l = TOWN_LAMPS[i], k = l.power * lampOn(i, level); if (k > 0) used = 1; put(AT.color + i, tint[i].r * k, tint[i].g * k, tint[i].b * k, l.room); }
  // Only the lamps that are on are gone through: by day that is just what the player built.
  townTable[0] = used; townTable[2] = level > 0.04 ? 0 : FIXED; townTable[3] = own.lastIndexOf(true) + 1;
  townTable[AT.roomTop * 4 + 1] = lampSeen(level);
  townTable[(AT.roomTop + OWN_ROOM) * 4] = ownHouseClosed ? 8.2 : 0;
  townTex.needsUpdate = true;
}

const taken = new Set<number>();
export function takeBeams(n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < MAX_BEAMS && out.length < n; i++) if (!taken.has(i)) { taken.add(i); out.push(i); }
  return out;
}
export function freeBeams(ids: readonly number[]): void { for (const i of ids) { taken.delete(i); beamOff(i); } }
export function beamOff(i: number): void { townTable[(AT.beam + i) * 4 + 3] = 0; townTex.needsUpdate = true; }
/** `power` below zero is a red lamp. `half` is the cone's half angle in radians. */
export function setBeam(i: number, p: THREE.Vector3, d: THREE.Vector3, power: number, half: number): void { put(AT.beam + i, p.x, p.y, p.z, power); put(AT.dir + i, d.x, d.y, d.z, Math.cos(half)); }
export function countBeams(): void { let n = 0; for (let i = 0; i < MAX_BEAMS; i++) if (townTable[(AT.beam + i) * 4 + 3] !== 0) n = i + 1; townTable[1] = n; townTex.needsUpdate = true; }
/** People and cars throw a shadow from the lamp that lights a spot most. */
export function setShade(people: readonly { x: number; y: number; z: number }[], cars: readonly { x: number; y: number; z: number; yaw: number; len: number }[]): void {
  for (let i = 0; i < MAX_PEOPLE; i++) { const p = people[i]; put(AT.people + i, p?.x ?? 0, p?.y ?? 0, p?.z ?? 0, p ? 1 : 0); }
  for (let i = 0; i < MAX_CARS; i++) { const c = cars[i]; put(AT.car + i * 2, c?.x ?? 0, c?.y ?? 0, c?.z ?? 0, c ? c.len / 2 : 0); put(AT.car + i * 2 + 1, c ? Math.sin(c.yaw) : 0, c ? Math.cos(c.yaw) : 0, 0, 0); }
}

const PARS = /* glsl */ `
uniform highp sampler2D townTx;
#define townT( i ) texelFetch( townTx, ivec2( i, 0 ), 0 )
int townRoom( vec3 p ) { for ( int i = 0; i < ${R}; i ++ ) { vec4 b = townT( ${AT.room} + i ); if ( p.x > b.x && p.x < b.y && p.z > b.z && p.z < b.w && p.y < townT( ${AT.roomTop} + i ).x ) return i; } return - 1; }
/** How much of a lamp at l reaches p past people and cars (1 = all). */
float townShade( vec3 p, vec3 l ) {
	float s = 1.; vec3 v = l - p; float len2 = dot( v.xz, v.xz );
	for ( int i = 0; i < ${MAX_PEOPLE}; i ++ ) {
		vec4 q = townT( ${AT.people} + i ); if ( q.w == 0. ) continue;
		vec2 w = q.xz - p.xz; if ( ( dot( w, w ) < 1.3 && p.y > q.y + .16 ) || dot( w, w ) > 900. ) continue;
		float t = clamp( dot( w, v.xz ) / max( len2, 1e-3 ), 0., 1. ); float y = p.y + v.y * t - q.y; float d = length( w - v.xz * t );
		float wide = y > 4.1 ? .42 : .55, soft = .1 + t * 1.6;
		s = min( s, 1. - ( 1. - smoothstep( wide - soft * .5, wide + soft, d ) ) * ( 1. - smoothstep( 5.0, 5.5 + soft, y ) ) );
	}
	for ( int i = 0; i < ${MAX_CARS}; i ++ ) {
		vec4 c = townT( ${AT.car} + i * 2 ); if ( c.w == 0. ) continue;
		vec2 r = townT( ${AT.car + 1} + i * 2 ).xy; vec3 o = p - c.xyz; vec3 a = vec3( o.x * r.y - o.z * r.x, o.y, o.x * r.x + o.z * r.y ), b = vec3( v.x * r.y - v.z * r.x, v.y, v.x * r.x + v.z * r.y );
		vec3 lo = vec3( - 2.9, .55, - c.w + .25 ), hi = vec3( 2.9, 3.7, c.w - .25 );
		if ( a.y > .5 && all( greaterThan( a, lo - .5 ) ) && all( lessThan( a, hi + 1.2 ) ) ) continue;
		vec3 k = 1. / ( b + vec3( 1e-5 ) ), m = ( lo - a ) * k, n = ( hi - a ) * k, e = min( m, n ), f = max( m, n );
		float near = max( max( e.x, e.y ), e.z ), far = min( min( f.x, f.y ), f.z );
		s = min( s, 1. - smoothstep( 0., .1, far - max( near, 0. ) ) * .92 );
	}
	return s;
}
`;
export const TOWN_PARS = PARS;
/** Rain on every surface the sky can see: darker, smoother, and with puddles on the flat that mirror the sky. */
const WET = /* glsl */ `
#ifdef USE_FOG
{ float wetK = townT( ${AT.roomTop + 1} ).y;
  if ( wetK > .01 ) {
	mat3 wV = mat3( viewMatrix ); vec3 wP = cameraPosition - vViewPosition * wV, wN = normal * wV;
	if ( townRoom( wP ) < 0 ) {
		float up = smoothstep( .1, .9, wN.y ), grass = smoothstep( 1.02, 1.3, material.diffuseColor.g / max( material.diffuseColor.r, .003 ) ), soil = smoothstep( 1.35, 1.8, material.diffuseColor.r / max( material.diffuseColor.b, .003 ) );
		vec2 g = wP.xz * .16, i = floor( g ), f = g - i; f = f * f * ( 3. - 2. * f );
		vec4 h = fract( sin( vec4( dot( i, vec2( 127.1, 311.7 ) ), dot( i + vec2( 1., 0. ), vec2( 127.1, 311.7 ) ), dot( i + vec2( 0., 1. ), vec2( 127.1, 311.7 ) ), dot( i + 1., vec2( 127.1, 311.7 ) ) ) ) * 43758.5453 );
		float pool = smoothstep( .66, .705, mix( mix( h.x, h.y, f.x ), mix( h.z, h.w, f.x ), f.y ) + .06 * sin( wP.x * 1.9 ) * sin( wP.z * 2.3 ) + .03 * sin( wP.x * 5.3 + wP.z * 3.1 ) ) * smoothstep( .985, .998, wN.y ) * ( 1. - grass ) * ( 1. - .85 * soil ) * smoothstep( .35, 1., wetK );
		material.diffuseColor *= mix( 1., .66 + .16 * townT( 0 ).x * townT( ${AT.roomTop} ).y - .28 * pool, wetK * ( .3 + .7 * up ) );
		material.roughness = clamp( mix( material.roughness, mix( mix( .34, .7, grass ), .06, pool ), wetK * up * .85 ), .05, 1. );
		vec3 e = normalize( vViewPosition ); float c = 1. - clamp( dot( e, mix( normal, ( viewMatrix * vec4( 0., 1., 0., 0. ) ).xyz, pool ) ), 0., 1. ); float shine = .02 + .98 * c * c * c * c * c;
		totalEmissiveRadiance += townT( ${AT.roomTop + 2} ).y * vec3( .93, .97, 1. ) * shine * wetK * up * mix( .2, .8, pool ) * ( 1. - .7 * grass );
	}
  }
}
#endif
`;
const STEP = /* glsl */ `
#if defined( RE_Direct )
if ( townT( 0 ).x + townT( 0 ).y > 0. ) {
	mat3 townV = mat3( viewMatrix ); vec3 townP = cameraPosition + geometryPosition * townV, townN = geometryNormal * townV;
	vec3 townSum = vec3( 0. ), townTop = vec3( 0. ), townDir = vec3( 0., 1., 0. ), townAt = vec3( 0. ); float townBest = 0., townNext = 0.;
	int townIn = townRoom( townP );
	int townA = 0, townM = ${OUTDOOR_LAMPS}; if ( townIn >= 0 ) { vec4 r = townT( ${AT.roomTop} + townIn ); townA = int( r.z ); townM = int( r.w ) - townA; } if ( townT( 0 ).z > 0. ) townM = 0;
	if ( townT( 0 ).x > 0. ) for ( int j = 0, townEnd = townM + int( townT( 0 ).w ); j < townEnd; j ++ ) {
		int i = j < townM ? townA + j : ${FIXED} + j - townM;
		vec4 l = townT( ${AT.lamp} + i ); vec3 v = l.xyz - townP; float d2 = dot( v, v ); if ( d2 > l.w * l.w ) continue;
		vec4 c = townT( ${AT.color} + i ); int room = int( c.w ); if ( townIn >= 0 && room != townIn ) continue;
		float d = sqrt( d2 ); v /= d; float n = dot( townN, v ); if ( n <= 0. ) continue;
		float k = d2 / ( l.w * l.w ); k = 1. - k * k; float e = n * k * k / max( d2, 4. );
		if ( room == - 2 ) e *= smoothstep( .05, .5, v.y );
		if ( room >= 0 && townIn < 0 ) e *= townP.y < l.y + 1. ? .5 : 0.;
		vec3 E = c.rgb * e; float g = E.g; townSum += E;
		if ( g > townBest ) { townNext = townBest; townBest = g; townTop = E; townDir = v; townAt = l.xyz; } else townNext = max( townNext, g );
	}
	int townB = int( townT( 0 ).y );
	for ( int i = 0; i < ${MAX_BEAMS}; i ++ ) {
		if ( i >= townB ) break;
		vec4 b = townT( ${AT.beam} + i ); if ( b.w == 0. ) continue;
		vec3 v = b.xyz - townP; float d = length( v ); if ( d > 95. ) continue; v /= d; float n = dot( townN, v ); if ( n <= 0. ) continue;
		vec4 a = townT( ${AT.dir} + i ); float cone = dot( - v, a.xyz ); if ( cone < a.w ) continue;
		float k = d / 95.; k = 1. - k * k; float e = n * smoothstep( a.w, mix( a.w, 1., .75 ), cone ) * k * k * abs( b.w ) / max( d, 1.5 );
		if ( b.w < 0. ) e /= max( d, 1. );
		townSum += e * ( b.w < 0. ? vec3( 1., .05, .03 ) : vec3( 1., .88, .67 ) );
	}
	if ( townBest > .02 ) { float s = townShade( townP + townN * .05, townAt ); townSum -= townTop * ( 1. - mix( 1., s, clamp( 1.4 * ( 1. - townNext / townBest ), .35, 1. ) ) ); townTop *= s; }
	float townSeen = townT( ${AT.roomTop} ).y; if ( townIn >= 0 ) townSeen = max( townSeen, ${INDOOR_SEEN.toFixed(2)} );
	townSeen /= 1. + max( townSum.r, max( townSum.g, townSum.b ) ) / ${EYE_TOP.toFixed(2)};
	townSum = max( townSum - townTop, vec3( 0. ) ) * townSeen; townTop *= townSeen;
	reflectedLight.directDiffuse += townSum * BRDF_Lambert( material.diffuseColor );
	if ( townBest * townSeen > 0. ) { directLight.direction = normalize( townV * townDir ); directLight.color = townTop / max( dot( townN, townDir ), .02 ); directLight.visible = true; RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight ); }
}
#endif
`;
/** Adds the table to three's lighting step. Must run before the first material is compiled. */
let done = false;
export function installTownLights(): void {
  if (done) return;
  done = true;
  THREE.ShaderChunk.lights_pars_begin += PARS;
  THREE.ShaderChunk.lights_fragment_begin += STEP;
  THREE.ShaderChunk.lights_physical_fragment += WET;
  for (const k of ['standard', 'physical', 'lambert', 'phong', 'toon'] as const) (THREE.ShaderLib[k].uniforms as Record<string, THREE.IUniform>).townTx = { value: townTex };
}

/** Light falling on level ground at a spot, the same sum the picture uses. For the lighting audit. */
export function groundLight(x: number, z: number, level = 1): number {
  const y = surfaceY(x, z), room = ROOMS.findIndex((r) => r.top > 0 && x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
  let e = 0;
  TOWN_LAMPS.forEach((l, i) => {
    if (room >= 0 ? l.room !== room || l.spill : l.room >= 0 && !l.spill) return;
    const dx = l.x - x, dy = l.y - y, dz = l.z - z, d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > l.cut * l.cut) return;
    const n = dy / Math.sqrt(d2), k = 1 - (d2 / (l.cut * l.cut)) ** 2;
    e += (l.power * lampOn(i, level) * n * k * k * (l.room === -2 ? THREE.MathUtils.smoothstep(n, 0.05, 0.5) : 1) * (l.room >= 0 && room < 0 ? 0.5 : 1)) / Math.max(4, d2);
  });
  return e;
}

/** What someone is carrying to see by, and where their hand holds it this frame (world feet). RiggedAvatar fills in the hand. */
export interface Holder { kind: 'flashlight' | 'torch' | null; /** What the hands are doing with it, and for how long (s). */ act: 'carry' | 'light' | 'snuff'; t: number; flame: number; tip: THREE.Vector3; dir: THREE.Vector3; held: number; /** The person holding it, and the tip and direction in that person's own space, so it can be placed exactly when the picture is drawn. */ root: THREE.Object3D | null; at: THREE.Vector3; way: THREE.Vector3; /** Looks this way instead of at the player's view (radians), for pictures and tests. */ aim?: { yaw: number; pitch: number } | null }
export const newHolder = (kind: Holder['kind'] = null): Holder => ({ kind, act: 'carry', t: 0, flame: 0, tip: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, 1), held: 0, root: null, at: new THREE.Vector3(), way: new THREE.Vector3(0, 0, 1) });
/** Moves the light to where the hand is this moment. People are posed before they are moved, so the stored spot is a step behind until then. */
export function freshen(h: Holder): void {
  if (!h.root?.parent) return;
  h.root.updateWorldMatrix(true, false); h.tip.copy(h.at).applyMatrix4(h.root.matrixWorld); h.dir.copy(h.way).transformDirection(h.root.matrixWorld);
}
export const playerHold = newHolder();
export const LIGHT_TORCH_S = 2.6, SNUFF_TORCH_S = 2.7;
/** Runs what the hands do. Lighting catches after the third strike; snuffing presses the head on the ground until it dies. */
export function stepHolder(h: Holder, dt: number): void {
  h.t += dt;
  if (h.kind !== 'torch') { h.flame = 0; return; }
  if (h.act === 'light') { h.flame = THREE.MathUtils.smoothstep(h.t, 1.45, 2.5); if (h.t > LIGHT_TORCH_S) { h.act = 'carry'; h.t = 0; h.flame = 1; } }
  else if (h.act === 'snuff') { h.flame = 1 - THREE.MathUtils.smoothstep(h.t, 0.85, 1.6); if (h.t > SNUFF_TORCH_S) { h.act = 'carry'; h.t = 0; h.flame = 0; } }
  else if (h.flame === 0 && h.t > 2.5) h.kind = null; // a dead torch is put away
}
/** Seconds since the player knelt at a fire; below zero when they are not. */
export const playerFire = { t: -1, out: false };
export const canHold = (move: string): boolean => !['work', 'push', 'party', 'sit', 'drive'].includes(move);
