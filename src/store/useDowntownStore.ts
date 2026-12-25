/**
 * The downtown demo's game state: coins, the bag, mission progress, conversations and the rules around placing.
 * Money follows the lot: a new piece uses one from the bag or is bought with delivery, a removed piece goes back
 * into the bag, so every way of building (click, drag, crew, undo, redo) pays the same way.
 */
import { CHATS, lunchReply, notYetReply, REPLIES } from '../engine/downtown/chats';
import type { Feeling } from '../engine/faceRig';
import { create } from 'zustand';
import { getInteractiveAssetSpec } from '../data/assets';
import { DOWNTOWN_ACTIVE, DOWNTOWN_FRESH } from '../engine/downtown/flag';
import {
  DELIVERY_PAY, INSPECTION_BONUS, PERMIT_GRANT, START_COINS, deliveredPrice, listPrice, sellPrice,
} from '../engine/downtown/economy';
import {
  HOUSE_SLOTS, STAGES, currentStage, matchSlots, slotsOf, snapToSlot, stageProgress, type HouseSlot, type StageId, type StageProgress,
} from '../engine/downtown/housePlan';
import { ERRAND_MONEY, LUNCH_ORDERS, MECHANICS, MISSIONS, COOKOUT_GUESTS, beatFor, type ActionId, type Beat, type MissionStep, type TalkCtx } from '../engine/downtown/missions';
import { castById, type NpcId } from '../engine/downtown/cast';
import { checkPlacement, ruleGroupOf } from '../engine/downtown/rules';
import { SHOPS, type Shop } from '../engine/downtown/layout';
import { BAYS, bayOf, garage, resetGarage, startJob, usedCare, type CarCare, type ServiceId } from '../engine/downtown/garage';
import { isApprovedVehicle, TOWN_CAR_PREFIX, type ApprovedVehicleId } from '../engine/vehicleRules';
import type { SolidPiece } from '../engine/assetCollision';
import { ROOF_STYLES, onMyRoof, type RoofId } from '../engine/downtown/roofs';
import { defaultLayerElevationFt, type LinearRunSegment } from '../engine/interactiveSnap';
import { isTownOwned, placementHooks, useInteractiveAssetsStore, type PlacedInteractiveAsset } from './useInteractiveAssetsStore';

const SAVE_KEY = 'hearth_and_beam_downtown_v1';
/** Things that happen once: doing them early still counts when their mission comes round. */
const ONCE = new Set(['permit', 'inspect_asked', 'inspect', 'party']);
const SHELL: readonly StageId[] = ['floor', 'walls', 'rooms', 'roof', 'outside'];

export interface DowntownSave {
  coins: number;
  bag: Record<string, number>;
  mission: number;
  /** Every event so far, and the counts when the current mission began. */
  events: Record<string, number>;
  base: Record<string, number>;
  lunchFor: NpcId | null;
  giftGiven: boolean;
  invited: NpcId[];
  /** The approved car parked at the player's lot. */
  car: ApprovedVehicleId;
  /** The roof on the player's own house. */
  roof: RoofId;
  /** What each of your cars has left: oil, fluids, blades, tread. */
  care: Partial<Record<ApprovedVehicleId, CarCare>>;
}
const fresh = (): DowntownSave => ({ coins: START_COINS, bag: {}, mission: 0, events: {}, base: {}, lunchFor: null, giftGiven: false, invited: [], car: 'car_sedan_4door', roof: 'gable', care: {} });

function load(): DowntownSave {
  if (typeof localStorage === 'undefined') return fresh();
  if (DOWNTOWN_FRESH) { localStorage.removeItem(SAVE_KEY); return fresh(); }
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as Partial<DowntownSave> | null;
    return raw && typeof raw.coins === 'number' ? { ...fresh(), ...raw, car: isApprovedVehicle(raw.car ?? '') ? raw.car! : fresh().car, roof: ROOF_STYLES.some((r) => r.id === raw.roof) ? raw.roof! : 'gable' } : fresh();
  } catch { return fresh(); }
}

/** Things the scene does for the store (walking people around); set by the scene, absent in tests. */
export const downtownScene: { sendInspector: ((arrived: () => void) => void) | null; sendInspectorHome: (() => void) | null; startParty: ((guests: readonly NpcId[]) => void) | null } =
  { sendInspector: null, sendInspectorHome: null, startParty: null };

