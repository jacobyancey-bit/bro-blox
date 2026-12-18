import React, { useEffect, useState } from 'react';
import { BookOpen, Download, Home, Sparkles, Trash2, X } from 'lucide-react';
import { SHOWCASE_BLUEPRINTS } from '../../data/blueprints';
import { GENERATED_SHOWCASE_BLUEPRINTS } from '../../data/houseRecipes';
import { BUILDING_SCIENCE_DB, ROLE_META } from '../../data/buildingScience';
import { ComponentRole, HouseBlueprint } from '../../types/architecture';
import { useGameStore } from '../../store/useGameStore';
import { HousePreviewThumbnail } from './HousePreviewThumbnail';

function exportBlueprintJson(bp: HouseBlueprint, label?: string) {
  const payload = JSON.stringify(bp, null, 2);
  const blob = new Blob([payload], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = (label || bp.name || bp.id).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  a.href = url;
  a.download = `${slug}-blueprint.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const FreeHomesModal: React.FC = () => {
  const open = useGameStore((s) => s.homesDrawerOpen);
  const currentBp = useGameStore((s) => s.blueprint);
  const currentId = currentBp.id;
  const savedBuilds = useGameStore((s) => s.savedBuilds);
  const showToast = useGameStore((s) => s.showToast);

  const setOpen = useGameStore((s) => s.setHomesDrawerOpen);
  const loadShowcaseBlueprint = useGameStore((s) => s.loadShowcaseBlueprint);
  const loadSavedBuild = useGameStore((s) => s.loadSavedBuild);
  const deleteSavedBuild = useGameStore((s) => s.deleteSavedBuild);
  const allShowcase = [...SHOWCASE_BLUEPRINTS, ...GENERATED_SHOWCASE_BLUEPRINTS];

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-xs p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div className="bg-[#fffaf2] border-2 border-[#e5d5c0] rounded-3xl shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#e9dcc9] bg-[#f8efe2]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-[#c8714e] text-white flex items-center justify-center">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-lg text-[#3c2f2f]">
                All-Access Showcase Homes (100% Free)
              </h2>
              <p className="text-xs text-[#7a6352]">
                Every house is unlocked—inspect its framing, repaint any wall, or remodel endlessly!
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                exportBlueprintJson(currentBp);
                showToast(`📋 Exported "${currentBp.name}" blueprint JSON — share it anytime to turn it into a permanent template!`);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#efe3d2] hover:bg-[#e2cfb6] text-[#4a3728] font-extrabold text-xs cursor-pointer transition"
              title="Download current house layout as a reusable JSON blueprint"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Current</span>
            </button>
            <button
              onClick={() => setOpen(false)}
              className="p-2 rounded-xl hover:bg-[#e8d8c3] text-[#5c4838] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {allShowcase.map((bp) => {
              const isActive = bp.id === currentId;
              return (
                <div
                  key={bp.id}
                  className={`rounded-2xl border-2 p-3.5 transition flex flex-col justify-between ${
                    isActive
                      ? 'border-[#5c7c66] bg-[#eef5ee]'
                      : 'border-[#e8d9c5] bg-white hover:border-[#c8714e]'
                  }`}
                >
                  <div>
                    <HousePreviewThumbnail blueprint={bp} className="w-full h-[94px] mb-2.5" />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold uppercase tracking-wide text-[#c8714e] bg-[#fdf0e8] px-2.5 py-0.5 rounded-full">
                        {bp.styleBadge}
                      </span>
                      <span className="text-[11px] font-bold text-[#5c7c66]">FREE • UNLOCKED</span>
                    </div>
                    <h3 className="font-display font-bold text-base text-[#3c2f2f] mt-1.5">
                      {bp.name}
                    </h3>
                    <p className="text-xs text-[#6d5948] mt-1 leading-relaxed">{bp.tagline}</p>
                  </div>

                  <button
                    onClick={() => loadShowcaseBlueprint(bp.id)}
                    className="mt-3 w-full flex items-center justify-center gap-1.5 bg-[#5c7c66] hover:bg-[#4b6854] text-white font-bold text-xs py-2 rounded-xl cursor-pointer transition"
                  >
                    <Home className="w-3.5 h-3.5" />
                    <span>{isActive ? 'Reload This Home' : 'Open & Edit Home'}</span>
                  </button>
                </div>
              );
            })}
          </div>

          {savedBuilds.length > 0 && (
            <div>
              <h3 className="font-display font-bold text-sm text-[#3c2f2f] mb-2.5">
                Your Saved Local Builds ({savedBuilds.length})
              </h3>
              <div className="space-y-2">
                {savedBuilds.map((rec) => (
                  <div
                    key={rec.id}
                    className="flex items-center justify-between gap-3 bg-white border border-[#e8d9c5] rounded-2xl px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <HousePreviewThumbnail blueprint={rec.blueprint} className="w-[84px] h-[44px] shrink-0" />
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-[#3c2f2f] truncate">{rec.name}</div>
                        <div className="text-[11px] text-[#8c735f]">Saved {rec.savedAt}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => loadSavedBuild(rec.id)}
                        className="bg-[#c8714e] hover:bg-[#b15d3c] text-white font-bold text-xs px-3 py-1.5 rounded-xl cursor-pointer"
                      >
                        Load
                      </button>
                      <button
                        onClick={() => {
                          exportBlueprintJson(rec.blueprint, rec.name);
                          showToast(`📋 Exported "${rec.name}" JSON!`);
                        }}
                        className="p-1.5 rounded-xl bg-[#f4eadc] hover:bg-[#e5d5c0] text-[#5c4838] cursor-pointer"
                        title="Export Blueprint JSON"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => deleteSavedBuild(rec.id)}
                        className="p-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const FieldGuideModal: React.FC = () => {
  const open = useGameStore((s) => s.fieldGuideOpen);
  const setOpen = useGameStore((s) => s.setFieldGuideOpen);
  const [filter, setFilter] = useState<'all' | ComponentRole>('all');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  if (!open) return null;

  const specs = Object.values(BUILDING_SCIENCE_DB).filter((s) =>
    filter === 'all' ? true : s.role === filter
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-xs p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div className="bg-[#fffaf2] border-2 border-[#e5d5c0] rounded-3xl shadow-2xl w-full max-w-4xl max-h-[86vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#e9dcc9] bg-[#eef5ee]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-[#5c7c66] text-white flex items-center justify-center">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-lg text-[#263c2d]">
                Architect&apos;s Building-Science Field Guide
              </h2>
              <p className="text-xs text-[#4b6854]">
                Every real-world carpentry &amp; architectural part explained—Structural vs. Aesthetic!
              </p>
            </div>
          </div>
          <button
            onClick={() => setOpen(false)}
            className="p-2 rounded-xl hover:bg-[#dce9dc] text-[#2f5233] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Role filter pills */}
        <div className="flex flex-wrap gap-1.5 px-6 py-3 border-b border-[#efe3d2] bg-[#fffaf2]">
          {(['all', 'structural', 'envelope', 'thermal', 'hybrid', 'aesthetic'] as const).map(
            (role) => (
              <button
                key={role}
                onClick={() => setFilter(role)}
                className={`px-3 py-1 rounded-full text-xs font-bold capitalize cursor-pointer transition ${
                  filter === role
                    ? 'bg-[#3c2f2f] text-white'
                    : 'bg-[#f2e8da] text-[#5c4838] hover:bg-[#e6d5be]'
                }`}
              >
                {role === 'all' ? 'All Parts' : ROLE_META[role].label}
              </button>
            )
          )}
        </div>

        <div className="p-6 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {specs.map((spec) => {
            const meta = ROLE_META[spec.role];
            return (
              <div
                key={spec.id}
                className="bg-white border border-[#e8d9c5] rounded-2xl p-4 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-display font-bold text-sm text-[#3c2f2f]">{spec.name}</h3>
                  <span
                    className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border shrink-0"
                    style={{
                      color: meta.color,
                      backgroundColor: meta.bg,
                      borderColor: meta.border,
                    }}
                  >
                    {meta.label}
                  </span>
                </div>
                <div className="text-[11px] font-semibold text-[#8c735f] mt-0.5">
                  {spec.dimensionsImperial}
                </div>
                <p className="text-xs text-[#4a3a2f] mt-2 leading-relaxed">
                  <strong>Why:</strong> {spec.whyNeeded}
                </p>
                <p className="text-[11px] text-[#8a4526] bg-[#fdf3eb] rounded-xl p-2 mt-2">
                  <strong>Without it:</strong> {spec.whatIfRemoved}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
