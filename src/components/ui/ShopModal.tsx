import React, { useEffect, useMemo, useState } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { useLifeStore, materialPrice, truckSlotsUsed, furnitureName } from '../../store/useLifeStore';
import {
  DELIVERY_FEE,
  ELECTRONICS_COUNTER_POS,
  ELECTRONICS_TYPES,
  FURNITURE_BOX_SLOTS,
  LUMBER_COUNTER_POS,
  MATERIALS,
  MATERIAL_ORDER,
  MATERIAL_SLOTS,
  MaterialId,
  TRUCK_LEVELS,
  TRUCK_LOAD_RANGE,
  furniturePrice,
} from '../../data/interactions';
import { DECOR_PACKS } from '../../data/decorPacks';
import { FurnitureThumbnail } from './FurnitureThumbnail';

type Tab = 'materials' | 'furniture';

const Stepper: React.FC<{ qty: number; onMinus: () => void; onPlus: () => void }> = ({
  qty,
  onMinus,
  onPlus,
}) => (
  <div className="flex items-center gap-1">
    <button
      onClick={onMinus}
      className="w-6 h-6 rounded-lg bg-[#f2e8da] hover:bg-[#e8d9c4] font-black text-[#5c4838] cursor-pointer"
    >
      −
    </button>
    <span className="w-6 text-center text-sm font-black text-[#3c2f2f]">{qty}</span>
    <button
      onClick={onPlus}
      className="w-6 h-6 rounded-lg bg-[#5c7c66] hover:bg-[#4f6d59] font-black text-white cursor-pointer"
    >
      +
    </button>
  </div>
);

/**
 * One shop, three ways to buy:
 *  - delivery:    order online, a truck drops it at your pallet / storage (+10 ⭐ fee)
 *  - lumber:      at the Oak & Beam counter, loaded straight into your pickup (no fee)
 *  - electronics: at Bright Spark Electronics, appliances loaded into your pickup (no fee)
 */