export type Panel = 'journal' | 'bag' | 'map' | 'car' | 'music' | 'sky' | 'garage' | null;
interface DowntownState extends DowntownSave {
  talk: { npc: NpcId; beat: Beat; reply: string | null; /** Questions already asked this time. */ asked: readonly number[]; /** The face for the answer; left out, it follows the words. */ feeling?: Feeling } | null;
  shop: Shop['id'] | null;
  panel: Panel;
  inspectorHere: boolean;
  toast: { text: string; seq: number } | null;
  progress: StageProgress;
  filled: ReadonlyMap<string, string>;
  /** Person within talking distance (HUD prompt). */
  near: NpcId | null;
  /** Name of the seat in reach (E sits down). */
  seat: string | null;
  /** The player's flashlight is on. */
  torch: boolean;
  /** Lamp or fire in reach (E switches or tends it). */
  use: string | null;
  /** What H would do with the player's ladder here. */
  ladder: string | null;
  /** What the player last did to the campfire. */
  fire: 'lit' | 'out' | null;
  emit: (event: string, n?: number) => void;
  say: (text: string) => void;
  startTalk: (npc: NpcId) => void;
  choose: (action: ActionId) => void;
  closeTalk: () => void;
  /** Small talk: asks one of their questions (engine/downtown/chats). */
  ask: (i: number) => void;
  openShop: (id: Shop['id'] | null) => void;
  setPanel: (p: Panel) => void;
  buy: (specId: string, n?: number) => boolean;
  sell: (specId: string, n?: number) => boolean;
  fillWithCrew: () => number;
  /** Swaps the parked car for another approved one. */
  pickCar: (id: ApprovedVehicleId) => boolean;
  /** Pays for the picked jobs and starts them on the car in the bay. */
  service: (ids: readonly ServiceId[]) => boolean;
  pickRoof: (id: RoofId) => void;
  restart: () => void;
}

let toastSeq = 1;
const add = (m: Record<string, number>, k: string, n: number) => ({ ...m, [k]: (m[k] ?? 0) + n });
const toPieces = (): readonly PlacedInteractiveAsset[] => useInteractiveAssetsStore.getState().items;
const emptyProgress = stageProgress(new Map());

export const missionNow = (s: Pick<DowntownState, 'mission'>) => MISSIONS[s.mission] ?? null;
/** How far a step is: { have, need }. */
export function stepState(step: MissionStep, s: Pick<DowntownState, 'events' | 'base' | 'progress'>): { have: number; need: number } {
  if (step.kind === 'stage') { const p = s.progress[step.stage]; return { have: p.done, need: p.total }; }
  const need = step.count ?? 1, total = s.events[step.event] ?? 0;
  const counted = ONCE.has(step.event) || step.event.startsWith('place:') ? total : total - (s.base[step.event] ?? 0);
  return { have: Math.min(need, Math.max(0, counted)), need };
}
export const shellDone = (p: StageProgress) => SHELL.every((id) => p[id].done >= p[id].total);

