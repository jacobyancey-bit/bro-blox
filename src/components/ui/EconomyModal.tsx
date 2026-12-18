import React, { useEffect, useState } from 'react';
import { TrendingUp, Users, Zap, Lock, ArrowRight, X, Star } from 'lucide-react';
import {
  EMPLOYEE_SCHEMA_RULESET,
  INDUSTRY_ORDER,
  INDUSTRY_SCHEMAS,
  computeEmployeeEffectivePace,
} from '../../data/economySchema';
import { useEconomyStore } from '../../store/useEconomyStore';
import { useGameStore } from '../../store/useGameStore';

type EconTab = 'industries' | 'employees';

function priceBadge(mult: number): { text: string; cls: string } {
  if (mult <= 0.8) return { text: `${Math.round(mult * 100)}% Surplus Sale`, cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
  if (mult < 1.0) return { text: `${Math.round(mult * 100)}% Good Supply`, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  if (mult === 1.0) return { text: '100% Balanced', cls: 'bg-[#f4eadc] text-[#6e5645] border-[#e5d5c0]' };
  if (mult <= 1.25) return { text: `${Math.round(mult * 100)}% High Demand`, cls: 'bg-amber-100 text-amber-900 border-amber-300' };
  return { text: `${Math.round(mult * 100)}% Surge Demand!`, cls: 'bg-rose-100 text-rose-900 border-rose-300' };
}

export const EconomyModal: React.FC = () => {
  const open = useEconomyStore((s) => s.modalOpen);
  const setModalOpen = useEconomyStore((s) => s.setModalOpen);
  const industries = useEconomyStore((s) => s.industries);
  const employees = useEconomyStore((s) => s.employees);
  const playerShiftIndustryId = useEconomyStore((s) => s.playerShiftIndustryId);
  const shiftSecondsLeft = useEconomyStore((s) => s.shiftSecondsLeft);
  const recentEvents = useEconomyStore((s) => s.recentEvents);
  const joinShift = useEconomyStore((s) => s.joinShift);
  const leaveShift = useEconomyStore((s) => s.leaveShift);

  const roleplayCoins = useGameStore((s) => s.roleplayCoins);
  const [tab, setTab] = useState<EconTab>('industries');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setModalOpen]);

  if (!open) return null;

  const unlockedCount = INDUSTRY_ORDER.filter((id) => industries[id].unlocked).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#3c2f2f]/40 backdrop-blur-[2px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setModalOpen(false);
      }}
    >
      <div className="hb-pop w-[780px] max-w-[96vw] max-h-[90vh] flex flex-col bg-[#fffaf2] border-2 border-[#e5d5c0] rounded-3xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#e9dcc9] bg-[#fdf2e6]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#5c7c66] text-white flex items-center justify-center shadow-sm">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-lg text-[#3c2f2f]">
                Town Economy &amp; Workforce
              </h2>
              <p className="text-xs font-semibold text-[#7a6352]">
                {unlockedCount}/{INDUSTRY_ORDER.length} Industries Active · {employees.length} Town NPCs (0.25× each — your shift adds +1.00× = 4× one NPC)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-1 bg-amber-100 border border-amber-300 rounded-xl px-2.5 py-1 text-xs font-extrabold text-amber-900">
              <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
              <span>{roleplayCoins}</span>
            </div>
            <button
              onClick={() => setModalOpen(false)}
              className="p-2 rounded-xl hover:bg-[#e8d8c3] text-[#5c4838] cursor-pointer"
              title="Close (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center justify-between px-5 pt-3 pb-2 bg-[#fffaf2] border-b border-[#f0e4d3]">
          <div className="flex gap-1 bg-[#f3eadc] rounded-2xl p-1">
            <button
              onClick={() => setTab('industries')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition ${
                tab === 'industries'
                  ? 'bg-[#5c7c66] text-white shadow-xs'
                  : 'text-[#5c4838] hover:bg-[#e8dac6]'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Industry Chains &amp; Market</span>
            </button>
            <button
              onClick={() => setTab('employees')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition ${
                tab === 'employees'
                  ? 'bg-[#c8714e] text-white shadow-xs'
                  : 'text-[#5c4838] hover:bg-[#e8dac6]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Employee Schema ({employees.length})</span>
            </button>
          </div>

          {playerShiftIndustryId && (
            <div className="flex items-center gap-2 bg-emerald-100 border border-emerald-300 text-emerald-900 rounded-xl px-3 py-1 text-[11px] font-extrabold">
              <Zap className="w-3.5 h-3.5 text-emerald-700" />
              <span>
                On Shift: {INDUSTRY_SCHEMAS[playerShiftIndustryId].shortName} (+1.00× · {shiftSecondsLeft}s left)
              </span>
              <button
                onClick={leaveShift}
                className="ml-1 underline hover:text-emerald-700 cursor-pointer"
              >
                Clock Out
              </button>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1">
          {tab === 'industries' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {INDUSTRY_ORDER.map((id) => {
                  const def = INDUSTRY_SCHEMAS[id];
                  const rt = industries[id];
                  const workerCount = employees.filter((e) => e.industryId === id).length;
                  const isWorkingHere = playerShiftIndustryId === id;
                  const badge = priceBadge(rt.priceMultiplier);
                  const lvl = Math.max(1, rt.level);
                  const xpNeeded = def.xpPerLevel * lvl * lvl;
                  const xpPct = rt.level >= 4 ? 100 : Math.min(100, Math.round((rt.xp / xpNeeded) * 100));

                  return (
                    <div
                      key={id}
                      className={`rounded-2xl border-2 p-3.5 flex flex-col justify-between transition ${
                        !rt.unlocked
                          ? 'border-dashed border-[#dfd0bc] bg-[#faf4ea] opacity-80'
                          : isWorkingHere
                          ? 'border-emerald-500 bg-emerald-50/60 shadow-sm'
                          : 'border-[#e8d9c5] bg-white'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xl leading-none">{def.icon}</span>
                            <div>
                              <div className="text-sm font-black text-[#3c2f2f] leading-tight">
                                {def.shortName}
                              </div>
                              <div className="text-[10px] font-extrabold text-[#8c725e] flex items-center gap-1.5 flex-wrap">
                                <span>Tier {def.tier} {rt.unlocked ? `· Level ${rt.level}` : '· Locked Spinoff'}</span>
                                {id === 'timber' && (
                                  <span className="px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-900 border border-amber-200">
                                    👷 Clara works here
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          {rt.unlocked ? (
                            <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${badge.cls}`}>
                              {badge.text}
                            </span>
                          ) : (
                            <span className="flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[#efe3d2] text-[#7c6655]">
                              <Lock className="w-3 h-3" /> Spinoff
                            </span>
                          )}
                        </div>

                        <p className="text-[11px] font-semibold text-[#6e5645] mt-1.5 leading-snug">
                          {def.description}
                        </p>

                        {rt.unlocked ? (
                          <div className="mt-2.5 space-y-1.5">
                            {/* Growth XP bar */}
                            <div>
                              <div className="flex justify-between text-[10px] font-bold text-[#7c6655] mb-0.5">
                                <span>{rt.level >= 4 ? 'Max Level (4)' : `Growth to Lv ${rt.level + 1}`}</span>
                                <span>{xpPct}%</span>
                              </div>
                              <div className="h-1.5 bg-[#efe3d2] rounded-full overflow-hidden">
                                <div
                                  className="h-full rounded-full transition-all duration-300"
                                  style={{ width: `${xpPct}%`, backgroundColor: def.accentColor }}
                                />
                              </div>
                            </div>

                            {/* Pace & Stock stats */}
                            <div className="grid grid-cols-3 gap-1.5 text-center pt-1">
                              <div className="bg-[#f8f3eb] rounded-xl py-1 px-1">
                                <div className="text-[11px] font-black text-[#3c2f2f]">
                                  {Math.round(rt.stock)}
                                </div>
                                <div className="text-[9.5px] font-bold text-[#8c725e]">Stock</div>
                              </div>
                              <div className="bg-[#f8f3eb] rounded-xl py-1 px-1">
                                <div className="text-[11px] font-black text-[#3c2f2f]">
                                  {workerCount} ({rt.npcPace.toFixed(2)}×)
                                </div>
                                <div className="text-[9.5px] font-bold text-[#8c725e]">NPC Pace</div>
                              </div>
                              <div className="bg-[#f8f3eb] rounded-xl py-1 px-1">
                                <div className={`text-[11px] font-black ${rt.playerPace > 0 ? 'text-emerald-700' : 'text-[#3c2f2f]'}`}>
                                  {(rt.npcPace + rt.playerPace).toFixed(2)}×
                                </div>
                                <div className="text-[9.5px] font-bold text-[#8c725e]">Total Speed</div>
                              </div>
                            </div>
                          </div>
                        ) : (
                          def.builtOn && (
                            <div className="mt-2.5 text-[11px] font-bold text-[#8c6244] bg-[#f3eadc] rounded-xl px-2.5 py-2 flex items-center gap-1.5">
                              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                              <span>{def.builtOn.reason}</span>
                            </div>
                          )
                        )}
                      </div>

                      {rt.unlocked && (
                        <div className="mt-3 flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold text-[#7c6655]">
                            {def.feedsInto.length > 0
                              ? `Builds → ${def.feedsInto.map((f) => INDUSTRY_SCHEMAS[f].icon).join(' ')}`
                              : 'Town Service'}
                          </span>
                          {isWorkingHere ? (
                            <button
                              onClick={leaveShift}
                              className="px-3 py-1.5 rounded-xl bg-stone-200 hover:bg-stone-300 text-stone-800 text-[11px] font-extrabold cursor-pointer transition"
                            >
                              Clock Out
                            </button>
                          ) : (
                            <button
                              onClick={() => joinShift(id)}
                              className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#5c7c66] hover:bg-[#4a6753] text-white text-[11px] font-extrabold cursor-pointer transition shadow-xs"
                            >
                              <Zap className="w-3 h-3" />
                              <span>Join Shift (+1.00× · 75s)</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Recent Town Economy Events */}
              {recentEvents.length > 0 && (
                <div className="mt-4 bg-[#f8f3eb] border border-[#e8d9c5] rounded-2xl p-3">
                  <div className="text-[10px] font-black uppercase tracking-wide text-[#8c6244] mb-1.5">
                    🗞️ Live Town Economy Feed
                  </div>
                  <div className="space-y-1">
                    {recentEvents.slice(0, 4).map((ev, i) => (
                      <div key={i} className="text-[11px] font-semibold text-[#5c4838]">
                        {ev}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Employee Schema & Needs Roster Tab */
            <div className="space-y-3">
              <div className="bg-[#eef5ee] border border-[#d4e5d4] rounded-2xl p-3 text-[11px] font-semibold text-[#3c5443]">
                <strong>Employee Schema Ruleset:</strong> Regular NPCs work at{' '}
                <strong>{EMPLOYEE_SCHEMA_RULESET.npcBasePace}× pace (¼ speed)</strong> and earn wages
                from their workplace. When their <strong>Food, Rest, Comfort, or Housing</strong>{' '}
                needs dip, they spend their ⭐ wallet at town businesses — driving real supply &amp;
                demand! Joining any shift adds <strong>+1.00× pace (4× an NPC)</strong>.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {employees.map((emp) => {
                  const ind = INDUSTRY_SCHEMAS[emp.industryId];
                  const effPace = computeEmployeeEffectivePace(emp);
                  return (
                    <div
                      key={emp.id}
                      className="bg-white border border-[#e8d9c5] rounded-2xl p-3 flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-sm font-black text-[#3c2f2f]">
                            {ind.icon} {emp.name}{' '}
                            <span className="text-[11px] font-bold text-[#8c725e]">· {emp.role}</span>
                          </div>
                          <div className="text-[10.5px] font-semibold text-[#7c6655]">
                            {ind.shortName} · Pace: <strong>{effPace.toFixed(2)}×</strong>
                          </div>
                        </div>
                        <span className="text-xs font-extrabold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-xl">
                          {Math.floor(emp.wallet)} ⭐
                        </span>
                      </div>

                      {/* 4 Need mini-bars */}
                      <div className="grid grid-cols-4 gap-1.5">
                        {(
                          [
                            ['food', '🥐', 'Food'],
                            ['rest', '☕', 'Rest'],
                            ['comfort', '🌸', 'Comfort'],
                            ['housing', '🏠', 'Home'],
                          ] as const
                        ).map(([k, icon, label]) => {
                          const val = Math.round(emp.needs[k]);
                          const barCol =
                            val >= 65 ? 'bg-emerald-500' : val >= 40 ? 'bg-amber-400' : 'bg-rose-400';
                          return (
                            <div key={k} className="bg-[#f8f3eb] rounded-lg p-1">
                              <div className="flex items-center justify-between text-[9.5px] font-bold text-[#6e5645]">
                                <span>{icon}</span>
                                <span>{val}%</span>
                              </div>
                              <div className="h-1 bg-[#e5d5c0] rounded-full overflow-hidden mt-0.5">
                                <div className={`h-full ${barCol}`} style={{ width: `${val}%` }} />
                              </div>
                              <div className="text-[8.5px] font-bold text-[#8c725e] text-center mt-0.5">
                                {label}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="text-[10.5px] font-semibold text-[#6e5645] bg-[#faf5ec] rounded-lg px-2 py-1 truncate">
                        💬 {emp.lastAction}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
