/**
 * Test-bot URL flags (read once at load). `?bot=1` installs window.__bot (see components/canvas/BotDriver.tsx);
 * `?botgfx=low` is the low-graphics bot mode: FAST graphics preset, no shadow maps, half-resolution canvas.
 * Used for movement/fit scenarios where pixels are not the thing being tested.
 */
const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
export const BOT_ACTIVE = params.has('bot');
export const BOT_LOW_GFX = BOT_ACTIVE && params.get('botgfx') === 'low';
