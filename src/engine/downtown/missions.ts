/**
 * The demo's story as data: mechanics the player can use, missions, and every conversation. The game runs from
 * these tables and the printed playwright (docs/DOWNTOWN_PLAYWRIGHT.md) is generated from them, so they match.
 */
import { DELIVERY_PAY, INSPECTION_BONUS, PERMIT_GRANT } from './economy';
import type { NpcId } from './cast';
import type { StageId } from './housePlan';

// ── Mechanics ──
export interface Mechanic { id: string; group: string; name: string; how: string }
export const MECHANICS: readonly Mechanic[] = [
  { id: 'walk', group: 'Moving', name: 'Walk', how: 'W A S D or arrow keys' },
  { id: 'run', group: 'Moving', name: 'Run', how: 'Hold Shift while walking' },
  { id: 'jump', group: 'Moving', name: 'Jump', how: 'Space' },
  { id: 'crouch', group: 'Moving', name: 'Crouch', how: 'Hold C' },
  { id: 'look', group: 'Moving', name: 'Look around', how: 'Hold the right mouse button and move the mouse' },
  { id: 'view', group: 'Moving', name: 'First-person view', how: 'V' },
  { id: 'crosswalk', group: 'Moving', name: 'Cross on the walk signal', how: 'Walk over the crosswalk while the signal shows walk' },
  { id: 'climb', group: 'Moving', name: 'Climb a ladder', how: 'E at the foot or the top, then W and S' },
  { id: 'drop', group: 'Moving', name: 'Jump down', how: 'Step off a drop-off on the hill, into the leaf pile' },
  { id: 'ladder', group: 'Moving', name: 'Use your own ladder', how: 'H picks it up, loads it on your car, and leans it on a rock face or shop' },
  { id: 'torch', group: 'Moving', name: 'Flashlight', how: 'T' },
  { id: 'flame', group: 'Moving', name: 'Flame torch', how: 'Y lights it; Y again puts it out' },
  { id: 'campfire', group: 'Moving', name: 'Campfire', how: 'E beside the fire ring in the park lights it or puts it out' },
  { id: 'talk', group: 'People', name: 'Talk to people', how: 'E next to someone, then click a reply or press 1 to 4' },
  { id: 'deliver', group: 'People', name: 'Do a job for pay', how: 'Take a lunch from Basil and hand it over' },
  { id: 'buy', group: 'Money', name: 'Buy items', how: 'Talk to Sol, Basil or Juniper and choose Shop' },
  { id: 'sell', group: 'Money', name: 'Sell items', how: 'The Sell tab in a shop' },
  { id: 'bag', group: 'Money', name: 'Use your bag', how: 'O opens the bag; click an item to place it' },
  { id: 'place', group: 'Building', name: 'Place a piece', how: 'Pick it in the build menu (M) or bag, then left click' },
  { id: 'rotate', group: 'Building', name: 'Turn a piece', how: 'R while placing' },
  { id: 'plan_snap', group: 'Building', name: 'Snap to the blueprint', how: 'Aim at a blue outline that fits the piece' },
  { id: 'crew', group: 'Building', name: 'Ask the crew to help', how: 'F while placing: fills every outline that takes the piece' },
  { id: 'remove', group: 'Building', name: 'Take a piece away', how: 'Right click it while placing; it goes back in your bag' },
  { id: 'undo', group: 'Building', name: 'Undo', how: 'Ctrl + Z' },
  { id: 'switch', group: 'Building', name: 'Switch a light', how: 'E beside any lamp you built' },
  { id: 'blocked', group: 'Building', name: 'Building rules', how: 'Try a spot that breaks a rule: the game says why' },
  { id: 'door', group: 'Building', name: 'Open doors and use things', how: 'E next to a door, lamp, drawer or stove' },
  { id: 'sit', group: 'People', name: 'Sit down', how: 'E next to a chair, sofa, bench or bed; walk to get up' },
  { id: 'inspect', group: 'Building', name: 'Pass inspection', how: 'Ask Quill at Town Hall' },
  { id: 'drive', group: 'Driving', name: 'Get in and drive', how: 'E at any door of your car, then W A S D' },
  { id: 'cockpit', group: 'Driving', name: 'Driver view', how: 'V while driving' },
  { id: 'lights', group: 'Driving', name: 'Headlights', how: 'L while driving' },
  { id: 'radio', group: 'Driving', name: 'Radio', how: 'R while driving: eight stations, then your own music player' },
  { id: 'headphones', group: 'Music', name: 'Put on headphones', how: 'P: the last song carries on and the rest of the world goes quiet. P again takes them off' },
  { id: 'dock', group: 'Music', name: 'Play your songs in the car', how: 'Get in: your player clips on the dash. Press R until the radio says MUSIC PLAYER, or press P' },
  { id: 'my_station', group: 'Music', name: 'Add songs to a station', how: 'Music button on the mission card: pick a kind of music, then add sound files' },
  { id: 'refuel', group: 'Driving', name: 'Refuel', how: 'G beside the pump on Main Street' },
  { id: 'curb', group: 'Driving', name: 'Climb a curb', how: 'Drive over a curb at an angle: each wheel lifts by itself' },
  { id: 'wheels', group: 'Driving', name: 'Set up the wheels', how: 'Stopped in the car, open "Wheels" on the dashboard to change the air, tilt and springs' },
  { id: 'service', group: 'Driving', name: 'Have your car serviced', how: 'Park in a bay at Tread & Torque Garage on Main Street, get out, and talk to Moss' },
  { id: 'tyre', group: 'Driving', name: 'Fit a new tyre', how: 'Park in the lift bay and pick a tyre: the wheel comes off, is refitted and balanced' },
  { id: 'trunk', group: 'Driving', name: 'Open the trunk', how: 'E behind a car whose trunk opens' },
  { id: 'repair', group: 'Driving', name: 'See the town repaired', how: 'If you break something, watch the crew close the area, clear up, rebuild and reopen it' },
  { id: 'skills', group: 'Driving', name: 'Pass a driving test', how: 'In the Duskhollow week: weave, back up, turn round, pull away and stop. The mission card says how' },
  { id: 'park', group: 'Driving', name: 'Park in a stall', how: 'Stop inside white lines and press E to get out' },
];

