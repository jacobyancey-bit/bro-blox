/**
 * How each car's radio takes a music player, and where on the dash it goes. The player clips on the right-hand center
 * vent in every car; what differs is the join, because the radios differ.
 */
import dash from '../data/carDash.json';
import { APPROVED_VEHICLES, type ApprovedVehicleId } from './vehicleRules';

export type MusicLink = 'usb' | 'aux' | 'bluetooth' | 'fm';
export type PowerPort = 'usb-a' | 'usb-c' | '12v';
export interface LinkSpec { name: string; how: string; /** Shown on the radio while it joins, then once it has. */ joining: string; joined: string; /** Seconds to join, and the highest pitch that gets through (Hz). */ secs: number; top: number }
export const LINKS: Readonly<Record<MusicLink, LinkSpec>> = {
  usb: { name: 'USB', how: 'One cable from the player to the car\'s USB port carries the song and charges the player.', joining: 'READING USB', joined: 'USB', secs: 1.6, top: 19000 },
  aux: { name: 'AUX', how: 'A headphone-type plug in the AUX socket carries the song.', joining: 'AUX IN', joined: 'AUX', secs: 0.8, top: 17000 },
  bluetooth: { name: 'Bluetooth', how: 'The radio finds the player and pairs by itself. The cable only charges it.', joining: 'PAIRING...', joined: 'BLUETOOTH', secs: 2.2, top: 16000 },
  fm: { name: 'FM sender', how: 'The radio has no socket, so a small sender plays the song on 87.9 and the radio tunes to it.', joining: 'TUNING 87.9', joined: 'FM 87.9', secs: 2, top: 11000 },
};
/** The port the car was built with, and what has to go between when that port is not a USB one. The player itself takes a type C plug. */
export interface CarRadio { radio: string; built: string; link: MusicLink; power: PowerPort; adapter: string | null; cable: string }
export const CAR_RADIO: Readonly<Record<ApprovedVehicleId, CarRadio>> = {
  car_sedan_4door: { radio: 'Double-height stereo', built: 'mid 2010s', link: 'usb', power: 'usb-a', adapter: null, cable: 'Type A to type C' },
  car_coupe_sport2: { radio: 'Digital stereo', built: 'early 2020s', link: 'usb', power: 'usb-c', adapter: null, cable: 'Type C to type C' },
  car_coupe_2plus2: { radio: 'Touch screen stereo', built: 'early 2020s', link: 'bluetooth', power: 'usb-c', adapter: null, cable: 'Type C to type C' },
  car_coupe_midengine: { radio: 'Touch screen stereo', built: 'early 2020s', link: 'bluetooth', power: 'usb-c', adapter: null, cable: 'Type C to type C' },
  car_liftback_5door: { radio: 'Stereo with an AUX socket', built: 'mid 2000s', link: 'aux', power: '12v', adapter: '12-volt charger with a type A port', cable: 'Type A to type C, and an AUX cable' },
  car_roadster_gt: { radio: 'Classic FM radio', built: '1990s', link: 'fm', power: '12v', adapter: '12-volt FM sender with a type A port', cable: 'Type A to type C' },
};
interface Spot { screen: { at: number[]; n: number[]; w: number; h: number }; vents: { at: number[]; w: number; back: number }[]; wipers: { arms: { part: string; at: number[]; w: number }[]; n: number[]; glass: { a: number[]; b: number[] } } }
export const carDash = (id: ApprovedVehicleId): Spot => (dash as unknown as Record<ApprovedVehicleId, Spot>)[id];
/** Middle of the clipped-in player, in the car's own feet. */
export const mountAt = (id: ApprovedVehicleId): [number, number, number] => { const v = carDash(id).vents.find((q) => q.at[0] < 0 && q.at[0] > -1)!; return [v.at[0] - 0.1, v.at[1] + 0.03, v.back - 0.245]; };
/** A spot on the radio panel: `x` across, `d` below the middle of the screen. */
export const panelAt = (id: ApprovedVehicleId, x: number, d: number): [number, number, number] => { const s = carDash(id).screen; return [x, s.at[1] - d * -s.n[2], s.at[2] - d * s.n[1]]; };

/** What the player's device is doing in the car they are in: 0 = in a pocket, 1 = clipped in and joined. */
export const dock = { uid: null as string | null, t: 0, link: null as MusicLink | null };
/** Headphones going on or off: seconds since the hands started up, or -1. */
export const DON_SECS = 1.05, DON_ON_HEAD = 0.5;
export const donning = { t: -1, on: false };
/** Seconds the hand takes to clip the player in. */
export const CLIP_SECS = 1.3;
export interface MusicRule { id: string; rule: string; how: string }
export const MUSIC_RULES: readonly MusicRule[] = [
  { id: 'S1', rule: 'P puts headphones on.', how: 'Both hands lift them on, the last song carries on from where it stopped, and everything else in the world goes silent. P again takes them off: the song stops and the town is back.' },
  { id: 'S2', rule: 'Headphones come off to drive.', how: 'Getting in clips the player on the dash instead, so the driver hears the road. If a song was playing it carries on through the car.' },
  { id: 'S3', rule: 'Every car has a working radio.', how: 'All eight stations are in every approved car. R changes station; the screen on the dash shows what is on.' },
  { id: 'S4', rule: 'Every car has a place for the player.', how: 'A clip on the middle air vent, the same spot in each car, within reach of the driver.' },
  { id: 'S5', rule: 'The player joins the way that radio needs.', how: 'USB, AUX, Bluetooth, or an FM sender for the classic radio. Each takes its own moment to join and sounds a little different.' },
  { id: 'S8', rule: 'Every plug fits a real port.', how: 'A car has the port of its own age: type A, type C, or only a 12-volt socket. Where there is no USB port, a 12-volt adapter with a type A port goes in between, so the player always charges.' },
  { id: 'S6', rule: 'You choose what a station plays.', how: 'Add your own songs to any station by its kind of music. They play in order, over and over. With none added, the town\'s own songs play.' },
  { id: 'S7', rule: 'Your songs stay yours.', how: 'They are kept in this browser on this computer. Nothing is sent anywhere.' },
];
export const CARS_WITHOUT_RADIO = APPROVED_VEHICLES.filter((v) => !CAR_RADIO[v.id] || !carDash(v.id)).map((v) => v.id);