export const useDowntownStore = create<DowntownState>((set, get) => {
  /** Finish the mission when all its steps are done (and the next one too, if it already is). */
  const advance = () => {
    for (let guard = 0; guard < MISSIONS.length; guard++) {
      const s = get(), m = missionNow(s);
      if (!m || !m.steps.every((st) => { const x = stepState(st, s); return x.have >= x.need; })) return;
      set({ mission: s.mission + 1, base: { ...s.events }, coins: s.coins + m.reward, bag: m.gift ? add(s.bag, m.gift, 1) : s.bag });
      get().say(`${m.title}: done!${m.reward ? ` +${m.reward} coins.` : ''} ${m.done}`);
    }
  };
  return {
    ...load(),
    talk: null, shop: null, panel: null, inspectorHere: false, toast: null, near: null, seat: null, torch: false, use: null, ladder: null, fire: null,
    progress: emptyProgress, filled: new Map(),

    emit: (event, n = 1) => {
      set((s) => ({ events: add(s.events, event, n) }));
      advance();
    },
    say: (text) => set({ toast: { text, seq: toastSeq++ } }),

    startTalk: (npc) => {
      const s = get();
      const ctx: TalkCtx = {
        npc, mission: missionNow(s)?.id ?? null, permit: (s.events.permit ?? 0) > 0, lunchFor: s.lunchFor, giftGiven: s.giftGiven,
        shellDone: shellDone(s.progress), inspected: (s.events.inspect ?? 0) > 0, inspectorHere: s.inspectorHere, invited: s.invited, partyOn: (s.events.party ?? 0) > 0,
        garageBusy: !!garage.job, carInBay: !!carBay(), did: Object.fromEntries(Object.entries(s.events).map(([k, n]) => [k, n - (s.base[k] ?? 0)])), bag: s.bag,
      };
      useInteractiveAssetsStore.getState().cancelPlacing();
      set({ talk: { npc, beat: beatFor(ctx), reply: null, asked: [] }, panel: null, shop: null });
      s.emit('talk');
      s.emit(`talk:${npc}`);
    },
    closeTalk: () => set({ talk: null }),
    ask: (i) => {
      const t = get().talk, chat = t && CHATS[t.npc][i];
      if (t && chat) set({ talk: { ...t, reply: chat.say, feeling: chat.feeling, asked: [...t.asked, i] } });
    },

    choose: (action) => {
      const s = get(), t = s.talk;
      if (!t) return;
      const reply = (text: string) => set({ talk: { ...t, reply: text, feeling: undefined } });
      switch (action) {
        case 'close': set({ talk: null }); return;
        case 'permit':
          if (!s.events.permit) { set({ coins: s.coins + PERMIT_GRANT }); s.emit('permit'); }
          reply(REPLIES.permit);
          return;
        case 'take_lunch': {
          const n = (s.events.deliver ?? 0) + (s.events.lunch_taken ?? 0);
          const to = LUNCH_ORDERS[n % LUNCH_ORDERS.length];
          set({ lunchFor: to });
          s.emit('lunch_taken');
          reply(lunchReply(to));
          return;
        }
        case 'hand_lunch':
          if (s.lunchFor !== t.npc) return;
          set({ lunchFor: null, coins: s.coins + DELIVERY_PAY });
          s.emit('deliver');
          reply(REPLIES.hand_lunch);
          return;
        case 'gift_lantern':
          set({ giftGiven: true, bag: add(s.bag, 'cc0_diya_lantern', 1) });
          set({ talk: null, shop: 'hardware' });
          return;
        case 'shop': {
          const id = castById(t.npc).shop;
          if (id && id !== 'townhall') set({ talk: null, shop: id });
          return;
        }
        case 'ask_inspection':
          s.emit('inspect_asked');
          set({ talk: null });
          if (downtownScene.sendInspector) downtownScene.sendInspector(() => { set({ inspectorHere: true }); get().say('Quill is at your lot, ready to inspect.'); });
          else set({ inspectorHere: true });
          return;
        case 'inspect': {
          const missing = SHELL.filter((id) => s.progress[id].done < s.progress[id].total);
          if (missing.length) {
            reply(notYetReply(STAGES.find((x) => x.id === missing[0])!.title));
            return;
          }
          s.emit('inspect');
          set({ inspectorHere: false });
          downtownScene.sendInspectorHome?.();
          reply(REPLIES.approved);
          return;
        }
        case 'invite':
          if (!s.invited.includes(t.npc)) set({ invited: [...s.invited, t.npc] });
          s.emit('invite');
          reply(REPLIES.invite);
          return;
        case 'garage': set({ talk: null, panel: 'garage' }); return;
        case 'errand_cash':
          set({ coins: s.coins + ERRAND_MONEY });
          s.emit('errand_cash');
          reply(REPLIES.errand_cash);
          return;
        case 'errand_done': s.emit('errand_done'); set({ talk: null }); return;
        case 'fix_crate': {
          const bag = add(s.bag, 'ret_hw_roll_duct_tape', -1);
          if (bag.ret_hw_roll_duct_tape <= 0) delete bag.ret_hw_roll_duct_tape;
          set({ bag });
          reply(REPLIES.fix_crate);
          s.emit('crate_fixed');
          return;
        }
        case 'belt':
          set({ bag: add(s.bag, 'carry_tool_belt_carpenter', 1) });
          reply(REPLIES.belt);
          s.emit('belt');
          return;
        case 'take_cold':
          reply(REPLIES.take_cold);
          s.emit('cold_taken');
          return;
        case 'hand_cold':
          reply(REPLIES.hand_cold);
          s.emit('cold_done');
          return;
        case 'cookout_invite':
          reply(REPLIES.cookout_invite);
          s.emit(`cookout:${t.npc}`);
          s.emit('cookout_invite');
          return;
        case 'cookout':
          downtownScene.startParty?.(COOKOUT_GUESTS);
          reply(REPLIES.cookout);
          s.emit('cookout');
          return;
        case 'party':
          downtownScene.startParty?.(s.invited);
          s.emit('party');
          reply(REPLIES.party);
          return;
      }
    },

    openShop: (id) => set({ shop: id, panel: null, talk: null }),
    setPanel: (panel) => set({ panel, shop: null }),

    buy: (specId, n = 1) => {
      const s = get(), cost = listPrice(specId) * n;
      if (!getInteractiveAssetSpec(specId) || n < 1) return false;
      if (s.coins < cost) { s.say(`You need ${cost - s.coins} more coins. Basil pays for lunch runs.`); return false; }
      set({ coins: s.coins - cost, bag: add(s.bag, specId, n) });
      s.emit('buy', n);
      s.emit(`buy:${specId}`, n);
      if (s.shop) s.emit(`buy_at:${s.shop}`, n);
      return true;
    },
    sell: (specId, n = 1) => {
      const s = get();
      if ((s.bag[specId] ?? 0) < n || n < 1) return false;
      const bag = add(s.bag, specId, -n);
      if (bag[specId] <= 0) delete bag[specId];
      set({ bag, coins: s.coins + sellPrice(specId) * n });
      s.emit('sell', n);
      return true;
    },

    fillWithCrew: () => {
      const s = get(), specId = useInteractiveAssetsStore.getState().placingSpecId;
      if (!specId) { s.say('Pick a piece first, then press F and the crew will fill its outlines.'); return 0; }
      if ((s.events.place ?? 0) < 3) { s.say('Place 3 pieces yourself first. Then the crew will help.'); return 0; }
      const open = HOUSE_SLOTS.filter((x) => !s.filled.has(x.id) && x.accepts.includes(specId));
      // One stage at a time, so doors for the bedroom never go up before the outside walls.
      const stage = STAGES.find((x) => open.some((o) => o.stage === x.id))?.id;
      const todo = open.filter((o) => o.stage === stage);
      if (!todo.length) { s.say('No outline takes that piece.'); return 0; }
      const uids = useInteractiveAssetsStore.getState().placeBatch(specId, todo.map((o) => slotPose(o, specId)));
      if (uids.length) { get().say(`The crew placed ${uids.length}.`); get().emit('crew'); }
      return uids.length;
    },

    pickCar: (id) => {
      const ia = useInteractiveAssetsStore.getState();
      if (!isApprovedVehicle(id)) return false;
      if (ia.drivingVehicleUid || ia.vehicleTransition) { get().say('Get out first, then change cars.'); return false; }
      if (garage.job) { get().say('Your car is in work at the garage. Wait until it is done.'); return false; }
      useInteractiveAssetsStore.setState((s) => ({ items: s.items.map((i) => (i.uid === 'town-car' ? { ...i, specId: `${TOWN_CAR_PREFIX}${id}`, partStates: {} } : i)) }));
      set({ car: id });
      return true;
    },

    service: (ids) => {
      const s = get(), ia = useInteractiveAssetsStore.getState(), it = ia.items.find((i) => i.uid === 'town-car'), bay = carBay();
      if (!it || garage.job || !ids.length) return false;
      if (!bay) { s.say('Park straight in a bay first, then get out.'); return false; }
      if (ia.drivingVehicleUid || ia.vehicleTransition) { s.say('Hop out first. Nobody stays in the car while it is worked on.'); return false; }
      const job = startJob(ids, s.car, bay, it.rotationY);
      if (!job) { s.say(`That is done in the ${bay === 'lift' ? 'quick lane, the right-hand bay' : 'lift bay, on the left'}.`); return false; }
      if (s.coins < job.paid) { garage.job = null; s.say(`You need ${job.paid - s.coins} more coins for that.`); return false; }
      // Doors shut, and the car rolls square onto its marks.
      useInteractiveAssetsStore.setState((q) => ({ items: q.items.map((i) => (i.uid === 'town-car' ? { ...i, partStates: { ...Object.fromEntries(Object.keys(i.partStates).map((k) => [k, false])) }, position: [BAYS[bay].x, i.position[1], BAYS[bay].z] as [number, number, number], rotationY: Math.cos(i.rotationY) > 0 ? 0 : Math.PI } : i)) }));
      set({ coins: s.coins - job.paid, panel: null });
      get().say(job.paid ? `${job.paid} coins. Moss is on it.` : 'On the house. Moss is on it.');
      return true;
    },

    pickRoof: (id) => { if (!ROOF_STYLES.some((r) => r.id === id)) return; set({ roof: id }); get().say(get().progress.roof.done >= get().progress.roof.total ? 'Your new roof is on.' : 'Picked. It goes on when the roof stage is finished.'); },

    restart: () => {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(SAVE_KEY);
      resetGarage();
      set({ ...fresh(), talk: null, shop: null, panel: null, inspectorHere: false });
    },
  };
});