// ── Missions ──
export type StepKind =
  | { kind: 'event'; event: string; count?: number }
  | { kind: 'stage'; stage: StageId };
export type MissionStep = StepKind & { text: string };
export interface Mission {
  id: string; title: string; giver: NpcId; why: string; steps: readonly MissionStep[]; reward: number; done: string;
  /** Day of the Duskhollow week, after the twelve building missions. */
  day?: number;
  /** An item that goes in the bag with the coins. */
  gift?: string;
}
const ev = (text: string, event: string, count?: number): MissionStep => ({ kind: 'event', text, event, ...(count ? { count } : {}) });
const st = (text: string, stage: StageId): MissionStep => ({ kind: 'stage', text, stage });

export const MISSIONS: readonly Mission[] = [
  { id: 'welcome', title: 'Welcome to downtown', giver: 'rosa', reward: 50, why: 'You own an empty lot on Main Street. Rosa shows you how to get around.',
    steps: [ev('Walk to Rosa on the sidewalk by your lot and press E', 'talk:rosa'), ev('Run (hold Shift)', 'run'), ev('Jump (Space)', 'jump'), ev('Crouch (hold C)', 'crouch'), ev('Switch to first-person view (V)', 'view')],
    done: 'You can get around. Time to get a plan.' },
  { id: 'permit', title: 'A plan and a permit', giver: 'wren', reward: 0, why: 'Nobody builds without a permit. Town Hall is straight across the crosswalk.',
    steps: [ev('Cross Main Street on the walk signal', 'crosswalk'), ev('Ask Wren at Town Hall for a building permit', 'permit')],
    done: `Permit approved, and a ${PERMIT_GRANT} coin starter grant with it.` },
  { id: 'lunch_run', title: 'Lunch run', giver: 'basil', reward: 40, why: `Basil pays ${DELIVERY_PAY} coins for each lunch you hand over.`,
    steps: [ev('Take a lunch from Basil at the Copper Kettle Café', 'lunch_taken'), ev('Hand over 2 lunches', 'deliver', 2)],
    done: 'Hot lunches, happy town. Basil always has more if you need coins.' },
  { id: 'shop_smart', title: 'Shop smart', giver: 'sol', reward: 40, why: 'Shop prices beat the build menu, which adds a delivery fee.',
    steps: [ev('Talk to Sol at Sunny Hammer Hardware', 'talk:sol'), ev('Buy 6 floor squares', 'buy:arch_floor_tile_4x4', 6), ev('Sell the old lantern Sol gave you', 'sell')],
    done: 'You bought low and sold what you did not need.' },
  { id: 'floor', title: 'Lay the floor', giver: 'rosa', reward: 60, why: 'Everything stands on the floor, so it comes first.',
    steps: [ev('Place 3 floor squares yourself on the blue outlines', 'place:arch_floor_tile_4x4', 3), st('Finish the floor (press F to let the crew help)', 'floor')],
    done: 'Flat and square. Walls next.' },
  { id: 'walls', title: 'Raise the walls', giver: 'rosa', reward: 80, why: 'The outlines mark walls, windows and the front door.',
    steps: [st('Finish the outside walls, windows and front door', 'walls'), st('Finish the inside walls and doors', 'rooms'), ev('Open a door (E)', 'door')],
    done: 'Now it looks like a house.' },
  { id: 'roof', title: 'Put a roof on it', giver: 'rosa', reward: 80, why: 'Roof sections need walls under them.',
    steps: [st('Finish the roof', 'roof'), st('Add the porch, mailbox and lantern', 'outside')],
    done: 'Dry inside, neat outside. Call the inspector.' },
  { id: 'inspection', title: 'Inspection day', giver: 'quill', reward: INSPECTION_BONUS, why: 'Quill checks the house against the plan and signs it off.',
    steps: [ev('Ask Quill at Town Hall for an inspection', 'inspect_asked'), ev('Meet Quill at your lot and hear the result', 'inspect')],
    done: 'Signed off. The bonus is for furniture.' },
  { id: 'truck_trip', title: 'Car trip', giver: 'juniper', reward: 60, why: 'Your car is parked in front of the lot. Fuel up and visit Cozy Nook.',
    steps: [ev('Get in your car and drive', 'drive'), ev('Refuel at the pump (G)', 'refuel'), ev('Park in a stall by Cozy Nook Furniture and get out', 'park:furniture'), ev('Buy something from Juniper', 'buy_at:furniture')],
    done: 'Good parking. Juniper has everything else you need.' },
  { id: 'furnish', title: 'Make it home', giver: 'juniper', reward: 150, why: 'A home needs a kitchen, a bathroom, a bed and somewhere to sit.',
    steps: [st('Furnish every room on the plan', 'furnish')],
    done: 'It feels like home.' },
  { id: 'housewarming', title: 'Housewarming', giver: 'rosa', reward: 200, why: 'New house, new neighbours. Invite them over.',
    steps: [ev('Invite 3 people in town', 'invite', 3), ev('Tell Rosa the party is on', 'party')],
    done: 'The whole street came. Keep building: the town stays open.' },
  { id: 'tune_up', title: 'Tune-up', giver: 'moss', reward: 90, why: 'Your car has been standing a while: thin oil, tired wipers and one bald tyre.',
    steps: [ev('Talk to Moss at Tread & Torque Garage', 'talk:moss'), ev('Get the quick service (park in the right-hand bay)', 'service:works'), ev('Fit a new tyre (park in the left-hand bay)', 'tyre')],
    done: 'Quiet engine, clear glass and four good tyres.' },

  // The Duskhollow week (docs/specs/duskhollow_game_design_spec.csv, DAY-001 to DAY-007), told with coins and your own lot.
  { id: 'day1', day: 1, title: 'First shift', giver: 'artie', reward: 60, gift: 'bike_cruiser_26', why: 'Artie runs the Hollow Note music corner inside Cozy Nook and needs a hand. Mom needs shopping too.',
    steps: [ev('Meet Artie at the music corner in Cozy Nook', 'talk:artie'), ev('Learn the shelves from Tessa', 'talk:tessa'), ev('Get the shopping money from Mom, by your lot', 'errand_cash'), ev('Buy 2 things at the café market', 'buy_at:cafe', 2), ev('Buy 2 things at Sunny Hammer', 'buy_at:hardware', 2), ev('Take it all to Mom', 'errand_done')],
    done: 'Your first pay, and a bicycle from Artie.' },
  { id: 'day2', day: 2, title: 'Garage reset and yard pass', giver: 'omar', reward: 85, gift: 'light_worklight_magnetic_usbc', why: 'Omar at Sunny Hammer has a driving coupon. Set up a tool corner first.',
    steps: [ev('Get the coupon from Omar at Sunny Hammer', 'talk:omar'), ev('Place a tool chest on your lot', 'place:base_tool_chest'), ev('Weave left and right 4 times at 8 mph or more', 'skill:slalom'), ev('Back up 30 feet in one go', 'skill:reverse')],
    done: 'Yard pass earned, and a work light for the garage.' },
  { id: 'day3', day: 3, title: 'Supply drop', giver: 'marco', reward: 85, why: 'The latch on Marco\'s produce crate has snapped, and Kendra has something for your tools.',
    steps: [ev('See Marco at the café market', 'talk:marco'), ev('Buy duct tape at Sunny Hammer', 'buy:ret_hw_roll_duct_tape'), ev('Mend Marco\'s crate', 'crate_fixed'), ev('Collect a tool belt from Kendra at Sunny Hammer', 'belt')],
    done: 'Crate mended. Your tools have a proper belt now.' },
  { id: 'day4', day: 4, title: 'Street licence', giver: 'bram', reward: 110, gift: 'light_lantern_mantle_propane', why: 'Two more driving tests, then the car needs looking after.',
    steps: [ev('Hear Bram\'s tip at Sunny Hammer', 'talk:bram'), ev('Turn right round in the street (backing up is fine)', 'skill:turn'), ev('From a stop, reach 15 mph within 5 seconds', 'skill:launch'), ev('Have any job done at Tread & Torque Garage', 'service')],
    done: 'Street licence earned, and a lantern for dark evenings.' },
  { id: 'day5', day: 5, title: 'Cold run', giver: 'denise', reward: 110, why: 'Denise has a cooler of eggs and milk for Mom. No bumps, please.',
    steps: [ev('Place a workbench on your lot', 'place:base_workbench'), ev('Take the cooler from Denise at the café market', 'cold_taken'), ev('Drive 600 feet with no crash and no curb', 'skill:smooth'), ev('Hand the cooler to Mom', 'cold_done')],
    done: 'Not one cracked egg.' },
  { id: 'day6', day: 6, title: 'Crash test', giver: 'moss', reward: 150, gift: 'cc0_security_light', why: 'Find out what a knock does to a car, and how to put it right. Everyone is out of the way, so nobody gets hurt.',
    steps: [ev('Brake from 15 mph to a stop within 3 seconds', 'skill:stop'), ev('Drive slowly into something solid', 'crash'), ev('Have the dents taken out (left-hand bay)', 'service:dents')],
    done: 'Heavy haul pass earned, and a bright light for the garage.' },
  { id: 'day7', day: 7, title: 'The cookout', giver: 'mom', reward: 300, gift: 'inst_guitar_acoustic', why: 'The week ends with everyone at your place.',
    steps: [ev('Invite Artie, Tessa, Marco, Denise, Bram and Kendra', 'cookout_invite', 6), ev('Light the campfire in the park', 'campfire'), ev('Tell Mom it is time', 'cookout')],
    done: 'A whole week in Duskhollow, and a guitar from Artie to remember it.' },
];
export const BUILDING_MISSIONS = MISSIONS.filter((m) => !m.day).length;
/** Mom's shopping money on day 1. */
export const ERRAND_MONEY = 120;
export const COOKOUT_GUESTS: readonly NpcId[] = ['artie', 'tessa', 'marco', 'denise', 'bram', 'kendra'];
/** Who to look for when a step is not simply "talk to": puts the mission marker over them. */
export const STEP_WHO: Readonly<Record<string, NpcId>> = { errand_cash: 'mom', errand_done: 'mom', crate_fixed: 'marco', belt: 'kendra', cold_taken: 'denise', cold_done: 'mom', cookout: 'mom' };

