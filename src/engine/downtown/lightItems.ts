/**
 * Light rules: what every light a player can build does. All of them light the room for real the moment they are placed,
 * stay lit until switched off, and look like what they are: how bright, how warm, how far, and where the bulb sits.
 */
import type { PlacedInteractiveAsset } from '../../store/useInteractiveAssetsStore';

export interface LightItem {
  /** Bulb height above the item's own origin, and how far out from the wall (ft). */
  y: number; out?: number;
  /** Same scale as the street lamps (townLights): brightness, reach in feet, colour. */
  power: number; cut: number; color: string;
  /** Real light output it stands for (lumens), and whether it burns with a flame. */
  lumens: number; flame?: boolean;
  /** The model has its own switch and bulb part; the rest are one piece and are switched as a whole. */
  part?: true;
}
const WARM = '#ffd29a', SOFT = '#ffe0b4', CANDLE = '#ffa552', COOL = '#f2f5ff';
const bulb = (y: number, lumens: number, color = WARM, extra: Partial<LightItem> = {}): LightItem => ({ y, lumens, color, power: Math.round(lumens / (4 * Math.PI)), cut: Math.min(34, 10 + Math.sqrt(lumens) * 0.55), ...extra });
export const LIGHT_ITEMS: Readonly<Record<string, LightItem>> = {
  liv_lamp_table: bulb(1.5, 450, WARM, { part: true }), liv_lamp_floor: bulb(5, 800, WARM, { part: true }), ext_lantern_post: bulb(6.85, 1100, WARM, { part: true }),
  decor_sconce_globe: bulb(0.3, 450, SOFT, { part: true, out: 0.6 }), decor_sconce_lantern: bulb(0.3, 450, WARM, { part: true, out: 0.6 }), decor_sconce_picture_light: bulb(0.1, 250, SOFT, { part: true, out: 0.6 }),
  cc0_lamp_bedside: bulb(1.4, 400), cc0_pipe_lamp: bulb(1, 350), cc0_floor_lamp: bulb(4.6, 800), cc0_sconce_industrial: bulb(0.4, 450, WARM, { out: 0.7 }), cc0_caged_wall_lamp: bulb(0.6, 450, SOFT, { out: 0.4 }),
  cc0_chandelier_brass: bulb(1, 1500), cc0_chandelier_crystal: bulb(1, 1800, SOFT), light_chandelier: bulb(1, 1600), cc0_globe_pendant: bulb(0.55, 900, SOFT), cc0_pendant_industrial: bulb(0.25, 1000), cc0_pendant_dome: bulb(0.25, 900),
  cc0_light_socket: bulb(0.12, 600), cc0_security_light: bulb(0.7, 1800, COOL, { out: 0.9 }), light_wall_lantern: bulb(0.6, 600, WARM, { out: 0.45 }), garden_light_path: bulb(1.3, 180),
  cc0_diya_lantern: bulb(0.35, 90, CANDLE, { flame: true, power: 9 }), light_candle_chamberstick: bulb(0.8, 60, CANDLE, { flame: true, power: 7 }), liv_fireplace_hearth: bulb(1.2, 900, '#ff9a48', { flame: true, out: 1.2 }),
  light_lantern_candle_tin_e1900: bulb(0.4, 60, CANDLE, { flame: true, power: 7 }), light_lantern_hurricane_kerosene: bulb(0.6, 120, CANDLE, { flame: true, power: 11 }), light_lantern_mantle_propane: bulb(0.8, 1000, WARM), light_lantern_led_camping: bulb(0.6, 500, COOL),
  light_worklight_magnetic_usbc: bulb(0.6, 500, COOL), dock_light_led_arm: bulb(0.5, 1500, COOL, { out: 0.9 }),
};
/** Things with "light" in the name that give none of their own: switches and road signals run by the town. */
export const NOT_A_LAMP = /switch|mod_strings|traffic_light|flashlight|skylight|taillight|headlight|mod_light|light_torch|light_headlamp|light_spot|light_laser|street_light|dock_comm_light|cord_lamp|lighter|lightning/;
export const LIGHT_WORD = /lamp|lantern|chandelier|sconce|pendant|candle|(^|_)light(_|$)|fireplace_hearth/;
export const BULB = 'Lamp_Bulb_Emissive';
/** New lights start switched on. */
export const startPartStates = (specId: string): Record<string, boolean> => (LIGHT_ITEMS[specId] ? { [BULB]: true } : {});
export const isLit = (i: Pick<PlacedInteractiveAsset, 'specId' | 'partStates'>): boolean => { const l = LIGHT_ITEMS[i.specId]; return !!l && (l.part ? !!i.partStates[BULB] : i.partStates[BULB] !== false); };
export interface LightRule { id: string; rule: string; how: string }
export const LIGHT_RULES: readonly LightRule[] = [
  { id: 'L-1', rule: 'Every light lights up when you build it.', how: 'It comes on as soon as it is placed, and really lights the walls, floor, furniture and people round it.' },
  { id: 'L-2', rule: 'Every light can be switched.', how: 'E beside it turns it off and on. It remembers when you save.' },
  { id: 'L-3', rule: 'Each light has its own brightness.', how: 'Worked out from real bulbs: a candle about 60 lumens, a bedside lamp 400, a chandelier 1,600.' },
  { id: 'L-4', rule: 'Light stays where it belongs.', how: 'Lights in a closed house stay in it. Street lamps do not shine through walls.' },
  { id: 'L-5', rule: 'Street lamps follow the dark.', how: 'They come on one by one at dusk and go off in the morning. 30 ft lamps stand over the traffic, 12 ft lamps on the shopping walk, small lanterns in the park.' },
  { id: 'L-6', rule: 'Vehicles are lit after dark.', how: 'Two beams in front, red lamps behind, brighter red when braking. Yours come on when you drive off in the dark; L switches them. Bikes carry a front light.' },
  { id: 'L-9', rule: 'No lamp beats the sun.', how: 'By day a headlight, street lamp or torch throws no beam you can see. The light comes up as the sun goes down. Rooms are dimmer than outdoors, so lamps inside always show a little.' },
  { id: 'L-10', rule: 'Light meets the blueprint levels.', how: 'Streets, crossings, sidewalks, parking, shops and homes are each measured in foot-candles against the lighting standard, and a test fails if any is too dark or too patchy.' },
  { id: 'L-7', rule: 'Flames flicker, bulbs do not.', how: 'Candles, the fireplace, torches and the campfire waver. Everything else is steady.' },
  { id: 'L-8', rule: 'No light is ever pointed into eyes.', how: 'The flashlight is held at the waist and aimed at the ground ahead.' },
];
