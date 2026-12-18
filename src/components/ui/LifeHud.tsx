import React from 'react';
import { useGameStore } from '../../store/useGameStore';
import { useLifeStore } from '../../store/useLifeStore';
import { useTutorialStore } from '../../store/useTutorialStore';
import { MATERIALS, NEED_INFO, NeedKey } from '../../data/interactions';
import { handleSetDown } from '../../engine/lifeActions';

/** Shared CSS animations for the action bubbles and floating 💤 / ❤️ props */
const LifeStyles: React.FC = () => (
  <style>{`
    @keyframes hbPop { from { transform: scale(0.6); opacity: 0 } to { transform: scale(1); opacity: 1 } }
    .hb-pop { animation: hbPop 160ms cubic-bezier(.2,1.4,.4,1) both; }
    @keyframes hbFloat { 0% { transform: translateY(6px); opacity: 0 } 30% { opacity: 1 } 100% { transform: translateY(-18px); opacity: 0 } }
    .hb-float { animation: hbFloat 1.8s ease-out infinite; }
    @keyframes hbPulse { 0%,100% { opacity: 1 } 50% { opacity: .45 } }
    .hb-pulse { animation: hbPulse 1.1s ease-in-out infinite; }
  `}</style>
);

/** Hunger / Energy / Fun / Hygiene bars + stars + Shop button (bottom-left, Play mode) */
const NeedsPanel: React.FC = () => {
  const needs = useLifeStore((s) => s.needs);
  const setShopOpen = useLifeStore((s) => s.setShopOpen);
  const orders = useLifeStore((s) => s.orders);
  const creative = useLifeStore((s) => s.creative);
  const coins = useGameStore((s) => s.roleplayCoins);

  return (
    <div className="pointer-events-auto fixed bottom-3 left-3 z-30 w-[186px] bg-[#fffaf2]/95 backdrop-blur-md border border-[#e5d5c0] rounded-2xl shadow-xl p-2.5 flex flex-col gap-1.5">
      {(Object.keys(NEED_INFO) as NeedKey[]).map((k) => {
        const v = Math.round(needs[k]);
        const info = NEED_INFO[k];
        const low = v < 20;
        return (
          <div key={k} className="flex items-center gap-1.5" title={`${info.label}: ${v}%`}>
            <span className={`text-base w-5 text-center ${low ? 'hb-pulse' : ''}`}>{info.icon}</span>
            <div className="flex-1">
              <div className="flex justify-between text-[10px] font-extrabold text-[#5c4838] leading-none mb-0.5">
                <span>{info.label}</span>
                <span className={low ? 'text-[#c0442f]' : ''}>{v}%</span>
              </div>
              <div className="h-2 rounded-full bg-[#efe5d6] overflow-hidden">
                <div
                  className="h-full rounded-full transition-[width] duration-300"
                  style={{ width: `${v}%`, backgroundColor: low ? '#d9534f' : info.color }}
                />
              </div>
            </div>
          </div>
        );
      })}
      <div className="h-px bg-[#e5d5c0] my-0.5" />
      <div className="flex items-center gap-1.5">
        <span className="text-xs font-extrabold text-[#3c2f2f] bg-[#fff1cc] border border-[#f0d48a] rounded-xl px-2 py-1 whitespace-nowrap">
          {creative ? '∞' : coins} ⭐
        </span>
        <button
          onClick={() => setShopOpen(true)}
          className="flex-1 flex items-center justify-center gap-1 bg-[#c8714e] hover:bg-[#b5633f] text-white text-xs font-extrabold rounded-xl px-2 py-1 cursor-pointer shadow-sm transition active:scale-95"
        >
          🛒 Shop
          {orders.length > 0 && (
            <span className="ml-0.5 text-[10px] bg-white/25 rounded-full px-1.5">🚚{orders.length}</span>
          )}
        </button>
      </div>
    </div>
  );
};