// ── Conversations ──
export type ActionId =
  | 'close' | 'permit' | 'take_lunch' | 'hand_lunch' | 'shop' | 'gift_lantern' | 'ask_inspection' | 'inspect' | 'invite' | 'party' | 'garage'
  | 'errand_cash' | 'errand_done' | 'fix_crate' | 'belt' | 'take_cold' | 'hand_cold' | 'cookout_invite' | 'cookout';
export interface TalkCtx {
  npc: NpcId;
  mission: string | null;
  permit: boolean;
  /** Who the lunch in hand is for. */
  lunchFor: NpcId | null;
  giftGiven: boolean;
  shellDone: boolean;
  inspected: boolean;
  /** Quill has walked over and is waiting on the lot. */
  inspectorHere: boolean;
  invited: readonly NpcId[];
  partyOn: boolean;
  /** Moss has a car in work. */
  garageBusy?: boolean;
  /** Your car stands in one of the bays. */
  carInBay?: boolean;
  /** Events counted since this mission began, for the steps of the Duskhollow week. */
  did?: Readonly<Record<string, number>>;
  /** What is in your bag. */
  bag?: Readonly<Record<string, number>>;
}
export interface Choice { label: string; action: ActionId }
export interface Beat {
  id: string; npc: NpcId | 'anyone';
  /** When this is said, in words (printed in the playwright). */
  when: string;
  test: (c: TalkCtx) => boolean;
  line: string;
  choices: readonly Choice[];
}
const bye: Choice = { label: 'See you around', action: 'close' };
const shop: Choice = { label: 'Show me the shop', action: 'shop' };
const invite: Choice = { label: 'Come to my housewarming!', action: 'invite' };
const inviting = (c: TalkCtx) => c.mission === 'housewarming' && !c.invited.includes(c.npc) && c.npc !== 'rosa';

