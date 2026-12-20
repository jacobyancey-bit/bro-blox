import React, { useEffect, useState } from 'react';
import { getInteractiveAssetSpec } from '../../data/assets';
import { getFinishSwatch, getSwatchesByClasses } from '../../data/assets/finishPalette';
import {
  getCustomizerBlueprintForAsset,
  getStructuralPartsByKind,
  type StructuralFinishChannel,
} from '../../data/assets/structuralTypes';
import { useInteractiveAssetsStore } from '../../store/useInteractiveAssetsStore';
import {
  evaluateMaintenanceAccess,
  FIELD_TOOLS,
} from '../../engine/maintenanceLoops';

const QUICK_ASSEMBLY_PRESETS: Record<
  'guitar' | 'vehicle',
  readonly { id: string; label: string; slots: Record<string, string | null> }[]
> = {
  guitar: [
    {
      id: 'classic_electric',
      label: 'Classic Electric',
      slots: {
        Socket_Neck: 'mod_guitar_neck_maple',
        Socket_Pickup_Neck: 'mod_guitar_pickup_single',
        Socket_Pickup_Bridge: 'mod_guitar_pickup_humbucker',
        Socket_Bridge: 'mod_guitar_bridge_trem_2pt',
        Socket_Strings: 'mod_strings_nickel_light',
      },
    },
    {
      id: 'jazz_archtop',
      label: 'Jazz Archtop',
      slots: {
        Socket_Neck: 'mod_guitar_neck_3x3_rosewood',
        Socket_Pickup_Neck: 'mod_guitar_pickup_p90',
        Socket_Pickup_Bridge: 'mod_guitar_pickup_p90',
        Socket_Bridge: 'mod_guitar_bridge_tuneomatic',
        Socket_Strings: 'mod_strings_flatwound',
      },
    },
    {
      id: 'acoustic_set',
      label: 'Acoustic Build',
      slots: {
        Socket_Neck: 'mod_guitar_neck_classical',
        Socket_Pickup_Neck: 'mod_guitar_pickup_piezo',
        Socket_Pickup_Bridge: null,
        Socket_Bridge: 'mod_guitar_bridge_hardtail',
        Socket_Strings: 'mod_strings_bronze',
      },
    },
  ],
  vehicle: [
    {
      id: 'offroad_truck',
      label: 'Off-Road Truck',
      slots: {
        Socket_Cab: 'mod_truck_cab_crew',
        Socket_Bed: 'mod_truck_bed_short',
        Socket_Engine: 'mod_truck_engine_v8',
        Socket_Transmission: 'mod_trans_transfer_4wd',
        Socket_Wheel_FL: 'mod_wheel_offroad',
        Socket_Wheel_FR: 'mod_wheel_offroad',
        Socket_Wheel_BL: 'mod_wheel_offroad',
        Socket_Wheel_BR: 'mod_wheel_offroad',
        Socket_Headlights: 'mod_light_truck_projector_black',
      },
    },
    {
      id: 'work_flatbed',
      label: 'Work Flatbed',
      slots: {
        Socket_Cab: 'mod_truck_cab_regular',
        Socket_Bed: 'mod_truck_bed_flatbed',
        Socket_Engine: 'mod_engine_inline4',
        Socket_Transmission: 'mod_trans_manual_6spd',
        Socket_Wheel_FL: 'mod_wheel_steelie_work',
        Socket_Wheel_FR: 'mod_wheel_steelie_work',
        Socket_Wheel_BL: 'mod_wheel_steelie_work',
        Socket_Wheel_BR: 'mod_wheel_steelie_work',
        Socket_Headlights: 'mod_light_truck_halogen_dual',
      },
    },
    {
      id: 'ev_cruiser',
      label: 'EV Cruiser',
      slots: {
        Socket_Cab: 'mod_truck_cab_extended',
        Socket_Bed: 'mod_suv_rear_canopy',
        Socket_Engine: 'mod_engine_ev_dual',
        Socket_Transmission: null,
        Socket_Wheel_FL: 'mod_wheel_classic_mesh',
        Socket_Wheel_FR: 'mod_wheel_classic_mesh',
        Socket_Wheel_BL: 'mod_wheel_classic_mesh',
        Socket_Wheel_BR: 'mod_wheel_classic_mesh',
        Socket_Headlights: 'mod_light_car_sedan_sleek',
      },
    },
  ],
};

