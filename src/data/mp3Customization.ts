export type Mp3ShellFinish = 'matte' | 'glossy' | 'brushed_metal' | 'translucent_retro';

export type Mp3HolderStyle =
  | 'pocket'
  | 'wrist_lanyard'
  | 'belt_clip'
  | 'neck_strap'
  | 'armband'
  | 'car_dash_mount';

export type Mp3HolderTexture =
  | 'silicone'
  | 'woven_fabric'
  | 'leather'
  | 'quilted'
  | 'carbon_weave'
  | 'clear_jelly';

export type Mp3CharmId =
  | 'none'
  | 'star'
  | 'leaf'
  | 'heart'
  | 'paw'
  | 'music_note'
  | 'anchor'
  | 'crystal';

export type HeadphoneStyleId =
  | 'cozy_over_ear'
  | 'bluetooth_over_ear'
  | 'retro_on_ear'
  | 'wired_earbuds'
  | 'bluetooth_earbuds'
  | 'cat_ear_bluetooth';

export interface Mp3CustomizationConfig {
  shellColor: string;
  shellFinish: Mp3ShellFinish;
  holderStyle: Mp3HolderStyle;
  holderTexture: Mp3HolderTexture;
  holderColor: string;
  charm: Mp3CharmId;
  headphoneStyle: HeadphoneStyleId;
  headphoneColor: string;
}

export const DEFAULT_MP3_CUSTOMIZATION: Mp3CustomizationConfig = {
  shellColor: '#5c7c66',
  shellFinish: 'matte',
  holderStyle: 'wrist_lanyard',
  holderTexture: 'silicone',
  holderColor: '#e8d8c3',
  charm: 'star',
  headphoneStyle: 'cozy_over_ear',
  headphoneColor: '#5c7c66',
};

export const MP3_SHELL_COLORS: ReadonlyArray<{ hex: string; name: string }> = [
  { hex: '#5c7c66', name: 'Sage Mint' },
  { hex: '#e07a9a', name: 'Sakura Pink' },
  { hex: '#3b82a6', name: 'Sky Glacier' },
  { hex: '#eab308', name: 'Sunshine Gold' },
  { hex: '#c8714e', name: 'Terracotta' },
  { hex: '#7c5cbf', name: 'Lavender Mist' },
  { hex: '#f4ede1', name: 'Cream Pearl' },
  { hex: '#2f3640', name: 'Midnight Slate' },
];

export const MP3_SHELL_FINISHES: ReadonlyArray<{
  id: Mp3ShellFinish;
  label: string;
  roughness: number;
  metalness: number;
  opacity: number;
}> = [
  { id: 'matte', label: 'Soft Matte', roughness: 0.78, metalness: 0.08, opacity: 1 },
  { id: 'glossy', label: 'Ceramic Gloss', roughness: 0.18, metalness: 0.15, opacity: 1 },
  { id: 'brushed_metal', label: 'Brushed Alloy', roughness: 0.32, metalness: 0.82, opacity: 1 },
  { id: 'translucent_retro', label: 'Retro Clear', roughness: 0.22, metalness: 0.1, opacity: 0.72 },
];

export const MP3_HOLDER_STYLES: ReadonlyArray<{
  id: Mp3HolderStyle;
  name: string;
  icon: string;
  perk: string;
}> = [
  { id: 'pocket', name: 'Bare Pocket Slim', icon: '👖', perk: 'Ultra-thin pocket fit' },
  { id: 'wrist_lanyard', name: 'Wrist Lanyard Loop', icon: '🎗️', perk: 'Easy one-hand grab & zero drops' },
  { id: 'belt_clip', name: 'Quick-Draw Belt Clip', icon: '📎', perk: 'Instant snap onto hip or toolbelt' },
  { id: 'neck_strap', name: 'Cozy Neck Lanyard', icon: '📿', perk: 'Hands-free chest carry while building' },
  { id: 'armband', name: 'Sport Runner Armband', icon: '💪', perk: 'Snug sleeve for sprinting & hiking' },
  { id: 'car_dash_mount', name: 'Magnetic Car Cradle', icon: '🧲', perk: 'Quick-snap mount for car aux stereo' },
];