const got = (c: TalkCtx, event: string, n = 1) => (c.did?.[event] ?? 0) >= n;

/** Checked top to bottom: the first beat that fits is what they say. */
export const BEATS: readonly Beat[] = [
  { id: 'lunch_handover', npc: 'anyone', when: 'You are carrying this person\'s lunch', test: (c) => c.lunchFor === c.npc, line: 'Is that my lunch? You are a star. Here is something for your trouble.', choices: [{ label: `Hand it over (+${DELIVERY_PAY} coins)`, action: 'hand_lunch' }] },
  { id: 'invite', npc: 'anyone', when: 'Housewarming mission, not invited yet (not Rosa)', test: inviting, line: 'I saw your roof go up from down the street. It looks great!', choices: [invite, bye] },

  { id: 'rosa_first', npc: 'rosa', when: 'First mission', test: (c) => c.mission === 'welcome', line: 'Hi! I am Rosa. This empty lot is yours, and by the end of the day it can have a house on it. Shake your legs out first: run, jump, crouch, and press V to look through your own eyes.', choices: [{ label: 'Let us do it', action: 'close' }] },
  { id: 'rosa_permit', npc: 'rosa', when: 'No permit yet', test: (c) => !c.permit, line: 'We need a permit. Wren is in Town Hall, straight over the crosswalk. Wait for the walk signal: the cars stop for you.', choices: [{ label: 'On my way', action: 'close' }] },
  { id: 'rosa_lunch', npc: 'rosa', when: 'Lunch run mission', test: (c) => c.mission === 'lunch_run', line: 'Basil at the café pays for lunch deliveries. A few coins in your pocket never hurt a builder.', choices: [bye] },
  { id: 'rosa_shop', npc: 'rosa', when: 'Shop smart mission', test: (c) => c.mission === 'shop_smart', line: 'Buy from Sol at the hardware shop. It is cheaper than having the build menu deliver.', choices: [bye] },
  { id: 'rosa_floor', npc: 'rosa', when: 'Floor mission', test: (c) => c.mission === 'floor', line: 'See the blue outlines? Hold a floor square, aim at one and click. When you have the feel of it, press F and my crew will finish the row for you. You pay for the pieces, we do the lifting.', choices: [{ label: 'Got it', action: 'close' }] },
  { id: 'rosa_walls', npc: 'rosa', when: 'Walls mission', test: (c) => c.mission === 'walls', line: 'Walls, windows, doors. The outline tells you which goes where. Any plain wall fits a wall outline, so pick a look you love.', choices: [{ label: 'Got it', action: 'close' }] },
  { id: 'rosa_roof', npc: 'rosa', when: 'Roof mission', test: (c) => c.mission === 'roof', line: 'Roof sections only sit on walls. Four rows of four, then the porch out front.', choices: [{ label: 'Got it', action: 'close' }] },
  { id: 'rosa_party', npc: 'rosa', when: 'Housewarming, 3 people invited', test: (c) => c.mission === 'housewarming' && c.invited.length >= 3, line: 'Three guests and a finished house. Shall I call everyone over?', choices: [{ label: 'The party is on!', action: 'party' }, { label: 'Not yet', action: 'close' }] },
  { id: 'rosa_invites', npc: 'rosa', when: 'Housewarming, fewer than 3 invited', test: (c) => c.mission === 'housewarming', line: 'Go and invite three people. The shopkeepers would love to see what you did with their things.', choices: [bye] },
  { id: 'rosa_idle', npc: 'rosa', when: 'Any other time', test: () => true, line: 'Looking good out here. J opens your journal if you lose track.', choices: [bye] },

  { id: 'wren_permit', npc: 'wren', when: 'No permit yet', test: (c) => !c.permit && c.mission !== 'welcome', line: 'Welcome to Town Hall. One starter house, 24 by 32 feet: two rooms, a bathroom, one front door. The plan checks out. Here is your permit and the town\'s starter grant.', choices: [{ label: `Accept the permit (+${PERMIT_GRANT} coins)`, action: 'permit' }] },
  { id: 'wren_early', npc: 'wren', when: 'Before Rosa\'s tour', test: (c) => !c.permit, line: 'Hello! Talk to Rosa by your lot first, then come back for a permit.', choices: [bye] },
  { id: 'wren_idle', npc: 'wren', when: 'Any other time', test: () => true, line: 'Your permit is on file. Quill does inspections: they are usually right here in the hall.', choices: [bye] },

  { id: 'basil_busy', npc: 'basil', when: 'You are carrying a lunch', test: (c) => !!c.lunchFor, line: 'That lunch is getting cold! The marker over their head shows who it is for.', choices: [bye] },
  { id: 'basil_job', npc: 'basil', when: 'Lunch run mission or later', test: (c) => c.permit, line: 'Morning! I have a lunch order and no spare hands. Want to run it over?', choices: [{ label: `Take a lunch (pays ${DELIVERY_PAY})`, action: 'take_lunch' }, shop, bye] },
  { id: 'basil_idle', npc: 'basil', when: 'Any other time', test: () => true, line: 'Welcome to the Copper Kettle. Come back when you have your permit and I will have work for you.', choices: [shop, bye] },

  { id: 'sol_gift', npc: 'sol', when: 'Shop smart mission, first chat', test: (c) => c.mission === 'shop_smart' && !c.giftGiven, line: 'New builder! Take this old lantern. Keep it, or sell it right back to me: the Sell tab pays half price for anything in your bag.', choices: [{ label: 'Thanks! Show me the shop', action: 'gift_lantern' }] },
  { id: 'sol_idle', npc: 'sol', when: 'Any other time', test: () => true, line: 'Walls, floors, roofs, fences. If it holds a house up, it is on my shelf.', choices: [shop, bye] },

  { id: 'juniper_idle', npc: 'juniper', when: 'Any time', test: () => true, line: 'Sofas, beds, baths and the kitchen sink. Sit down and try them: press E beside a chair.', choices: [shop, bye] },

  { id: 'quill_result', npc: 'quill', when: 'Quill is waiting on your lot', test: (c) => c.inspectorHere && !c.inspected, line: 'Right on time. Let me check it against the plan.', choices: [{ label: 'Go ahead', action: 'inspect' }] },
  { id: 'quill_ready', npc: 'quill', when: 'Shell finished, not inspected', test: (c) => c.shellDone && !c.inspected, line: 'Floor, walls, rooms, roof and porch all done? Then I will walk over and see for myself. Meet me at your lot.', choices: [{ label: 'See you there', action: 'ask_inspection' }] },
  { id: 'quill_early', npc: 'quill', when: 'Shell not finished', test: (c) => !c.inspected, line: 'I sign off finished houses: floor, walls, rooms, roof and porch. Find me when every outline is filled.', choices: [bye] },
  { id: 'quill_idle', npc: 'quill', when: 'After inspection', test: () => true, line: 'Best house I have signed this week.', choices: [bye] },

  { id: 'moss_busy', npc: 'moss', when: 'Your car is being worked on', test: (c) => !!c.garageBusy, line: 'Nearly there. Stand back from the lift and watch if you like.', choices: [{ label: 'How far along is it?', action: 'garage' }, bye] },
  { id: 'moss_ready', npc: 'moss', when: 'Your car is in a bay', test: (c) => !!c.carInBay, line: 'Good parking. Let us see what this car needs.', choices: [{ label: 'Check my car', action: 'garage' }, bye] },
  { id: 'moss_idle', npc: 'moss', when: 'No car in a bay', test: () => true, line: 'Tyres and dents go on the lift, left-hand bay. Oil, fluids and wipers in the quick lane, right-hand bay. Pull in straight, hop out, and I will take it from there.', choices: [{ label: 'What does my car need?', action: 'garage' }, bye] },

  // ── The Duskhollow week ──
  { id: 'cookout_ask', npc: 'anyone', when: 'Day 7, a shop friend not invited yet', test: (c) => c.mission === 'day7' && COOKOUT_GUESTS.includes(c.npc) && !got(c, `cookout:${c.npc}`), line: 'A cookout at your place? What a way to end the week.', choices: [{ label: 'Come along!', action: 'cookout_invite' }, bye] },
  { id: 'artie_shift', npc: 'artie', when: 'Day 1', test: (c) => c.mission === 'day1', line: 'So you are the new hands! Welcome to the Hollow Note. Strings on the left, keys on the right, and every instrument gets played before it is sold. Tessa will show you the shelves.', choices: [{ label: 'Happy to be here', action: 'close' }] },
  { id: 'artie_idle', npc: 'artie', when: 'Any other time', test: () => true, line: 'A shop full of instruments is never quiet. That is the point of it.', choices: [bye] },
  { id: 'tessa_shift', npc: 'tessa', when: 'Day 1', test: (c) => c.mission === 'day1', line: 'Records in sleeves, picks in the tin, and never lean a guitar against a radiator. That is the whole job.', choices: [{ label: 'Got it', action: 'close' }] },
  { id: 'tessa_idle', npc: 'tessa', when: 'Any other time', test: () => true, line: 'Artie hums while restocking. You get used to it.', choices: [bye] },
  { id: 'mom_list', npc: 'mom', when: 'Day 1, no shopping money yet', test: (c) => c.mission === 'day1' && !got(c, 'errand_cash'), line: 'There you are! Two things from the café market and two from Sunny Hammer, please. Here is the envelope.', choices: [{ label: `Take the envelope (+${ERRAND_MONEY} coins)`, action: 'errand_cash' }] },
  { id: 'mom_back', npc: 'mom', when: 'Day 1, shopping done', test: (c) => c.mission === 'day1' && got(c, 'buy_at:cafe', 2) && got(c, 'buy_at:hardware', 2) && !got(c, 'errand_done'), line: 'Everything on the list, and nothing squashed. Keep it at your place, you will need it more than I do.', choices: [{ label: 'You are welcome', action: 'errand_done' }] },
  { id: 'mom_wait', npc: 'mom', when: 'Day 1, still shopping', test: (c) => c.mission === 'day1' && !got(c, 'errand_done'), line: 'Two from the market, two from the hardware shop. No rush, but the shops are right there.', choices: [bye] },
  { id: 'mom_cold', npc: 'mom', when: 'Day 5, the cooler had a smooth ride', test: (c) => c.mission === 'day5' && got(c, 'cold_taken') && got(c, 'skill:smooth'), line: 'Is that Denise\'s cooler? Let me see. Not one crack!', choices: [{ label: 'Hand over the cooler', action: 'hand_cold' }] },
  { id: 'mom_party', npc: 'mom', when: 'Day 7, everyone invited and the fire lit', test: (c) => c.mission === 'day7' && got(c, 'cookout_invite', 6) && got(c, 'campfire'), line: 'The fire is going and everyone said yes. Shall I call them over?', choices: [{ label: 'It is time!', action: 'cookout' }, { label: 'Not yet', action: 'close' }] },
  { id: 'mom_party_wait', npc: 'mom', when: 'Day 7, not ready', test: (c) => c.mission === 'day7', line: 'Invite all six of your shop friends and light the campfire in the park. Then come and tell me.', choices: [bye] },
  { id: 'mom_idle', npc: 'mom', when: 'Any other time', test: () => true, line: 'I was only passing. The house looks lovely.', choices: [bye] },
  { id: 'omar_coupon', npc: 'omar', when: 'Day 2', test: (c) => c.mission === 'day2', line: 'One yard pass coupon. Two tests: weave through like there are cones, then back up in a straight line. Slow is smooth.', choices: [{ label: 'Thanks, Omar', action: 'close' }] },
  { id: 'omar_idle', npc: 'omar', when: 'Any other time', test: () => true, line: 'Receipts in the drawer, coupons in the jar.', choices: [bye] },
  { id: 'marco_fix', npc: 'marco', when: 'Day 3, with duct tape', test: (c) => c.mission === 'day3' && !got(c, 'crate_fixed') && (c.bag?.ret_hw_roll_duct_tape ?? 0) > 0, line: 'Tape! Hold that corner and I will press the latch flat.', choices: [{ label: 'Tape the latch', action: 'fix_crate' }] },
  { id: 'marco_crate', npc: 'marco', when: 'Day 3, no tape yet', test: (c) => c.mission === 'day3' && !got(c, 'crate_fixed'), line: 'The latch on my tomato crate has snapped. A roll of duct tape from Sunny Hammer would hold it.', choices: [{ label: 'I will fetch some', action: 'close' }] },
  { id: 'marco_idle', npc: 'marco', when: 'Any other time', test: () => true, line: 'Good tomatoes are heavy for their size. Now you know.', choices: [shop, bye] },
  { id: 'kendra_belt', npc: 'kendra', when: 'Day 3', test: (c) => c.mission === 'day3' && !got(c, 'belt'), line: 'Tools rolling round your trunk? Not any more. This belt has a loop for everything.', choices: [{ label: 'Take the tool belt', action: 'belt' }] },
  { id: 'kendra_idle', npc: 'kendra', when: 'Any other time', test: () => true, line: 'The right screwdriver is the one that fits. Try it before you turn it.', choices: [shop, bye] },
  { id: 'bram_tip', npc: 'bram', when: 'Day 4', test: (c) => c.mission === 'day4', line: 'If a bolt will not budge, do not force it: oil, wait, then turn. Same with the car. Let Moss look at it after your tests.', choices: [{ label: 'Good tip', action: 'close' }] },
  { id: 'bram_idle', npc: 'bram', when: 'Any other time', test: () => true, line: 'Every bolt has a twin somewhere on this wall.', choices: [shop, bye] },
  { id: 'denise_cold', npc: 'denise', when: 'Day 5', test: (c) => c.mission === 'day5' && !got(c, 'cold_taken'), line: 'Eggs, milk and butter for your mom, packed in ice. Drive like there is a cake on the roof.', choices: [{ label: 'Take the cooler', action: 'take_cold' }] },
  { id: 'denise_idle', npc: 'denise', when: 'Any other time', test: () => true, line: 'Cold things go home first. That is my one rule.', choices: [shop, bye] },

  { id: 'marlo', npc: 'marlo', when: 'Out of the car', test: () => true, line: 'I back into every space. Pull up beside the car in front, then reverse in. Works every time.', choices: [bye] },
  { id: 'ash', npc: 'ash', when: 'Out of the car', test: () => true, line: 'Parcel in one hand, keys in the other. Stopping on the crosswalk is the one thing you never do.', choices: [bye] },
  { id: 'teddy', npc: 'teddy', when: 'Out of the car', test: () => true, line: 'A good car is a good friend. Yours is parked right by your lot, you know.', choices: [bye] },
  { id: 'noor', npc: 'noor', when: 'Out of the car', test: () => true, line: 'I park by the trees and take the long way round. Best part of the day.', choices: [bye] },
  { id: 'pip', npc: 'pip', when: 'Out of the car', test: () => true, line: 'Two laps, then the park. That is my whole plan.', choices: [bye] },
  { id: 'olive', npc: 'olive', when: 'Any time', test: () => true, line: 'We live just behind you! Your house will look like ours, only newer.', choices: [bye] },
  { id: 'finn', npc: 'finn', when: 'Any time', test: () => true, line: 'I came for one lamp. I have been in four shops.', choices: [bye] },
  { id: 'sunny', npc: 'sunny', when: 'Any time', test: () => true, line: 'The bench on the left gets the best sun.', choices: [bye] },
];
export const beatFor = (c: TalkCtx): Beat => BEATS.find((b) => (b.npc === c.npc || b.npc === 'anyone') && b.test(c))!;

/** People who order lunch (always reachable on foot, never in a moving car). */
export const LUNCH_ORDERS: readonly NpcId[] = ['rosa', 'wren', 'juniper', 'sol'];