/** "Sleeping…" / "Carrying 2×4 Studs" bar with buttons */
const ActivityBar: React.FC = () => {
  const activity = useLifeStore((s) => s.activity);
  const elapsed = useLifeStore((s) => s.activityElapsed);
  const carry = useLifeStore((s) => s.carry);
  const endActivity = useLifeStore((s) => s.endActivity);

  if (activity) {
    const pct = activity.duration ? Math.min(100, (elapsed / activity.duration) * 100) : null;
    return (
      <div className="pointer-events-auto fixed top-[132px] left-1/2 -translate-x-1/2 z-30 hb-pop">
        <div className="flex items-center gap-3 bg-[#3c2f2f]/92 text-[#fff8ee] rounded-2xl pl-3 pr-2 py-2 shadow-xl min-w-[260px]">
          <span className="text-2xl">{activity.icon}</span>
          <div className="flex-1">
            <div className="text-sm font-extrabold leading-tight">{activity.status}</div>
            {pct !== null ? (
              <div className="mt-1 h-1.5 rounded-full bg-white/20 overflow-hidden">
                <div className="h-full bg-[#f2b45c] rounded-full" style={{ width: `${pct}%` }} />
              </div>
            ) : (
              <div className="text-[11px] text-[#e8d9c4] font-semibold">Press Space or move to get up</div>
            )}
          </div>
          {!activity.duration && (
            <button
              onClick={() => endActivity()}
              className="bg-[#c8714e] hover:bg-[#b5633f] text-white text-xs font-extrabold rounded-xl px-3 py-1.5 cursor-pointer"
            >
              Get Up
            </button>
          )}
        </div>
      </div>
    );
  }

  if (carry) {
    const name = carry.kind === 'material' ? MATERIALS[carry.material].name : carry.name;
    const icon = carry.kind === 'material' ? MATERIALS[carry.material].icon : '🤲';
    const hint =
      carry.kind === 'material' && MATERIALS[carry.material].wall
        ? `Click a wall to ${MATERIALS[carry.material].wall!.label.toLowerCase()}`
        : carry.kind === 'material' && carry.material === 'dropcloth'
        ? 'Press G to spread it on the floor'
        : 'Press G to put it down';
    const dropLabel =
      carry.kind === 'furniture' ? carry.dropLabel : carry.material === 'dropcloth' ? 'Spread Out' : 'Set Down';
    return (
      <div className="pointer-events-auto fixed top-[132px] left-1/2 -translate-x-1/2 z-30 hb-pop">
        <div className="flex items-center gap-3 bg-[#fffaf2]/95 border-2 border-[#c8714e] text-[#3c2f2f] rounded-2xl pl-3 pr-2 py-1.5 shadow-xl">
          <span className="text-2xl">{icon}</span>
          <div>
            <div className="text-sm font-extrabold leading-tight">Carrying: {name}</div>
            <div className="text-[11px] text-[#7c6655] font-semibold">{hint}</div>
          </div>
          <button
            onClick={() => handleSetDown()}
            className="flex items-center gap-1 bg-[#5c7c66] hover:bg-[#4f6d59] text-white text-xs font-extrabold rounded-xl px-3 py-1.5 cursor-pointer"
          >
            {dropLabel}
            <kbd className="text-[9px] bg-white/25 rounded px-1">G</kbd>
          </button>
        </div>
      </div>
    );
  }
  return null;
};

/** Dims the screen while sleeping */
const SleepOverlay: React.FC = () => {
  const sleeping = useLifeStore((s) => s.activity?.prop === 'zzz');
  return (
    <div
      className="pointer-events-none fixed inset-0 z-10 transition-opacity duration-1000"
      style={{
        opacity: sleeping ? 1 : 0,
        background: 'radial-gradient(ellipse at center, rgba(20,29,48,0.25) 0%, rgba(20,29,48,0.62) 100%)',
      }}
    />
  );
};

export const LifeHud: React.FC = () => {
  const mode = useGameStore((s) => s.mode);
  const tutorialDone = useTutorialStore((s) => s.step === 'done' || s.step === 'free_play_ready');
  return (
    <>
      <LifeStyles />
      {mode === 'builder' && (
        <>
          <SleepOverlay />
          {tutorialDone && <NeedsPanel />}
          <ActivityBar />
        </>
      )}
    </>
  );
};
