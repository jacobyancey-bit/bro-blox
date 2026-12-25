import { useWarmup } from '../canvas/ShaderWarmup';
import { CHATS, chatsLeft } from '../../engine/downtown/chats';
import { figuresFor, ratingsFor, vehicleSpec } from '../../engine/vehicleRatings';
import { APPROVED_VEHICLES, VEHICLE_GOLDEN_RULES } from '../../engine/vehicleRules';
/** On-screen panels for the downtown demo: mission card, conversations, shops, bag, journal and town map. */
import { ROOF_RULES, ROOF_STYLES } from '../../engine/downtown/roofs';
import { lookFor } from '../../engine/avatarRules';
import { hush, readyLines, speak } from '../../engine/avatarVoice';
import { feel, feelingFor } from '../../engine/faceRig';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getInteractiveAssetSpec } from '../../data/assets';
import { shortLabelForAsset } from '../../data/assets/buildCatalogMenu';
import { castById, castLook, CAST } from '../../engine/downtown/cast';
import { deliveredPrice, listPrice, sellPrice, shopStock } from '../../engine/downtown/economy';
import { STAGES, currentStage } from '../../engine/downtown/housePlan';
import { CROSSWALK, LOT, PARK, ROADS, SHOPS, SHOP_DEPTH_FT, SHOP_FRONT_Z, STALLS, shopById } from '../../engine/downtown/layout';
import { BUILDING_MISSIONS, MECHANICS, MISSIONS } from '../../engine/downtown/missions';
import { cameraHandoff } from '../../engine/cameraHandoff';
import { mechanicsDone, missionNow, stepState, useDowntownStore } from '../../store/useDowntownStore';
import { useInteractiveAssetsStore } from '../../store/useInteractiveAssetsStore';
import { downtownRuntime } from '../canvas/DowntownWorld';
import { SkyPanel } from './SkyPanel';
import { GaragePanel } from './GaragePanel';
import { GARAGE } from '../../engine/downtown/garage';
import { MusicPanel, NowPlaying } from './MusicPanel';
import { AssetThumbnail } from './AssetThumbnail';

export const card = 'pointer-events-auto rounded-2xl border border-[#d8ccb6] bg-[#fbf5e9]/97 text-[#4a3b2c] shadow-[0_12px_34px_rgba(74,59,44,0.24)]';
export const btn = 'rounded-xl bg-[#5f8264] px-3 py-2 text-[13px] font-bold text-white hover:bg-[#4e6f53] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#35503a] disabled:cursor-not-allowed disabled:bg-[#c9c0ae] disabled:text-[#6e6353]';
export const quiet = 'rounded-xl bg-[#ebe1ce] px-3 py-2 text-[13px] font-bold text-[#4a3b2c] hover:bg-[#dfd2ba] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#35503a]';
/** Clicks on a panel never reach the world behind it, and never leave a button focused (Space would press it again). */
export const hud = {
  'data-hud': 'true',
  onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
  onMouseDown: (e: React.MouseEvent) => e.stopPropagation(),
  onClick: (e: React.MouseEvent) => { e.stopPropagation(); if (!((e.target as HTMLElement).closest('input'))) (document.activeElement as HTMLElement | null)?.blur?.(); },
  onWheel: (e: React.WheelEvent) => e.stopPropagation(),
};
const Coins: React.FC<{ n: number }> = ({ n }) => <span className="whitespace-nowrap font-extrabold tabular-nums">{n.toLocaleString()} coins</span>;
export const Head: React.FC<{ title: string; sub?: React.ReactNode; onClose: () => void }> = ({ title, sub, onClose }) => (
  <div className="flex items-start justify-between gap-4 border-b border-[#e5dac6] px-5 py-3">
    <div><h2 className="text-[18px] font-extrabold leading-tight">{title}</h2>{sub && <div className="text-[13px] font-semibold text-[#6d5b47]">{sub}</div>}</div>
    <button type="button" className={quiet} onClick={onClose}>Close (Esc)</button>
  </div>
);