/** The bay the player's car stands in, if it is parked straight in one. */
export const carBay = () => { const i = useInteractiveAssetsStore.getState().items.find((q) => q.uid === 'town-car'); return i ? bayOf(i.position[0], i.position[2], i.rotationY) : null; };
/** What the player's present car has left. Changed in place while driving; saved with everything else. */
export function careNow(): CarCare { const s = useDowntownStore.getState(); return (s.care[s.car] ??= usedCare()); }

/** Where a piece goes to fill a slot: ceiling lights and wall items keep the height their model needs. */
export function slotPose(slot: HouseSlot, specId: string): LinearRunSegment {
  const spec = getInteractiveAssetSpec(specId);
  const y = spec && spec.mount ? defaultLayerElevationFt(spec) : slot.position[1];
  return { position: [slot.position[0], y, slot.position[2]], rotationY: slot.rotationY };
}

// ── Rules and money on the lot ──
/** Why this one piece may not go there, or null. Used for the red ghost. */
export function placementProblem(specId: string, seg: LinearRunSegment): string | null {
  const s = useDowntownStore.getState();
  if (!s.events.permit) return 'You need a building permit first: ask Wren at Town Hall.';
  const c = checkPlacement({ uid: 'ghost', specId, position: seg.position, rotationY: seg.rotationY, scaleX: seg.scaleX }, toPieces());
  if (!c.ok) return c.reason;
  return (s.bag[specId] ?? 0) > 0 || s.coins >= deliveredPrice(specId) ? null : `Not enough coins: ${deliveredPrice(specId)} delivered, ${listPrice(specId)} at a shop.`;
}

