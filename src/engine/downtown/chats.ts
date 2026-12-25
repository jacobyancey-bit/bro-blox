/** Small talk: what you can ask each person, what they say back, and the face they say it with. */
import type { Feeling } from '../faceRig';
import { CAST, castById, type NpcId } from './cast';
import { INSPECTION_BONUS } from './economy';
import { BEATS, COOKOUT_GUESTS, LUNCH_ORDERS } from './missions';
import { STAGES } from './housePlan';

export interface Chat { ask: string; say: string; feeling: Feeling }
const c = (ask: string, say: string, feeling: Feeling): Chat => ({ ask, say, feeling });
export const CHATS: Record<NpcId, readonly Chat[]> = {
  rosa: [
    c('How did you start building?', 'With a doghouse! The dog never moved in. He liked the box it came in better.', 'laughing'),
    c('Any advice for me?', 'Measure twice, place once. And if it looks wrong, take it down. Nobody minds.', 'proud'),
    c('How is your day?', 'Busy, and I would not have it any other way. Watching a new house go up never gets old.', 'happy')],
  sol: [
    c('What sells best?', 'Doors! Everybody forgets they need a door until it rains.', 'laughing'),
    c('Is the hammer on the sign real?', 'It was. Then a seagull took a liking to it. This one is bolted down.', 'surprised'),
    c('How is business?', 'Steady as a good foundation. Thank you for asking.', 'proud')],
  basil: [
    c('What smells so good?', 'Cinnamon rolls. I would offer you one, but I may have eaten the last three.', 'laughing'),
    c('What is your favourite order?', 'Tomato soup and a cheese toastie. It fixes most days.', 'love'),
    c('Are you always this busy?', 'Only between breakfast and dinner. So yes, always.', 'sleepy')],
  wren: [
    c('What do you do here all day?', 'Stamps, mostly. I have a stamp for approving stamps.', 'laughing'),
    c('What was here before the town?', 'One road, one tree and a very stubborn goat. The goat is on the town seal.', 'proud'),
    c('Any news?', 'The crosswalk light was fixed. That counts as big news in this office.', 'excited')],
  juniper: [
    c('Which sofa is the comfiest?', 'The one you fall asleep on. I tested them all. It took a week.', 'sleepy'),
    c('How should I set out a room?', 'Put the seat where the light is, then everything else falls into place.', 'thinking'),
    c('Do you like it here?', 'I love it. People walk in tired and walk out smiling.', 'love')],
  quill: [
    c('What do you look for?', 'Straight walls, doors that open, and no gaps in the roof. Rain finds every gap.', 'focused'),
    c('Has a house ever failed?', 'Once. The front door was on the roof. It was a very good door, though.', 'laughing'),
    c('Do you enjoy the job?', 'I get to say yes to people\'s homes. What is not to enjoy?', 'happy')],
  marlo: [
    c('How fast does it go?', 'Faster than the sign says I may. So I will never find out in town.', 'wink'),
    c('Where are you off to?', 'One coffee, one errand, then another lap just for the view.', 'happy'),
    c('Any parking tips?', 'Go slowly and look twice. A scratch lasts longer than a minute saved.', 'proud')],
  ash: [
    c('What is in the parcel?', 'No idea, and I never peek. It did quack once.', 'surprised'),
    c('Is it hard work?', 'My feet say yes. But everyone is happy to see me, so I keep going.', 'happy'),
    c('Ever lost one?', 'One. It was my own lunch. I still think about that sandwich.', 'sad')],
  teddy: [
    c('What are you growing?', 'Sunflowers. They are taller than me now, and they know it.', 'proud'),
    c('Any garden tips?', 'Water in the morning, and talk to them. It helps one of you, at least.', 'laughing'),
    c('Nice car!', 'Thank you! It has carried more compost than people.', 'happy')],
  noor: [
    c('Where do you walk?', 'Round the trees, past the fire ring, and home when the lamps come on.', 'calm'),
    c('Do you like the night here?', 'It is my favourite. You can hear the leaves. Bring a flashlight.', 'love'),
    c('Is something wrong?', 'I thought I heard a voice up on the hill. It was only the wind. I think.', 'scared')],
  pip: [
    c('Why two laps?', 'One to warm the car up, one to say hello to everybody.', 'happy'),
    c('Want to race?', 'On these roads? Never! But I would beat you to the swings.', 'excited'),
    c('What is best about the park?', 'The swings. Do not tell anyone I am too tall for them.', 'wink')],
  olive: [
    c('What is it like living here?', 'Quiet in the mornings, friendly in the evenings. You picked well.', 'love'),
    c('Who built your house?', 'Rosa did, years ago. Not one squeaky floorboard. Well, one.', 'proud'),
    c('Need any help?', 'How kind! Just wave when you see me. That is plenty.', 'happy')],
  finn: [
    c('Did you find your lamp?', 'I found a rug, a kettle and a plant. No lamp.', 'sad'),
    c('Where will you look next?', 'Hmm. Cozy Nook has lights at the back. I should have started there.', 'thinking'),
    c('Are you having fun?', 'Honestly? The best day in ages. Shopping is mostly saying hello.', 'excited')],
  sunny: [
    c('Do you come here a lot?', 'Every day it is dry, and some days when it is not.', 'happy'),
    c('Seen anything good?', 'A squirrel stole a whole muffin. I cheered for it.', 'laughing'),
    c('May I sit here too?', 'Please do! Benches are better with two.', 'love')],
  moss: [
    c('What is that noise my car makes?', 'Is it a squeak, a clunk or a rattle? Squeaks are cheap. Clunks are not.', 'thinking'),
    c('How do I look after my car?', 'Check the oil, check the tyres, and be kind to the brakes.', 'proud'),
    c('Do you ever get tired of cars?', 'Never. They tell you what is wrong if you listen.', 'love')],
  artie: [
    c('Can you play all of these?', 'All but the harp. The harp and I are not speaking.', 'laughing'),
    c('What should I learn first?', 'Whatever you cannot stop touching. The rest is practice.', 'thinking'),
    c('Why the Hollow Note?', 'A guitar is hollow, and that is where the sound lives. Nice thought, is it not?', 'proud')],
  tessa: [
    c('What are you listening to?', 'Something with too many drums. Artie says it is noise. He taps his foot anyway.', 'wink'),
    c('Is Artie a good boss?', 'The best. He once closed early because it was too sunny to work.', 'happy'),
    c('Do you play?', 'Bass. Nobody notices it until it stops. I quite like that.', 'proud')],
  mom: [
    c('How are you, Mom?', 'Better for seeing you. Are you eating properly?', 'love'),
    c('Are you proud of me?', 'Always. Even before you had a roof.', 'love'),
    c('I scratched the car.', 'Oh dear. Well, cars mend. As long as you are in one piece.', 'surprised')],
  marco: [
    c('What is good today?', 'The peaches. Smell that! No, closer. There you go.', 'excited'),
    c('How do I pick a melon?', 'Knock on it. If it sounds hollow, it is ready. If it answers, run.', 'laughing'),
    c('Is it early mornings?', 'I was up before the birds. They complained.', 'sleepy')],
  denise: [
    c('What is your best sandwich?', 'Turkey, sharp cheese and a pickle on the side. The pickle is not optional.', 'proud'),
    c('Is it cold back there?', 'Freezing! I wear two pairs of socks in July.', 'surprised'),
    c('How do you pack so neatly?', 'Heavy at the bottom, eggs at the top, and nobody runs.', 'focused')],
  bram: [
    c('How many bolts are there?', 'Four thousand and twelve. Thirteen, if somebody finds the one I dropped.', 'thinking'),
    c('What was your hardest repair?', 'A music box. Tiny screws, big hands. It plays now, though.', 'proud'),
    c('Which screw do I need?', 'Bring me the hole and I will bring you the screw.', 'wink')],
  kendra: [
    c('What is your favourite tool?', 'The tape measure. It never argues and it is always right.', 'love'),
    c('What should I buy first?', 'A good hammer, a level and a snack. In that order.', 'laughing'),
    c('Did you build something lately?', 'A birdhouse with a balcony. The birds are very pleased with themselves.', 'proud')],
  omar: [
    c('Do people use the coupons?', 'They keep them in a drawer for years. Then they ask if it still counts. It does.', 'laughing'),
    c('How do I drive better?', 'Look where you want to go, not at the thing you are scared of.', 'focused'),
    c('Long day?', 'Good day. I have said hello forty times and meant every one.', 'happy')],
};
/** What people answer when you do something for them. One place, so the words, the recording and the face agree. */
export const REPLIES = {
  permit: 'Good luck with the house. The blue outlines on your lot are the approved plan.',
  hand_lunch: 'Smells wonderful. Thank you!',
  invite: 'I would not miss it. Tell Rosa when it starts!',
  errand_cash: 'The market is in the Copper Kettle: ask Marco or Denise. Sunny Hammer is two doors along.',
  fix_crate: 'Solid as new. The tomatoes thank you.',
  belt: 'It is in your bag. Heavy tools go at the back.',
  take_cold: 'Your car is the way to go. No curbs!',
  hand_cold: 'Pancakes tomorrow, then.',
  cookout_invite: 'I will bring something. See you there!',
  cookout: 'Everyone! Food is ready!',
  party: 'Everyone, over here! There is a new house on Main Street!',
  approved: `Every wall where it should be, and doors that open. Approved! The town adds ${INSPECTION_BONUS} coins for furniture.`,
} as const;
export const lunchReply = (to: NpcId): string => `This one is for ${castById(to).name}. Look for the lunch marker.`;
export const notYetReply = (title: string): string => `Not yet. ${title}: some outlines are still empty. I will wait here.`;
/** The questions still on offer: two at a time, so the list stays short. */
export const chatsLeft = (npc: NpcId, asked: readonly number[]): { i: number; chat: Chat }[] => CHATS[npc].map((chat, i) => ({ i, chat })).filter((q) => !asked.includes(q.i)).slice(0, 2);