const MissionCard: React.FC = () => {
  const s = useDowntownStore();
  const m = missionNow(s), stage = currentStage(s.progress);
  return (
    <div {...hud} data-testid="mission-card" className={`${card} fixed left-3 top-[76px] z-40 w-[300px] px-4 py-3 font-sans`}>
      {m ? (
        <>
          <div className="text-[12px] font-bold text-[#6d5b47]">{m.day ? `Duskhollow week, day ${m.day} of 7` : `Mission ${s.mission + 1} of ${BUILDING_MISSIONS}`}</div>
          <div className="text-[16px] font-extrabold leading-tight">{m.title}</div>
          <p className="mt-1 text-[13px] leading-snug text-[#5b4a39]">{m.why}</p>
          <ul className="mt-2 space-y-1.5">
            {m.steps.map((st, i) => {
              const { have, need } = stepState(st, s), done = have >= need;
              return (
                <li key={i} className={`flex items-start gap-2 text-[13px] leading-snug ${done ? 'text-[#4f7254]' : 'font-semibold'}`}>
                  <span aria-hidden="true" className={`mt-[2px] flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[11px] font-black ${done ? 'border-[#5f8264] bg-[#5f8264] text-white' : 'border-[#b8a98f] bg-white'}`}>{done ? '✓' : ''}</span>
                  <span className="flex-1">{st.text}{done ? <span className="sr-only"> (done)</span> : null}</span>
                  {need > 1 && <span className="tabular-nums text-[#6d5b47]">{have}/{need}</span>}
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <><div className="text-[16px] font-extrabold">Every mission is done</div><p className="mt-1 text-[13px]">The town stays open. Build, drive and trade as you like.</p></>
      )}
      {(s.events.permit ?? 0) > 0 && stage && (
        <div className="mt-3 border-t border-[#e5dac6] pt-2 text-[12px] font-semibold text-[#5b4a39]">
          Blueprint: {STAGES.find((x) => x.id === stage)!.title} {s.progress[stage].done}/{s.progress[stage].total}
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-[#e6dbc6]"><div className="h-full bg-[#4d86c4]" style={{ width: `${(100 * s.progress[stage].done) / s.progress[stage].total}%` }} /></div>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={quiet} onClick={() => s.setPanel('journal')}>Journal J</button>
        <button type="button" className={quiet} onClick={() => s.setPanel('bag')}>Bag O</button>
        <button type="button" className={quiet} onClick={() => s.setPanel('map')}>Map N</button>
        <button type="button" className={quiet} onClick={() => s.setPanel('car')}>Car U</button>
        <button type="button" className={quiet} onClick={() => s.setPanel('music')}>Music</button>
        <button type="button" className={quiet} onClick={() => s.setPanel('sky')}>Sky</button>
      </div>
    </div>
  );
};

const Talk: React.FC = () => {
  const s = useDowntownStore();
  const cast = s.talk ? castById(s.talk.npc) : null, who = cast?.name ?? null, words = s.talk ? s.talk.reply ?? s.talk.beat.line : null;
  // Whoever is talking says the line out loud, with a face to match.
  useEffect(() => {
    if (!who || !words) return;
    feel(who, useDowntownStore.getState().talk?.feeling ?? feelingFor(words), 5 + words.length * 0.075);
    feel('player', 'happy', 6);
    speak(who, words, (cast!.id === 'moss' ? lookFor(who) : castLook(cast!)).head === 'girl');
    return () => hush(who);
  }, [who, words]);
  // The answers they may give next are fetched while they speak, so nobody waits for a reply.
  const npc = s.talk?.npc;
  useEffect(() => { if (who && npc) readyLines(who, CHATS[npc].map((q) => q.say)); }, [who, npc]);
  if (!s.talk) return null;
  const c = castById(s.talk.npc);
  return (
    <div {...hud} role="dialog" aria-label={`Talking to ${c.name}`} data-testid="talk" className={`${card} fixed bottom-8 left-1/2 z-[60] w-[min(92vw,640px)] -translate-x-1/2 px-6 py-5 font-sans`}>
      <div className="flex flex-wrap items-baseline gap-x-2"><span className="text-[18px] font-extrabold">{c.name}</span><span className="text-[13px] font-semibold text-[#6d5b47]">{c.job}</span></div>
      <p className="mt-2 text-[16px] leading-relaxed" aria-live="polite">{s.talk.reply ?? s.talk.beat.line}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {s.talk.reply !== null ? <button type="button" className={btn} onClick={s.closeTalk}>1. {s.talk.asked.length ? 'Nice talking to you' : 'Okay'}</button>
          : s.talk.beat.choices.map((ch, i) => <button key={ch.label} type="button" data-action={ch.action} className={i ? quiet : btn} onClick={() => s.choose(ch.action)}>{i + 1}. {ch.label}</button>)}
        {chatsLeft(s.talk.npc, s.talk.asked).map(({ i, chat }, k) => <button key={chat.ask} type="button" data-ask={i} className={quiet} onClick={() => s.ask(i)}>{(s.talk!.reply !== null ? 1 : s.talk!.beat.choices.length) + k + 1}. {chat.ask}</button>)}
      </div>
    </div>
  );
};

const ItemCard: React.FC<{ id: string; note: string; children: React.ReactNode }> = ({ id, note, children }) => {
  const spec = getInteractiveAssetSpec(id);
  const name = spec?.name ?? id;
  return (
    <li className="flex flex-col rounded-xl border border-[#e3d8c3] bg-white p-2">
      <div className="mx-auto w-[84px]"><AssetThumbnail id={id} label={shortLabelForAsset(id, name)} fallbackIcon="📦" /></div>
      <div className="mt-1 line-clamp-2 min-h-[34px] text-[13px] font-bold leading-tight" title={name}>{name}</div>
      <div className="mb-2 text-[12px] font-semibold text-[#6d5b47]">{note}</div>
      <div className="mt-auto flex gap-1.5">{children}</div>
    </li>
  );
};

const Shop: React.FC = () => {
  const s = useDowntownStore();
  const [tab, setTab] = useState<'buy' | 'sell'>('buy'), [q, setQ] = useState(''), [shown, setShown] = useState(120);
  const id = s.shop;
  useEffect(() => { setTab('buy'); setQ(''); setShown(120); }, [id]);
  const stock = useMemo(() => (id ? shopStock(id) : []), [id]);
  if (!id) return null;
  const k = q.trim().toLowerCase(), hit = (i: string) => !k || i.includes(k) || (getInteractiveAssetSpec(i)?.name.toLowerCase().includes(k) ?? false);
  const owned = Object.keys(s.bag).filter((i) => s.bag[i] > 0 && hit(i)), list = stock.filter(hit);
  return (
    <div {...hud} role="dialog" aria-label={shopById(id).name} data-testid="shop" className={`${card} fixed inset-x-0 top-[7vh] z-[60] mx-auto flex max-h-[86vh] w-[min(94vw,900px)] flex-col font-sans`}>
      <Head title={shopById(id).name} sub={<>You have <Coins n={s.coins} /></>} onClose={() => s.openShop(null)} />
      <div className="flex flex-wrap items-center gap-2 px-5 py-3">
        <button type="button" className={tab === 'buy' ? btn : quiet} aria-pressed={tab === 'buy'} onClick={() => setTab('buy')}>Buy</button>
        <button type="button" className={tab === 'sell' ? btn : quiet} aria-pressed={tab === 'sell'} onClick={() => setTab('sell')}>Sell</button>
        <input aria-label="Search the shop" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="ml-auto w-[190px] rounded-xl border border-[#cbbda4] bg-white px-3 py-2 text-[13px] font-semibold" />
      </div>
      <ul className="grid flex-1 grid-cols-2 gap-2 overflow-y-auto px-5 pb-5 sm:grid-cols-3 md:grid-cols-5">
        {tab === 'buy' ? list.slice(0, shown).map((i) => (
          <ItemCard key={i} id={i} note={`${listPrice(i)} coins${s.bag[i] ? `, ${s.bag[i]} in bag` : ''}`}>
            <button type="button" data-buy={i} className={`${btn} flex-1`} disabled={s.coins < listPrice(i)} onClick={() => s.buy(i)}>Buy 1</button>
            <button type="button" data-buy6={i} className={quiet} disabled={s.coins < listPrice(i) * 6} onClick={() => s.buy(i, 6)}>6</button>
          </ItemCard>
        )) : owned.map((i) => (
          <ItemCard key={i} id={i} note={`${s.bag[i]} in bag, ${sellPrice(i)} coins each`}>
            <button type="button" data-sell={i} className={`${btn} flex-1`} onClick={() => s.sell(i)}>Sell 1</button>
          </ItemCard>
        ))}
        {tab === 'buy' && list.length > shown && <li className="col-span-full py-3 text-center"><button type="button" className={quiet} onClick={() => setShown(shown + 120)}>Show more ({list.length - shown} left)</button></li>}
        {tab === 'sell' && !owned.length && <li className="col-span-full py-8 text-center text-[14px] font-semibold text-[#6d5b47]">Your bag is empty. Items you buy or take off your lot can be sold here.</li>}
        {tab === 'buy' && !list.length && <li className="col-span-full py-8 text-center text-[14px] font-semibold text-[#6d5b47]">Nothing here matches that search.</li>}
      </ul>
    </div>
  );
};

const Bag: React.FC = () => {
  const s = useDowntownStore();
  const ids = Object.keys(s.bag).filter((i) => s.bag[i] > 0);
  return (
    <div {...hud} role="dialog" aria-label="Bag" data-testid="bag" className={`${card} fixed right-3 top-[76px] z-50 flex max-h-[74vh] w-[360px] flex-col font-sans`}>
      <Head title="Bag" sub={<Coins n={s.coins} />} onClose={() => s.setPanel(null)} />
      <ul className="grid grid-cols-2 gap-2 overflow-y-auto p-4">
        {ids.map((i) => (
          <ItemCard key={i} id={i} note={`${s.bag[i]} here`}>
            <button type="button" data-use={i} className={`${btn} flex-1`} onClick={() => { useInteractiveAssetsStore.getState().startPlacing(i); s.emit('bag'); s.setPanel(null); }}>Place</button>
          </ItemCard>
        ))}
        {!ids.length && <li className="col-span-full py-6 text-center text-[14px] font-semibold text-[#6d5b47]">Nothing in the bag. Buy from a shop, or right click a placed piece to pick it up.</li>}
      </ul>
    </div>
  );
};

const Journal: React.FC = () => {
  const s = useDowntownStore();
  const [tab, setTab] = useState<'missions' | 'moves' | 'roof'>('missions');
  const groups = [...new Set(MECHANICS.map((m) => m.group))];
  return (
    <div {...hud} role="dialog" aria-label="Journal" data-testid="journal" className={`${card} fixed right-3 top-[76px] z-50 flex max-h-[80vh] w-[420px] max-w-[94vw] flex-col font-sans`}>
      <Head title="Journal" sub={`${mechanicsDone(s.events)} of ${MECHANICS.length} things tried`} onClose={() => s.setPanel(null)} />
      <div className="flex gap-2 px-5 py-3">
        <button type="button" className={tab === 'missions' ? btn : quiet} aria-pressed={tab === 'missions'} onClick={() => setTab('missions')}>Missions</button>
        <button type="button" className={tab === 'moves' ? btn : quiet} aria-pressed={tab === 'moves'} onClick={() => setTab('moves')}>What you can do</button>
        <button type="button" className={tab === 'roof' ? btn : quiet} aria-pressed={tab === 'roof'} onClick={() => setTab('roof')}>Your roof</button>
      </div>
      <div className="overflow-y-auto px-5 pb-5 text-[14px]">
        {tab === 'missions' ? (
          <ol className="space-y-2">{MISSIONS.map((m, i) => (
            <li key={m.id} className={i === s.mission ? 'rounded-xl bg-[#e4efe5] px-3 py-2' : 'px-3 py-1'}>
              <span className="font-bold">{m.day ? `Day ${m.day}` : i + 1}. {m.title}</span> <span className="text-[13px] text-[#6d5b47]">{i < s.mission ? 'done' : i === s.mission ? 'now' : ''}</span>
              {i === s.mission && <div className="text-[13px]">{m.why}</div>}
            </li>
          ))}</ol>
        ) : tab === 'roof' ? (
          <>
            <p className="mb-3">{s.progress.roof.done >= s.progress.roof.total ? 'Your roof is up. Change its shape any time, free.' : `Pick a shape now. It goes on when all ${s.progress.roof.total} roof sections are built (${s.progress.roof.done} so far).`}</p>
            <ul className="space-y-2">{ROOF_STYLES.map((r) => (
              <li key={r.id} className={`flex items-start gap-3 rounded-xl border p-3 ${s.roof === r.id ? 'border-[#5f8264] bg-[#e4efe5]' : 'border-[#e3d8c3] bg-white'}`}>
                <span aria-hidden="true" className="mt-1 h-7 w-7 shrink-0 rounded" style={{ background: r.color }} />
                <span className="flex-1"><b>{r.name}</b><br />{r.note}</span>
                <button type="button" data-roof={r.id} className={s.roof === r.id ? quiet : btn} disabled={s.roof === r.id} onClick={() => s.pickRoof(r.id)}>{s.roof === r.id ? 'Yours' : 'Choose'}</button>
              </li>))}</ul>
            <h3 className="mb-1 mt-4 font-extrabold">Roof and rain rules</h3>
            <ol className="space-y-1 text-[13px]">{ROOF_RULES.map((r) => <li key={r.id}><b>{r.rule}</b> {r.how}</li>)}</ol>
          </>
        ) : groups.map((g) => (
          <section key={g} className="mb-4"><h3 className="mb-1 text-[14px] font-extrabold">{g}</h3>
            <ul className="space-y-1">{MECHANICS.filter((m) => m.group === g).map((m) => {
              const done = (s.events[m.id] ?? 0) > 0;
              return <li key={m.id} className="flex gap-2"><span aria-hidden="true" className={`mt-[3px] flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[11px] font-black ${done ? 'border-[#5f8264] bg-[#5f8264] text-white' : 'border-[#b8a98f] bg-white'}`}>{done ? '✓' : ''}</span><span><b>{m.name}</b>{done ? <span className="sr-only"> (done)</span> : null}: {m.how}</span></li>;
            })}</ul>
          </section>
        ))}
      </div>
    </div>
  );
};

const TownMap: React.FC = () => {
  const close = useDowntownStore((s) => s.setPanel), ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0;
    const X0 = 92, Z0 = -48, k = 2.3;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const c = ref.current, g = c?.getContext('2d');
      if (!c || !g) return;
      const R = (x0: number, z0: number, x1: number, z1: number, col: string) => { g.fillStyle = col; g.fillRect((x0 - X0) * k, (z0 - Z0) * k, (x1 - x0) * k, (z1 - z0) * k); };
      const T = (t: string, x: number, z: number, col = '#33291e') => { g.fillStyle = col; g.font = '700 13px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(t, (x - X0) * k, (z - Z0) * k); };
      g.clearRect(0, 0, c.width, c.height);
      R(92, -48, 348, 176, '#a9c98f');
      ROADS.forEach((r) => R(r.x0, r.z0, r.x1, r.z1, '#6b6f74'));
      R(PARK.x0, PARK.z0, PARK.x1, PARK.z1, '#7fb163'); T('Park', 263, 62);
      R(LOT.x0, LOT.z0, LOT.x1, LOT.z1, '#e8c98a'); T('Your lot', 184, 66);
      for (let z = CROSSWALK.z0 + 1; z < CROSSWALK.z1; z += 4) R(CROSSWALK.x - 5, z, CROSSWALK.x + 5, z + 2, '#fff');
      STALLS.forEach((s) => { g.strokeStyle = s.player ? '#9fd6ff' : '#fff'; g.strokeRect((s.x - 11 - X0) * k, (s.z - 4 - Z0) * k, 22 * k, 8 * k); });
      SHOPS.forEach((s) => { R(s.x0, SHOP_FRONT_Z, s.x0 + s.modules * 4, SHOP_FRONT_Z + SHOP_DEPTH_FT, s.color); T(s.id === 'townhall' ? 'Town Hall' : s.id === 'cafe' ? 'Café' : s.id === 'hardware' ? 'Hardware' : 'Furniture', s.x0 + s.modules * 2, SHOP_FRONT_Z + 12, '#fff'); });
      R(GARAGE.x0, GARAGE.z0, GARAGE.x1, GARAGE.z1, '#2f6f73'); T('Garage', 115.5, 160, '#fff'); T('Fuel', 303, 160);
      const dot = (x: number, z: number, r: number, col: string) => { g.fillStyle = col; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.arc((x - X0) * k, (z - Z0) * k, r, 0, 7); g.fill(); g.stroke(); };
      const sim = downtownRuntime.sim, truck = useInteractiveAssetsStore.getState().items.find((i) => i.uid === 'town-car');
      sim?.cars.forEach((q) => dot(q.x, q.z, 5, '#2f4d7a'));
      if (truck) { dot(truck.position[0], truck.position[2], 6, '#2d6b3d'); T('Car', truck.position[0], truck.position[2] - 5, '#fff'); }
      sim?.npcs.forEach((n) => { if (n.mode !== 'driving') { dot(n.x, n.z, 4, '#a24f7a'); if (n.cast.shop || n.id === 'rosa' || n.id === 'quill') T(n.cast.name, n.x, n.z + 9); } });
      const p = cameraHandoff.playerPos;
      dot(p.x, p.z, 7, '#e0452f'); T('You', p.x, p.z - 5);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div {...hud} role="dialog" aria-label="Town map" data-testid="map" className={`${card} fixed right-3 top-[76px] z-50 w-[min(94vw,620px)] font-sans`}>
      <Head title="Town map" sub="Red is you, green is your car." onClose={() => close(null)} />
      <canvas ref={ref} width={589} height={515} className="block h-auto w-full rounded-b-2xl" />
    </div>
  );
};

const Garage: React.FC = () => {
  const s = useDowntownStore();
  const [tab, setTab] = useState<'cars' | 'rules'>('cars');
  return (
    <div {...hud} role="dialog" aria-label="Your car" data-testid="garage" className={`${card} fixed right-3 top-[76px] z-50 flex max-h-[82vh] w-[430px] max-w-[94vw] flex-col font-sans`}>
      <Head title="Your car" sub="Only approved cars are here. Ratings are out of 10." onClose={() => s.setPanel(null)} />
      <div className="flex gap-2 px-5 py-3">
        <button type="button" className={tab === 'cars' ? btn : quiet} aria-pressed={tab === 'cars'} onClick={() => setTab('cars')}>Cars</button>
        <button type="button" className={tab === 'rules' ? btn : quiet} aria-pressed={tab === 'rules'} onClick={() => setTab('rules')}>Vehicle rules</button>
      </div>
      <div className="overflow-y-auto px-5 pb-5">
        {tab === 'rules' ? <ol className="space-y-2 text-[14px]">{VEHICLE_GOLDEN_RULES.map((r, i) => <li key={r.id}><b>{i + 1}. {r.rule}</b> {r.how}</li>)}</ol>
          : <ul className="space-y-3">{APPROVED_VEHICLES.map((v) => {
            const spec = vehicleSpec(v.id)!, f = figuresFor(v.id)!, r = ratingsFor(v.id)!, mine = s.car === v.id;
            return (
              <li key={v.id} className={`rounded-xl border p-3 ${mine ? 'border-[#5f8264] bg-[#e4efe5]' : 'border-[#e3d8c3] bg-white'}`}>
                <div className="flex items-start justify-between gap-3">
                  <div><div className="text-[15px] font-extrabold">{v.name}</div><div className="text-[13px] text-[#5b4a39]">{spec.engine}, {spec.hp} hp, {spec.drive === 'all' ? 'all' : spec.drive}-wheel drive</div></div>
                  <button type="button" data-car={v.id} className={mine ? quiet : btn} disabled={mine} onClick={() => s.pickCar(v.id)}>{mine ? 'Yours' : 'Choose'}</button>
                </div>
                <dl className="mt-2 grid grid-cols-[92px_1fr_32px] items-center gap-x-2 gap-y-1 text-[13px]">
                  {([['Speed', r.speed], ['Acceleration', r.acceleration], ['Handling', r.handling], ['Grip', r.grip]] as const).map(([k, n]) => (
                    <React.Fragment key={k}><dt>{k}</dt><dd aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-[#e6dbc6]"><div className="h-full bg-[#4d86c4]" style={{ width: `${(n ?? 0) * 10}%` }} /></dd><dd className="text-right font-bold tabular-nums">{(n ?? 0).toFixed(1)}</dd></React.Fragment>
                  ))}
                </dl>
                <div className="mt-1 text-[12px] text-[#5b4a39]">{Math.round(f.topMph)} mph top speed, 0 to 60 in {f.zeroTo60!.toFixed(1)} s</div>
              </li>
            );
          })}</ul>}
      </div>
    </div>
  );
};

const PlacingHelp: React.FC = () => {
  const id = useInteractiveAssetsStore((s) => s.placingSpecId), s = useDowntownStore();
  if (!id) return null;
  const n = s.bag[id] ?? 0;
  return (
    <div {...hud} data-testid="placing-help" className={`${card} fixed right-3 top-[76px] z-40 w-[250px] px-4 py-3 font-sans text-[13px]`}>
      <div className="text-[15px] font-extrabold leading-tight">{getInteractiveAssetSpec(id)?.name}</div>
      <div className="mt-1 font-semibold">{n > 0 ? `${n} in your bag` : <>{deliveredPrice(id)} coins, delivered</>}</div>
      <div className="mt-2 leading-relaxed text-[#5b4a39]">Click to place. R turns it. Right click picks up. Esc puts it away.</div>
      <button type="button" className={`${btn} mt-2 w-full`} onClick={() => s.fillWithCrew()}>Crew: fill the outlines (F)</button>
    </div>
  );
};

/** A broken-down car keeps saying so, and what happens next, until it is mended. */
const CarTrouble: React.FC = () => {
  const inside = useInteractiveAssetsStore((s) => s.drivingVehicleUid === 'town-car');
  const [line, setLine] = useState('');
  useEffect(() => {
    const look = () => {
      const car = downtownRuntime.sim?.repairs.car;
      setLine(!car || (car.damage < 1 && !car.hooked) ? '' : car.fixedAt ? 'The yard is mending your car.' : car.hooked ? 'Your car is on the tow truck, on its way to the yard.' : inside ? 'Your car has broken down. Press E to get out: the tow truck is coming.' : 'Your car has broken down. The tow truck is coming.');
    };
    look();
    const t = setInterval(look, 500);
    return () => clearInterval(t);
  }, [inside]);
  return line ? <div role="status" data-testid="car-trouble" className={`${card} pointer-events-none fixed left-1/2 top-[136px] z-[69] max-w-[520px] -translate-x-1/2 px-4 py-2 text-center font-sans text-[14px] font-bold`}>{line}</div> : null;
};

/** Covers the town while it gets ready, so the first thing you see already moves smoothly. */
const Opening: React.FC = () => {
  const { open, made, ready } = useWarmup(), [gone, setGone] = useState(false);
  useEffect(() => { if (!open) return; const t = setTimeout(() => setGone(true), 600); return () => clearTimeout(t); }, [open]);
  if (gone) return null;
  const part = open ? 1 : Math.min(0.97, ready / Math.max(90, made));
  return (
    <div data-testid="opening" role="status" className={`fixed inset-0 z-[200] flex flex-col items-center justify-center gap-4 bg-[#f6ead7] font-sans text-[#3c2f2f] transition-opacity duration-500 ${open ? 'pointer-events-none opacity-0' : ''}`}>
      <p className="text-[26px] font-extrabold">Getting the town ready</p>
      <div className="h-2.5 w-[280px] overflow-hidden rounded-full bg-[#e2d2b8]"><div className="h-full rounded-full bg-[#5f8264] transition-[width] duration-300" style={{ width: `${Math.round(part * 100)}%` }} /></div>
    </div>
  );
};

export const DowntownHud: React.FC = () => {
  const seat = useDowntownStore((s) => s.seat), use = useDowntownStore((s) => s.use), ladder = useDowntownStore((s) => s.ladder);
  const near = useDowntownStore((s) => s.near), talk = useDowntownStore((s) => s.talk), panel = useDowntownStore((s) => s.panel), shop = useDowntownStore((s) => s.shop);
  const toast = useDowntownStore((s) => s.toast), startTalk = useDowntownStore((s) => s.startTalk);
  const placing = useInteractiveAssetsStore((s) => s.placingSpecId);
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    setShown(toast.text);
    const t = setTimeout(() => setShown(null), Math.min(9000, 2600 + toast.text.length * 45));
    return () => clearTimeout(t);
  }, [toast]);
  // A panel needs the mouse: let go of mouse-look.
  useEffect(() => { if ((talk || panel || shop) && document.pointerLockElement) document.exitPointerLock(); }, [talk, panel, shop]);
  return (
    <>
      <Opening />
      <MissionCard />
      {near && !talk && !shop && !placing && (
        <button type="button" {...hud} data-testid="talk-prompt" onClick={(e) => { e.stopPropagation(); e.currentTarget.blur(); startTalk(near); }} className={`${card} fixed bottom-[132px] left-1/2 z-50 -translate-x-1/2 px-5 py-2.5 font-sans text-[15px] font-bold`}>
          <kbd className="mr-2 rounded-md bg-[#5f8264] px-2 py-0.5 font-sans text-white">E</kbd>Talk to {CAST.find((c) => c.id === near)!.name}
        </button>
      )}
      {ladder && !talk && !shop && !placing && (
        <div {...hud} data-testid="ladder-prompt" className={`${card} pointer-events-none fixed bottom-[184px] left-1/2 z-50 -translate-x-1/2 px-5 py-2 font-sans text-[14px] font-bold`}>
          <kbd className="mr-2 rounded-md bg-[#9a6b2f] px-2 py-0.5 font-sans text-white">H</kbd>{ladder}
        </div>
      )}
      {use && !near && !talk && !shop && !placing && (
        <div {...hud} data-testid="use-prompt" className={`${card} pointer-events-none fixed bottom-[132px] left-1/2 z-50 -translate-x-1/2 px-5 py-2.5 font-sans text-[15px] font-bold`}>
          <kbd className="mr-2 rounded-md bg-[#5f8264] px-2 py-0.5 font-sans text-white">E</kbd>{use}
        </div>
      )}
      {seat && !use && !near && !talk && !shop && !placing && (
        <div {...hud} data-testid="seat-prompt" className={`${card} pointer-events-none fixed bottom-[132px] left-1/2 z-50 -translate-x-1/2 px-5 py-2.5 font-sans text-[15px] font-bold`}>
          <kbd className="mr-2 rounded-md bg-[#5f8264] px-2 py-0.5 font-sans text-white">E</kbd>Sit on the {seat}
        </div>
      )}
      <Talk />
      <Shop />
      {panel === 'bag' && <Bag />}
      {panel === 'journal' && <Journal />}
      {panel === 'map' && <TownMap />}
      {panel === 'car' && <Garage />}
      {panel === 'music' && <MusicPanel />}
      {panel === 'sky' && <SkyPanel />}
      {panel === 'garage' && <GaragePanel />}
      <NowPlaying />
      {!panel && <PlacingHelp />}
      <CarTrouble />
      {shown && <div role="status" data-testid="downtown-toast" className={`${card} pointer-events-none fixed left-1/2 top-[76px] z-[70] max-w-[520px] -translate-x-1/2 px-5 py-3 text-center font-sans text-[15px] font-bold leading-snug`}>{shown}</div>}
    </>
  );
};