export const ShopModal: React.FC = () => {
  const open = useLifeStore((s) => s.shopOpen);
  const mode = useLifeStore((s) => s.shopMode);
  const shopPrefill = useLifeStore((s) => s.shopPrefill);
  const shopInitialTab = useLifeStore((s) => s.shopInitialTab);
  const setShopOpen = useLifeStore((s) => s.setShopOpen);
  const placeOrder = useLifeStore((s) => s.placeOrder);
  const loadTruck = useLifeStore((s) => s.loadTruck);
  const orders = useLifeStore((s) => s.orders);
  const pallet = useLifeStore((s) => s.pallet);
  const storage = useLifeStore((s) => s.storage);
  const truckLevel = useLifeStore((s) => s.truckLevel);
  useLifeStore((s) => s.truckCargo); // re-render when the rack changes
  useLifeStore((s) => s.truckFurniture);
  const creative = useLifeStore((s) => s.creative);
  const setCreative = useLifeStore((s) => s.setCreative);
  const coins = useGameStore((s) => s.roleplayCoins);
  const setJobsModalOpen = useGameStore((s) => s.setJobsModalOpen);
  const showToast = useGameStore((s) => s.showToast);

  const [tab, setTab] = useState<Tab>('materials');
  const [matCart, setMatCart] = useState<Partial<Record<MaterialId, number>>>({});
  const [furnCart, setFurnCart] = useState<Record<string, number>>({});
  const [, setTick] = useState(0);

  // Store counters open on their own tab; apply optional shortfall prefill & requested tab when opening
  useEffect(() => {
    if (!open) return;
    setTab(
      mode === 'electronics'
        ? 'furniture'
        : mode === 'lumber'
        ? 'materials'
        : shopInitialTab ?? 'materials'
    );
    setMatCart(shopPrefill ? { ...shopPrefill } : {});
    setFurnCart({});
  }, [open, mode, shopPrefill, shopInitialTab]);

  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShopOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearInterval(id);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, setShopOpen]);

  // Furniture catalog: everything in the decor packs (electronics store = appliances only)
  const catalog = useMemo(() => {
    return DECOR_PACKS.map((pack) => ({
      name: pack.name,
      items: pack.items.filter((i) => (mode === 'electronics' ? ELECTRONICS_TYPES.has(i.type) : true)),
    })).filter((g) => g.items.length > 0);
  }, [mode]);

  if (!open) return null;

  const atStore = mode !== 'delivery';
  const showMaterialsTab = mode !== 'electronics';
  const showFurnitureTab = mode !== 'lumber';

  const matSubtotal = MATERIAL_ORDER.reduce((s, id) => s + materialPrice(id) * (matCart[id] ?? 0), 0);
  const furnSubtotal = Object.keys(furnCart).reduce((s, t) => s + furniturePrice(t) * furnCart[t], 0);
  const itemCount =
    MATERIAL_ORDER.reduce((s, id) => s + (matCart[id] ?? 0), 0) + Object.values(furnCart).reduce((a, b) => a + b, 0);
  const fee = !atStore && itemCount > 0 ? DELIVERY_FEE : 0;
  const total = matSubtotal + furnSubtotal + fee;
  const canAfford = creative || coins >= total;

  // Truck capacity (store pick-up)
  const cap = TRUCK_LEVELS[truckLevel].slots;
  const used = truckSlotsUsed();
  const need =
    MATERIAL_ORDER.reduce((s, id) => s + MATERIAL_SLOTS[id] * (matCart[id] ?? 0), 0) +
    Object.values(furnCart).reduce((s, n) => s + FURNITURE_BOX_SLOTS * n, 0);
  const counter = mode === 'electronics' ? ELECTRONICS_COUNTER_POS : LUMBER_COUNTER_POS;
  const truck = useGameStore.getState().vehiclePositions.pickup;
  const truckHere = Math.hypot(truck.x - counter[0], truck.z - counter[2]) <= TRUCK_LOAD_RANGE;
  const fits = used + need <= cap;

  const bumpMat = (id: MaterialId, d: number) =>
    setMatCart((c) => ({ ...c, [id]: Math.max(0, Math.min(40, (c[id] ?? 0) + d)) }));
  const bumpFurn = (type: string, d: number) =>
    setFurnCart((c) => {
      const n = Math.max(0, Math.min(9, (c[type] ?? 0) + d));
      const next = { ...c, [type]: n };
      if (n === 0) delete next[type];
      return next;
    });

  const checkout = () => {
    const r = atStore ? loadTruck(matCart, furnCart) : placeOrder(matCart, furnCart);
    showToast(r.message);
    if (r.ok) {
      setMatCart({});
      setFurnCart({});
    }
  };

  const title =
    mode === 'lumber' ? '🪵 Oak & Beam Lumber Yard' : mode === 'electronics' ? '📺 Bright Spark Electronics' : '🛒 Hearth & Beam Supply Co.';
  const subtitle = atStore
    ? 'Buy here and we load it right into your pickup — no delivery fee!'
    : 'Order online — a delivery truck drops it at your house.';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#3c2f2f]/35 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setShopOpen(false);
      }}
    >
      <div className="hb-pop w-[680px] max-w-[96vw] max-h-[92vh] overflow-y-auto bg-[#fffaf2] border border-[#e5d5c0] rounded-3xl shadow-2xl p-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-3">
          <div>
            <div className="text-xl font-black text-[#3c2f2f]">{title}</div>
            <div className="text-xs font-semibold text-[#7c6655]">{subtitle}</div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-extrabold text-[#3c2f2f] bg-[#fff1cc] border border-[#f0d48a] rounded-xl px-2.5 py-1">
              {creative ? '∞' : coins} ⭐
            </span>
            <button
              onClick={() => setShopOpen(false)}
              className="w-8 h-8 rounded-full bg-[#f2e8da] hover:bg-[#e8d9c4] text-[#5c4838] font-black cursor-pointer"
              title="Close (Esc)"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Tabs */}
        {showMaterialsTab && showFurnitureTab && (
          <div className="flex gap-1 bg-[#f3eadc] rounded-2xl p-1 mb-3 w-max">
            {(
              [
                ['materials', '🧱 Building Materials'],
                ['furniture', '🛋️ Furniture & Appliances'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`px-3.5 py-1 rounded-xl text-xs font-extrabold cursor-pointer transition ${
                  tab === id ? 'bg-[#c8714e] text-white shadow-xs' : 'text-[#5c4838] hover:bg-[#e8dac6]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {/* Materials */}
        {tab === 'materials' && showMaterialsTab && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {MATERIAL_ORDER.map((id) => {
                const m = MATERIALS[id];
                return (
                  <div key={id} className="flex items-center gap-2.5 bg-white border border-[#efe3d2] rounded-2xl p-2.5">
                    <div className="w-11 h-11 shrink-0 rounded-xl bg-[#f6efe5] flex items-center justify-center text-2xl">{m.icon}</div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline justify-between gap-1">
                        <span className="text-sm font-extrabold text-[#3c2f2f] truncate">{m.name}</span>
                        <span className="text-xs font-extrabold text-[#a5532f] whitespace-nowrap">{materialPrice(id)} ⭐</span>
                      </div>
                      <div className="text-[10.5px] leading-snug text-[#7c6655] font-semibold">{m.description}</div>
                      <div className="flex items-center justify-between mt-1">
                        <span className="text-[10px] font-bold text-[#a38b78]">
                          On pallet: {pallet[id] ?? 0}
                          {atStore ? ` · ${MATERIAL_SLOTS[id]} rack slot${MATERIAL_SLOTS[id] > 1 ? 's' : ''}` : ''}
                        </span>
                        <Stepper qty={matCart[id] ?? 0} onMinus={() => bumpMat(id, -1)} onPlus={() => bumpMat(id, 1)} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-3 text-[11px] font-semibold text-[#5c4838] bg-[#eef5ee] border border-[#d4e5d4] rounded-xl px-3 py-2">
              💡 <strong>Builder&apos;s math:</strong> one bundle of 2×4s and one insulation roll do a whole wall. A wall needs
              one drywall sheet for every 4 feet — a 12-foot wall needs 3 sheets!
            </div>
          </>
        )}

        {/* Furniture & appliances */}
        {tab === 'furniture' && showFurnitureTab && (
          <div className="flex flex-col gap-3">
            {catalog.map((group) => (
              <div key={group.name}>
                <div className="text-[11px] font-black uppercase tracking-wide text-[#a38b78] mb-1">{group.name}</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {group.items.map((item) => (
                    <div key={item.type} className="flex items-center gap-2.5 bg-white border border-[#efe3d2] rounded-xl px-2 py-1.5">
                      <FurnitureThumbnail type={item.type} color={item.defaultColor} size={38} />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-extrabold text-[#3c2f2f] truncate">{item.label}</div>
                        <div className="text-[10px] font-bold text-[#a38b78]">
                          {furniturePrice(item.type)} ⭐ · Owned: {storage[item.type] ?? 0}
                        </div>
                      </div>
                      <Stepper qty={furnCart[item.type] ?? 0} onMinus={() => bumpFurn(item.type, -1)} onPlus={() => bumpFurn(item.type, 1)} />
                    </div>
                  ))}
                </div>
              </div>
            ))}
            <div className="text-[11px] font-semibold text-[#5c4838] bg-[#eef5ee] border border-[#d4e5d4] rounded-xl px-3 py-2">
              💡 Furniture you buy goes into <strong>storage</strong>. Place it from the <strong>Decorate</strong> tab in Build
              mode. Removing a piece puts it back in storage, so you never lose it.
            </div>
          </div>
        )}

        {/* Checkout */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 bg-[#f6efe5] rounded-2xl p-3">
          <div className="text-xs font-bold text-[#5c4838] leading-relaxed">
            <div>
              Items: <strong>{matSubtotal + furnSubtotal} ⭐</strong>
            </div>
            {atStore ? (
              <div>
                🛻 Truck rack: <strong>{used + need}/{cap}</strong> slots{' '}
                <span className="text-[#a38b78]">({TRUCK_LEVELS[truckLevel].name})</span>
              </div>
            ) : (
              <div>
                🚚 Delivery: <strong>{fee} ⭐</strong> <span className="text-[#a38b78]">(arrives in about 20 sec)</span>
              </div>
            )}
            <div className="text-sm text-[#3c2f2f]">
              Total: <strong>{total} ⭐</strong>
            </div>
          </div>
          <div className="flex flex-col items-end gap-1">
            <button
              onClick={checkout}
              disabled={itemCount === 0 || !canAfford || (atStore && (!truckHere || !fits))}
              className="bg-[#c8714e] hover:bg-[#b5633f] disabled:bg-[#d9cbbb] disabled:cursor-not-allowed text-white text-sm font-extrabold rounded-2xl px-5 py-2.5 cursor-pointer shadow-md transition active:scale-95"
            >
              {atStore ? 'Buy & Load My Truck' : 'Buy & Schedule Delivery'}
            </button>
            {atStore && !truckHere && (
              <span className="text-[11px] font-extrabold text-[#a5532f]">🛻 Park your pickup by the counter first</span>
            )}
            {atStore && truckHere && !fits && itemCount > 0 && (
              <span className="text-[11px] font-extrabold text-[#a5532f]">Too much for your rack — upgrade it at the lumber counter</span>
            )}
            {!canAfford && itemCount > 0 && (
              <button
                onClick={() => {
                  setShopOpen(false);
                  setJobsModalOpen(true);
                }}
                className="text-[11px] font-extrabold text-[#a5532f] underline cursor-pointer"
              >
                Not enough stars — do a Job to earn more ⭐
              </button>
            )}
          </div>
        </div>

        {!atStore && (
          <div className="mt-2 flex items-center gap-2 text-[11px] font-semibold text-[#7c6655] bg-white border border-dashed border-[#e5d5c0] rounded-xl px-3 py-2">
            🛻 <span>
              <strong>Save the delivery fee:</strong> add <strong>East St &amp; Lumber</strong> to your town, drive the pickup to
              the lumber yard or the electronics store, and haul it home yourself!
            </span>
          </div>
        )}

        {/* Incoming trucks */}
        {orders.length > 0 && (
          <div className="mt-3">
            <div className="text-xs font-extrabold text-[#3c2f2f] mb-1">🚚 On the way</div>
            <div className="flex flex-col gap-1">
              {orders.map((o) => {
                const secs = Math.max(0, Math.ceil((o.eta - Date.now()) / 1000));
                const list = [
                  ...(Object.keys(o.items) as MaterialId[])
                    .filter((k) => (o.items[k] ?? 0) > 0)
                    .map((k) => `${o.items[k]}× ${MATERIALS[k].name}`),
                  ...Object.keys(o.furniture ?? {}).map((t) => `${o.furniture![t]}× ${furnitureName(t)}`),
                ].join(', ');
                return (
                  <div key={o.id} className="flex justify-between gap-2 text-[11px] font-semibold text-[#5c4838] bg-white rounded-xl px-3 py-1.5 border border-[#efe3d2]">
                    <span className="truncate">{list}</span>
                    <span className="font-extrabold whitespace-nowrap">
                      {o.status === 'arriving' ? 'Unloading now!' : secs > 0 ? `${secs}s` : 'Pulling up…'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <label className="mt-3 flex items-center gap-2 text-[11px] font-bold text-[#7c6655] cursor-pointer select-none">
          <input type="checkbox" checked={creative} onChange={(e) => setCreative(e.target.checked)} />
          Creative mode — free materials &amp; furniture, classic one-click building (great for just designing)
        </label>
      </div>
    </div>
  );
};
