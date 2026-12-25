/** Ties the headphones, the dash mount and the radio together, once a frame. */
import { useInteractiveAssetsStore } from '../store/useInteractiveAssetsStore';
import { useMusicPlayerStore } from '../store/useMusicPlayerStore';
import { useDowntownStore } from '../store/useDowntownStore';
import { CAR_RADIO, CLIP_SECS, DON_ON_HEAD, DON_SECS, LINKS, dock, donning } from './carMusic';
import { musicPlayerEngine } from './musicPlayerEngine';
import { setWorldLevel, worldLevel } from './soundBus';
import { soundFX } from './soundEffects';
import { MP3_SOURCE, vehicleRadioEngine } from './vehicleRadio';
import { townCarOf } from './vehicleRules';

/** The player's device is joined to this car's radio. */
export const joined = (): boolean => !!dock.uid && !!dock.link && dock.t >= CLIP_SECS + LINKS[dock.link].secs;
const setStation = (uid: string, to: number) => { const ia = useInteractiveAssetsStore.getState(), now = ia.items.find((i) => i.uid === uid)?.radioStationIndex ?? 0; if (now !== to) ia.cycleVehicleRadioStation(uid, to - now); };

/** P. On foot: headphones on or off. In a car: the radio over to the music player, or back off. */
export function pressHeadphones(): void {
  const ia = useInteractiveAssetsStore.getState(), m = useMusicPlayerStore.getState();
  if (ia.vehicleTransition || donning.t >= 0) return;
  if (ia.drivingVehicleUid) { const uid = ia.drivingVehicleUid, on = ia.items.find((i) => i.uid === uid)?.radioStationIndex === MP3_SOURCE; setStation(uid, on ? 0 : MP3_SOURCE); useDowntownStore.getState().emit('dock'); return; }
  donning.t = 0; donning.on = !m.headphonesOn;
  useDowntownStore.getState().emit('headphones');
}
function ears(on: boolean): void {
  const m = useMusicPlayerStore.getState();
  if (on) { soundFX.playHeadphonesOn(); m.setHeadphones(true); setWorldLevel(0, 0.4); void m.resumeLast(); }
  else { m.pauseHere(); m.setHeadphones(false); setWorldLevel(1, 0.5); soundFX.playHeadphonesOff(); }
}
let was: string | null = null, linked = false, carryOn = false;
export function stepMusic(dt: number): void {
  const ia = useInteractiveAssetsStore.getState(), m = useMusicPlayerStore.getState();
  if (donning.t >= 0) { const b = donning.t; donning.t += Math.min(dt, 0.1); if (b < DON_ON_HEAD && donning.t >= DON_ON_HEAD) ears(donning.on); if (donning.t >= DON_SECS) donning.t = -1; }
  // Nobody drives with their ears covered: they come off as the door opens.
  if (m.headphonesOn && (ia.vehicleTransition || ia.drivingVehicleUid)) { carryOn = m.isPlaying; donning.t = -1; ears(false); }
  if (!m.headphonesOn && donning.t < 0 && worldLevel() === 0) setWorldLevel(1);
  const uid = ia.drivingVehicleUid;
  if (uid !== was) {
    if (was) { m.pauseHere(); dock.uid = null; dock.t = 0; dock.link = null; linked = false; }
    was = uid;
    if (uid) { const car = townCarOf(ia.items.find((i) => i.uid === uid)?.specId ?? ''); dock.uid = uid; dock.t = 0; dock.link = car ? CAR_RADIO[car].link : 'aux'; if (carryOn) setStation(uid, MP3_SOURCE); carryOn = false; }
  }
  if (!uid || !dock.link) return;
  const before = dock.t; dock.t += dt;
  if (before < CLIP_SECS * 0.5 && dock.t >= CLIP_SECS * 0.5) soundFX.playUiClick();
  const on = joined(), wants = (ia.items.find((i) => i.uid === uid)?.radioStationIndex ?? 0) === MP3_SOURCE;
  if (on && !linked) { linked = true; if (dock.link === 'bluetooth') soundFX.playPop(); if (dock.link === 'fm' && wants) vehicleRadioEngine.static_(0.7, 0.12); }
  if (on && wants && !m.isPlaying && !starting) { starting = true; void m.resumeLast().then(() => musicPlayerEngine.setEraAudioProfile(3, LINKS[dock.link ?? 'aux'].top)).finally(() => { starting = false; }); }
  if (!wants && m.isPlaying) m.pauseHere();
}
let starting = false;