/** Every line anyone can say out loud, with who says it. The recordings are made from this list (scripts/record_voices.py). */
export function allSpoken(): { npc: NpcId; text: string; feeling?: Feeling }[] {
  const out: { npc: NpcId; text: string; feeling?: Feeling }[] = [], everyone = CAST.map((q) => q.id);
  const who: Record<string, readonly NpcId[]> = { lunch_handover: LUNCH_ORDERS, invite: everyone.filter((i) => i !== 'rosa'), cookout_ask: COOKOUT_GUESTS };
  for (const b of BEATS) for (const npc of b.npc === 'anyone' ? who[b.id] ?? everyone : [b.npc]) out.push({ npc, text: b.line });
  for (const npc of everyone) for (const q of CHATS[npc]) out.push({ npc, text: q.say, feeling: q.feeling });
  const R = REPLIES, one: [NpcId, string][] = [['wren', R.permit], ['mom', R.errand_cash], ['marco', R.fix_crate], ['kendra', R.belt], ['denise', R.take_cold], ['mom', R.hand_cold], ['mom', R.cookout], ['rosa', R.party], ['quill', R.approved]];
  for (const [npc, text] of one) out.push({ npc, text });
  for (const npc of new Set(LUNCH_ORDERS)) { out.push({ npc, text: R.hand_lunch }); out.push({ npc: 'basil', text: lunchReply(npc) }); }
  for (const npc of everyone) if (npc !== 'rosa') out.push({ npc, text: R.invite });
  for (const npc of COOKOUT_GUESTS) out.push({ npc, text: R.cookout_invite });
  for (const s of STAGES) out.push({ npc: 'quill', text: notYetReply(s.title) });
  const seen = new Set<string>();
  return out.filter((q) => { const k = `${q.npc}|${q.text}`; return seen.has(k) ? false : (seen.add(k), true); });
}
