/** `?downtown`: the playable downtown demo (empty lot, town, NPCs, missions). Read once at startup. */
function readFlag(): boolean {
  if (typeof window === 'undefined' || !window.location) return false;
  return new URLSearchParams(window.location.search).has('downtown');
}
export const DOWNTOWN_ACTIVE = readFlag();
/** `?downtown&fresh=1` starts the demo over. Read once: the boot code drops it from the URL. */
export const DOWNTOWN_FRESH =
  DOWNTOWN_ACTIVE && new URLSearchParams(window.location.search).get('fresh') === '1';
/** How far the player may walk in the demo (the main town clamps to TOWN_LAYOUT.WORLD_BOUNDS instead). */
export const DOWNTOWN_BOUNDS = { minX: 40, maxX: 400, minZ: -100, maxZ: 230 } as const;