export const MP3_HOLDER_TEXTURES: ReadonlyArray<{
  id: Mp3HolderTexture;
  name: string;
  roughness: number;
  metalness: number;
  opacity: number;
  bumpHint: string;
}> = [
  { id: 'silicone', name: 'Soft Silicone', roughness: 0.82, metalness: 0.02, opacity: 1, bumpHint: 'Grippy bumper' },
  { id: 'woven_fabric', name: 'Woven Canvas', roughness: 0.94, metalness: 0.0, opacity: 1, bumpHint: 'Cozy braided cloth' },
  { id: 'leather', name: 'Stitched Leather', roughness: 0.62, metalness: 0.08, opacity: 1, bumpHint: 'Warm saddle grain' },
  { id: 'quilted', name: 'Quilted Puffer', roughness: 0.86, metalness: 0.04, opacity: 1, bumpHint: 'Plush padded shell' },
  { id: 'carbon_weave', name: 'Carbon Weave', roughness: 0.34, metalness: 0.58, opacity: 1, bumpHint: 'Tech twill finish' },
  { id: 'clear_jelly', name: 'Clear Jelly', roughness: 0.15, metalness: 0.05, opacity: 0.48, bumpHint: 'Translucent Y2K bumper' },
];

export const MP3_CHARMS: ReadonlyArray<{
  id: Mp3CharmId;
  name: string;
  icon: string;
  color: string;
}> = [
  { id: 'none', name: 'No Charm', icon: '—', color: '#94a3b8' },
  { id: 'star', name: 'Golden Star', icon: '⭐', color: '#facc15' },
  { id: 'leaf', name: 'Maple Leaf', icon: '🍃', color: '#4ade80' },
  { id: 'heart', name: 'Cozy Heart', icon: '💖', color: '#fb7185' },
  { id: 'paw', name: 'Forest Paw', icon: '🐾', color: '#d97706' },
  { id: 'music_note', name: 'Melody Note', icon: '🎵', color: '#38bdf8' },
  { id: 'anchor', name: 'Cove Anchor', icon: '⚓', color: '#f59e0b' },
  { id: 'crystal', name: 'Starlight Prism', icon: '💎', color: '#a78bfa' },
];

export const HEADPHONE_STYLES: ReadonlyArray<{
  id: HeadphoneStyleId;
  name: string;
  icon: string;
  wireless: boolean;
  formFactor: 'over_ear' | 'on_ear' | 'in_ear';
  description: string;
}> = [
  {
    id: 'cozy_over_ear',
    name: 'Studio Over-Ear (Wired)',
    icon: '🎧',
    wireless: false,
    formFactor: 'over_ear',
    description: 'Plush over-ear cushions with classic braided aux cord.',
  },
  {
    id: 'bluetooth_over_ear',
    name: 'Bluetooth Over-Ear Pro',
    icon: '📶',
    wireless: true,
    formFactor: 'over_ear',
    description: 'Sleek wireless Bluetooth cans with soft glowing LED ring.',
  },
  {
    id: 'retro_on_ear',
    name: 'Retro Foam On-Ear',
    icon: '📻',
    wireless: false,
    formFactor: 'on_ear',
    description: 'Lightweight 80s steel headband with iconic orange foam pads.',
  },
  {
    id: 'wired_earbuds',
    name: 'Classic Wired Earbuds',
    icon: '🎵',
    wireless: false,
    formFactor: 'in_ear',
    description: 'Compact pocket in-ear buds with crisp white drop cables.',
  },
  {
    id: 'bluetooth_earbuds',
    name: 'Bluetooth In-Ear Buds',
    icon: '✨',
    wireless: true,
    formFactor: 'in_ear',
    description: 'True-wireless Bluetooth earbuds with glowing status stems.',
  },
  {
    id: 'cat_ear_bluetooth',
    name: 'Cat-Ear Bluetooth Cans',
    icon: '🐱',
    wireless: true,
    formFactor: 'over_ear',
    description: 'Playful wireless over-ear headphones with illuminated cat ears!',
  },
];