/** Checks each piece in turn against the rules, the pieces before it, the bag and the wallet. */
export function gatePlacement(specId: string, segments: readonly LinearRunSegment[]): { segments: LinearRunSegment[]; reason: string | null } {
  const s = useDowntownStore.getState();
  const fail = (reason: string, ok: LinearRunSegment[]) => ({ segments: ok, reason });
  const spec = getInteractiveAssetSpec(specId);
  if (!spec) return fail('That item is not in the build menu.', []);
  if (!s.events.permit) { blocked(); return fail('You need a building permit first: ask Wren at Town Hall.', []); }
  if (ruleGroupOf(spec) === 'vehicle') { blocked(); return fail('Vehicles are not for sale in this demo.', []); }
  const on: SolidPiece[] = [...toPieces()], ok: LinearRunSegment[] = [];
  let coins = s.coins, bag = s.bag[specId] ?? 0, reason: string | null = null;
  for (const seg of segments) {
    const piece: SolidPiece = { uid: `new-${ok.length}`, specId, position: seg.position, rotationY: seg.rotationY, scaleX: seg.scaleX };
    const c = checkPlacement(piece, on);
    if (!c.ok) { reason = c.reason; continue; }
    if (bag > 0) bag--;
    else if (coins >= deliveredPrice(specId)) coins -= deliveredPrice(specId);
    else { reason = `Not enough coins: it costs ${deliveredPrice(specId)} delivered, or ${listPrice(specId)} at a shop.`; break; }
    on.push(piece);
    ok.push(seg);
  }
  if (!ok.length) blocked();
  return { segments: ok, reason };
}
const blocked = () => useDowntownStore.getState().emit('blocked');