/**
 * Universal Left-Docked Structural Layer Customizer & Quick-Use Door Preset Maker.
 * Dynamically adapts its steps, swappable part sockets, and compatible finishes
 * for Cabinets, Doors, Office Chairs, Rocking Chairs, Storage Chests, Guitars, and Vehicles.
 */
export const StructuralCustomizerPanel: React.FC = () => {
  const selectedUid = useInteractiveAssetsStore((s) => s.selectedAssetUid);
  const items = useInteractiveAssetsStore((s) => s.items);
  const doorPresets = useInteractiveAssetsStore((s) => s.doorPresets);
  const activeDoorPresetId = useInteractiveAssetsStore((s) => s.activeDoorPresetId);
  const equippedTool = useInteractiveAssetsStore((s) => s.equippedTool);
  const maintenanceEnforced = useInteractiveAssetsStore((s) => s.maintenanceEnforced);

  const [stepIdx, setStepIdx] = useState(0);
  const [presetName, setPresetName] = useState('');

  const item = selectedUid ? items.find((it) => it.uid === selectedUid) ?? null : null;
  const spec = item ? getInteractiveAssetSpec(item.specId) ?? null : null;

  // Reset to step 0 when switching to a different placed item
  useEffect(() => {
    setStepIdx(0);
  }, [selectedUid]);

  // Compact Quick-Use Door Presets dock in top-left when not actively inspecting an item
  if (!item || !spec) {
    if (doorPresets.length === 0) return null;
    return (
      <div
        data-hud="true"
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className="pointer-events-auto fixed left-4 top-[72px] z-50 flex max-w-[270px] flex-col gap-1.5 rounded-2xl border border-[#d8ccb6] bg-[#f6efe2]/94 p-2.5 font-sans text-[#4a3b2c] shadow-[0_8px_24px_rgba(74,59,44,0.16)] backdrop-blur-md"
      >
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#5f7f63]">
            Quick-Use Door Presets
          </span>
          <span className="text-[10px] text-[#7d6b57]">Shift+Click to edit</span>
        </div>
        <div className="flex flex-wrap gap-1">
          {doorPresets.map((p) => {
            const active = activeDoorPresetId === p.id;
            const doorSwatch = getFinishSwatch(p.doorFinishId);
            const hwSwatch = getFinishSwatch(p.hardwareFinishId);
            return (
              <button
                key={p.id}
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  useInteractiveAssetsStore
                    .getState()
                    .setActiveDoorPreset(active ? null : p.id);
                }}
                className={`flex items-center gap-1.5 rounded-xl border px-2 py-1 text-[11px] font-bold transition ${
                  active
                    ? 'border-[#76967a] bg-[#76967a] text-white'
                    : 'border-[#dfd3be] bg-[#fffcf5] text-[#4a3b2c] hover:bg-white'
                }`}
                title="Click to arm/disarm this Quick-Use Door Preset for newly placed cabinets & doors"
              >
                <span
                  className="inline-block h-3 w-3 rounded-sm border border-white/25"
                  style={{ background: doorSwatch?.color ?? '#ccc' }}
                />
                <span
                  className="inline-block h-2 w-2 rounded-full border border-white/30"
                  style={{ background: hwSwatch?.color ?? '#c9a45b' }}
                />
                <span className="max-w-[130px] truncate">{p.name}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const blueprint = getCustomizerBlueprintForAsset(spec.id);
  const activeStep = blueprint.steps[Math.min(stepIdx, blueprint.steps.length - 1)] ?? blueprint.steps[0];
  const assembly = item.assembly ?? { slots: {}, finishes: {} };
  const swatches = getSwatchesByClasses(activeStep.swatchClasses);
  const stepParts = activeStep.partKind ? getStructuralPartsByKind(activeStep.partKind) : [];

  const primarySocket = activeStep.socketNames?.[0];
  const currentSlotPartId = primarySocket ? (assembly.slots[primarySocket] ?? null) : null;

  const socketSteps = blueprint.steps.filter((s) => s.socketNames && s.socketNames.length > 0);
  const mountedStepCount = socketSteps.filter((s) =>
    s.socketNames!.some((sock) => Boolean(assembly.slots[sock]))
  ).length;

  const quickAssemblyKind: 'guitar' | 'vehicle' | null = spec.id.startsWith('base_guitar_body')
    ? 'guitar'
    : spec.id.startsWith('base_chassis_')
      ? 'vehicle'
      : null;

  const applyQuickAssembly = (slots: Record<string, string | null>) => {
    const st = useInteractiveAssetsStore.getState();
    const allowedSockets = new Set(socketSteps.flatMap((s) => s.socketNames ?? []));
    for (const [sock, partId] of Object.entries(slots)) {
      if (allowedSockets.has(sock)) {
        st.setAssetSlot(item.uid, sock, partId);
      }
    }
  };

  const clearAllSockets = () => {
    const st = useInteractiveAssetsStore.getState();
    for (const s of socketSteps) {
      for (const sock of s.socketNames ?? []) {
        st.setAssetSlot(item.uid, sock, null);
      }
    }
  };

  const maintenanceCheck = activeStep.socketNames
    ? evaluateMaintenanceAccess(
        activeStep.partKind,
        item.position,
        items,
        equippedTool,
        maintenanceEnforced
      )
    : null;

  const setFinish = (channel: StructuralFinishChannel, swatchId: string) => {
    useInteractiveAssetsStore.getState().setAssetFinish(item.uid, channel, swatchId);
  };

  const setStepSockets = (partId: string | null) => {
    if (!activeStep.socketNames) return;
    if (partId && maintenanceCheck && !maintenanceCheck.allowed) {
      useInteractiveAssetsStore.setState({
        lastActionToast: { text: maintenanceCheck.reason, seq: Date.now() },
      });
      return;
    }
    const st = useInteractiveAssetsStore.getState();
    for (const sock of activeStep.socketNames) {
      st.setAssetSlot(item.uid, sock, partId);
    }
  };

  const handleSavePreset = () => {
    const doorFinishId = assembly.finishes.door ?? 'paint_sage';
    const hwFinishId = assembly.finishes.hardware ?? 'metal_brass';
    const doorName = getFinishSwatch(doorFinishId)?.name ?? 'Custom';
    const hwName = getFinishSwatch(hwFinishId)?.name ?? 'Brass';
    const label = presetName.trim() || `${doorName} + ${hwName}`;

    useInteractiveAssetsStore.getState().saveDoorPreset({
      name: label,
      doorPartId: assembly.slots.Socket_Door_L ?? assembly.slots.Socket_Door_Leaf ?? 'part_door_shaker',
      doorFinishId,
      glassPartId: assembly.slots.Socket_Glass ?? null,
      glassFinishId: assembly.finishes.glass ?? null,
      hardwarePartId: assembly.slots.Socket_Hardware ?? 'part_hw_bar_pull',
      hardwareFinishId: hwFinishId,
    });
    setPresetName('');
  };

  return (
    <div
      data-hud="true"
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed left-4 top-[72px] z-50 flex max-h-[calc(100vh-250px)] w-[316px] flex-col overflow-hidden rounded-2xl border border-[#d8ccb6] bg-[#f6efe2]/95 font-sans text-[#4a3b2c] shadow-[0_12px_34px_rgba(74,59,44,0.22)] backdrop-blur-md"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#e5dac6] bg-[#ede3d0]/85 px-3 py-2">
        <div className="min-w-0">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#5f7f63]">
            {blueprint.title}
          </div>
          <div className="truncate text-xs font-extrabold text-[#4a3b2c]">{spec.name}</div>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            useInteractiveAssetsStore.getState().selectAssetForCustomize(null);
          }}
          className="rounded-lg bg-[#e2d6c0] px-2 py-1 text-xs font-bold text-[#5b4a39] hover:bg-[#d7c8ae]"
        >
          ✕
        </button>
      </div>

      {/* Dynamic Structural Stepper Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-[#e5dac6] bg-[#f2e9d8]/80 px-2 py-1.5">
        {blueprint.steps.map((s, idx) => (
          <button
            key={s.id}
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              setStepIdx(idx);
            }}
            className={`rounded-lg px-2 py-1 text-[10px] font-bold transition ${
              idx === stepIdx
                ? 'bg-[#76967a] text-white shadow-sm'
                : 'bg-[#e8decb] text-[#5b4a39] hover:bg-[#ddd0b8]'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {/* Quick-Assemble & Socket Status Bar for Multi-Socket Builders (Guitars / Vehicles / Beams) */}
        {socketSteps.length > 0 && (
          <div className="rounded-xl border border-[#e2d7c2] bg-[#fffcf5]/90 p-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wide text-[#5f7f63]">
                Sockets Mounted: {mountedStepCount}/{socketSteps.length}
              </span>
              {mountedStepCount > 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    clearAllSockets();
                  }}
                  className="rounded-md bg-[#efe5d4] px-1.5 py-0.5 text-[9px] font-bold text-[#7d5b4b] hover:bg-[#e5d5be]"
                >
                  Clear Parts
                </button>
              )}
            </div>
            {quickAssemblyKind && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {QUICK_ASSEMBLY_PRESETS[quickAssemblyKind].map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      applyQuickAssembly(preset.slots);
                    }}
                    className="rounded-lg border border-[#d6ccb7] bg-[#f4ecdd] px-2 py-0.5 text-[10px] font-bold text-[#4a3b2c] hover:border-[#76967a] hover:bg-[#e6efe7]"
                  >
                    ⚡ {preset.label}
                  </button>
                ))}
              </div>
            )}

            {/* Phase 9 Field Tools & Maintenance Tier Bar */}
            <div className="mt-2 border-t border-[#ece2cf] pt-1.5">
              <div className="mb-1 flex items-center justify-between gap-1">
                <span className="text-[9px] font-extrabold uppercase tracking-wide text-[#7d6b57]">
                  Field Tools &amp; Stations
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    useInteractiveAssetsStore.getState().setMaintenanceEnforced(!maintenanceEnforced);
                  }}
                  className={`rounded-md px-1.5 py-0.5 text-[9px] font-bold ${
                    maintenanceEnforced
                      ? 'bg-[#c96b59] text-white'
                      : 'bg-[#e8decb] text-[#5b4a39] hover:bg-[#ddd0b8]'
                  }`}
                  title="Toggle Realistic Maintenance Rules (requires Workbench, Table Saw, Garage Lift, or carried Hand Tools)"
                >
                  {maintenanceEnforced ? 'Rules: ON' : 'Sandbox'}
                </button>
              </div>
              <div className="flex flex-wrap gap-1">
                {FIELD_TOOLS.map((tool) => {
                  const active = equippedTool === tool.id;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        useInteractiveAssetsStore.getState().setEquippedTool(active ? null : tool.id);
                      }}
                      className={`rounded-md px-1.5 py-0.5 text-[9px] font-bold transition ${
                        active
                          ? 'bg-[#5b7f95] text-white'
                          : 'bg-[#f1e8d8] text-[#5b4a39] hover:bg-[#e4d7c1]'
                      }`}
                    >
                      {tool.icon} {tool.label}
                    </button>
                  );
                })}
              </div>
              {maintenanceCheck && (
                <div
                  className={`mt-1 text-[9px] font-bold ${
                    maintenanceCheck.allowed ? 'text-[#4e7a56]' : 'text-[#b54836]'
                  }`}
                >
                  {maintenanceCheck.allowed ? '✓ ' : '⚠ '}
                  {maintenanceCheck.reason}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Swappable Part Style Picker (when this step controls a structural socket) */}
        {activeStep.socketNames && stepParts.length > 0 && (
          <div>
            <div className="mb-1 text-[10px] font-extrabold uppercase tracking-wide text-[#7d6b57]">
              {activeStep.label} Style
            </div>
            <div className="flex flex-wrap gap-1">
              {activeStep.noneLabel && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setStepSockets(null);
                  }}
                  className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                    currentSlotPartId === null
                      ? 'bg-[#76967a] text-white'
                      : 'bg-[#e8decb] text-[#5b4a39] hover:bg-[#ddd0b8]'
                  }`}
                >
                  {activeStep.noneLabel}
                </button>
              )}
              {stepParts.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setStepSockets(p.id);
                  }}
                  className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                    currentSlotPartId === p.id
                      ? 'bg-[#76967a] text-white'
                      : 'bg-[#e8decb] text-[#5b4a39] hover:bg-[#ddd0b8]'
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Finish Swatch Picker (applies live in 3D!) */}
        <div>
          <div className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wide text-[#7d6b57]">
            {activeStep.label} Material / Color
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {swatches.map((sw) => {
              const selected = assembly.finishes[activeStep.finishChannel] === sw.id;
              return (
                <button
                  key={sw.id}
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setFinish(activeStep.finishChannel, sw.id);
                  }}
                  className={`flex flex-col items-center gap-1 rounded-xl border p-1.5 text-center transition ${
                    selected
                      ? 'border-[#76967a] bg-[#e6efe7] ring-1 ring-[#76967a]'
                      : 'border-[#dfd3be] bg-[#fffcf5] hover:border-[#b9c9ba]'
                  }`}
                  title={`${sw.name} (${sw.materialClass})`}
                >
                  <span
                    className="h-5 w-full rounded-md border border-black/10 shadow-inner"
                    style={{ background: sw.color, opacity: sw.opacity ?? 1 }}
                  />
                  <span className="w-full truncate text-[9px] font-bold text-[#4a3b2c]">{sw.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Save Unique Door + Hardware to Quick-Use Slot (for Doors & Cabinets) */}
        {blueprint.showDoorPresets && (
          <div className="border-t border-[#e5dac6] pt-2.5">
            <div className="mb-1 text-[10px] font-extrabold uppercase tracking-wide text-[#5f7f63]">
              Quick-Use Door Presets
            </div>
            <div className="mb-2 flex gap-1">
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="Name door preset..."
                className="min-w-0 flex-1 rounded-xl border border-[#d8ccb6] bg-[#fffcf5] px-2.5 py-1 text-[11px] font-semibold text-[#4a3b2c] placeholder-[#9b8973] outline-none focus:border-[#76967a]"
              />
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleSavePreset();
                }}
                className="shrink-0 rounded-xl bg-[#76967a] px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-[#648468]"
                title="Save this Door + Glass + Hardware combo to a Quick-Use Slot"
              >
                + Save
              </button>
            </div>

            {doorPresets.length > 0 ? (
              <div className="space-y-1">
                {doorPresets.map((p) => {
                  const armed = activeDoorPresetId === p.id;
                  const dSw = getFinishSwatch(p.doorFinishId);
                  const hSw = getFinishSwatch(p.hardwareFinishId);
                  return (
                    <div
                      key={p.id}
                      className={`flex items-center justify-between gap-1 rounded-xl border px-2 py-1 ${
                        armed
                          ? 'border-[#76967a] bg-[#e6efe7]'
                          : 'border-[#dfd3be] bg-[#fffcf5]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          const st = useInteractiveAssetsStore.getState();
                          st.applyDoorPresetToAsset(item.uid, p.id);
                          st.setActiveDoorPreset(p.id);
                        }}
                        className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-[11px] font-bold text-[#4a3b2c] hover:text-[#46694b]"
                      >
                        <span
                          className="h-3 w-3 shrink-0 rounded-sm border border-black/15"
                          style={{ background: dSw?.color ?? '#ccc' }}
                        />
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/15"
                          style={{ background: hSw?.color ?? '#c9a45b' }}
                        />
                        <span className="truncate">{p.name}</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          useInteractiveAssetsStore.getState().deleteDoorPreset(p.id);
                        }}
                        className="text-[10px] font-bold text-[#8a7661] hover:text-[#c96b59]"
                      >
                        ✕
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-[10px] text-[#7d6b57]">
                Build a custom door + hardware above, then click <b>+ Save</b> to add it to a Quick-Use Slot.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