/** Pays for new pieces and puts removed ones back in the bag. */
export function settleLot(prev: readonly PlacedInteractiveAsset[], next: readonly PlacedInteractiveAsset[]): void {
  const before = new Map(prev.map((i) => [i.uid, i])), after = new Set(next.map((i) => i.uid));
  const added = next.filter((i) => !before.has(i.uid) && !isTownOwned(i.uid)), gone = prev.filter((i) => !after.has(i.uid) && !isTownOwned(i.uid));
  const st = useDowntownStore.getState();
  if (added.length || gone.length) {
    let { coins } = st;
    const bag = { ...st.bag };
    for (const i of gone) bag[i.specId] = (bag[i.specId] ?? 0) + 1;
    for (const i of added) {
      if ((bag[i.specId] ?? 0) > 0) { if (--bag[i.specId] === 0) delete bag[i.specId]; }
      else coins = Math.max(0, coins - deliveredPrice(i.specId));
    }
    useDowntownStore.setState({ coins, bag });
  }
  const wasFilled = useDowntownStore.getState().filled;
  const filled = matchSlots(next.filter((i) => !isTownOwned(i.uid)));
  useDowntownStore.setState({ filled, progress: stageProgress(filled) });
  const s = useDowntownStore.getState();
  if (added.length) {
    s.emit('place', added.length);
    for (const id of new Set(added.map((i) => i.specId))) s.emit(`place:${id}`, added.filter((i) => i.specId === id).length);
    const uids = new Set(added.map((i) => i.uid));
    if ([...filled].some(([slot, uid]) => uids.has(uid) && !wasFilled.has(slot))) s.emit('plan_snap');
  }
  if (gone.length) s.emit('remove', gone.length);
  if (!added.length && !gone.length) s.emit('lot', 0);
}

/** Starts the demo's rules on the current lot. Returns a function that switches them off again. */
export function startDowntownRules(): () => void {
  const ia = useInteractiveAssetsStore;
  const filled = matchSlots(ia.getState().items.filter((i) => !isTownOwned(i.uid)));
  useDowntownStore.setState({ filled, progress: stageProgress(filled) });
  placementHooks.gate = gatePlacement;
  placementHooks.problem = placementProblem;
  placementHooks.assist = (specId, aim, at) => {
    const spec = getInteractiveAssetSpec(specId), d = useDowntownStore.getState();
    if (spec && ruleGroupOf(spec) === 'rooftop' && d.progress.roof.done >= d.progress.roof.total) {
      const y = onMyRoof(d.roof, at.position[0], at.position[2], spec.footprintFt[0] / 2, spec.footprintFt[1] / 2);
      if (y !== null) return { position: [at.position[0], y, at.position[2]], rotationY: at.rotationY, label: 'On your roof' };
    }
    const slot = snapToSlot(specId, aim[0], aim[1], useDowntownStore.getState().filled);
    if (!slot) return null;
    const p = slotPose(slot, specId);
    return { position: p.position as [number, number, number], rotationY: p.rotationY, label: `Blueprint: ${slot.part}` };
  };
  const offItems = ia.subscribe((s, p) => {
    if (s.items === p.items) return;
    settleLot(p.items, s.items);
  });
  const offSave = useDowntownStore.subscribe((s, p) => {
    if (s.coins === p.coins && s.bag === p.bag && s.mission === p.mission && s.events === p.events && s.lunchFor === p.lunchFor && s.giftGiven === p.giftGiven && s.invited === p.invited && s.car === p.car && s.roof === p.roof && s.care === p.care) return;
    queueSave();
  });
  return () => {
    offItems(); offSave();
    placementHooks.gate = null; placementHooks.assist = null; placementHooks.problem = null;
  };
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function queueSave() {
  if (!DOWNTOWN_ACTIVE || typeof localStorage === 'undefined') return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(flushDowntownSave, 250);
}
export function flushDowntownSave(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  if (!DOWNTOWN_ACTIVE) return;
  const { coins, bag, mission, events, base, lunchFor, giftGiven, invited, car, roof, care } = useDowntownStore.getState();
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ coins, bag, mission, events, base, lunchFor, giftGiven, invited, car, roof, care })); } catch { /* storage full or blocked: keep playing */ }
}

/** Mechanics the player has used, for the journal's checklist. */
export const mechanicsDone = (events: Record<string, number>) => MECHANICS.filter((m) => (events[m.id] ?? 0) > 0).length;
export { SHOPS, slotsOf, currentStage };
