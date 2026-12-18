export type MusicEraId = 'vinyl' | 'walkman' | 'cd_player' | 'mp3_player' | 'smartphone';

export type PhoneMusicAppId = 'streamleaf' | 'creekfm' | 'cozycast' | 'hearthpod_app';

export interface MusicEraDef {
  id: MusicEraId;
  order: number;
  name: string;
  shortName: string;
  icon: string;
  mediaLabel: string;
  mediaIcon: string;
  /** Portable devices can be used on foot with headphones; Vinyl is home/cozy room listening */
  portable: boolean;
  /** Supports Car Stereo Aux / CD / Bluetooth */
  carCompatible: boolean;
  /** Supports HearthSync PC USB transfer & custom .mp3s */
  supportsCustomMp3: boolean;
  /** Supports the 3D In-Hands MP3 Customizer */
  supportsCustomizer: boolean;
  workShiftsRequired: number;
  unlockCostStars: number;
  /** Audio warmth profile label */
  audioProfileLabel: string;
  /** Low-pass cutoff & bass shelf for authentic era sound character */
  eqLowDb: number;
  eqHighHz: number;
  shellGradient: string;
  screenBg: string;
  accentHex: string;
  description: string;
}

export const MUSIC_ERA_ORDER: readonly MusicEraId[] = [
  'vinyl',
  'walkman',
  'cd_player',
  'mp3_player',
  'smartphone',
];

export const MUSIC_ERAS: Record<MusicEraId, MusicEraDef> = {
  vinyl: {
    id: 'vinyl',
    order: 1,
    name: 'Cozy Vinyl Turntable',
    shortName: 'Vinyl',
    icon: '📀',
    mediaLabel: 'Vinyl Records',
    mediaIcon: '💿',
    portable: false,
    carCompatible: false,
    supportsCustomMp3: false,
    supportsCustomizer: false,
    workShiftsRequired: 0,
    unlockCostStars: 0,
    audioProfileLabel: 'Warm Analog Vinyl',
    eqLowDb: 4.0,
    eqHighHz: 6800,
    shellGradient: 'from-[#8c5a3c] to-[#5e3a24]',
    screenBg: '#2b1e16',
    accentHex: '#d97706',
    description: 'Start your music journey with a classic wooden turntable! Collect Vinyl Records as you work.',
  },
  walkman: {
    id: 'walkman',
    order: 2,
    name: 'Pocket Walkman Cassette',
    shortName: 'Walkman',
    icon: '📼',
    mediaLabel: 'Cassette Tapes',
    mediaIcon: '📼',
    portable: true,
    carCompatible: false,
    supportsCustomMp3: false,
    supportsCustomizer: false,
    workShiftsRequired: 1,
    unlockCostStars: 40,
    audioProfileLabel: 'Retro Cassette Tape',
    eqLowDb: 3.2,
    eqHighHz: 8500,
    shellGradient: 'from-[#334155] to-[#1e293b]',
    screenBg: '#1c2530',
    accentHex: '#f97316',
    description: 'Take your music on the go! Pop in Cassette Tapes and listen through your headphones anywhere.',
  },
  cd_player: {
    id: 'cd_player',
    order: 3,
    name: 'Portable Discman CD Player',
    shortName: 'CD Player',
    icon: '💿',
    mediaLabel: 'Compact Discs',
    mediaIcon: '💿',
    portable: true,
    carCompatible: true,
    supportsCustomMp3: false,
    supportsCustomizer: false,
    workShiftsRequired: 2,
    unlockCostStars: 75,
    audioProfileLabel: 'Crisp 16-Bit Digital CD',
    eqLowDb: 1.8,
    eqHighHz: 15500,
    shellGradient: 'from-[#cbd5e1] to-[#94a3b8]',
    screenBg: '#1b2832',
    accentHex: '#0ea5e9',
    description: 'Crystal-clear digital audio with Anti-Skip protection — works on foot and in your Car CD Deck!',
  },
  mp3_player: {
    id: 'mp3_player',
    order: 4,
    name: 'HearthPod Pocket MP3',
    shortName: 'MP3 Player',
    icon: '🎧',
    mediaLabel: 'Synced MP3s (64 MB)',
    mediaIcon: '🎵',
    portable: true,
    carCompatible: true,
    supportsCustomMp3: true,
    supportsCustomizer: true,
    workShiftsRequired: 3,
    unlockCostStars: 120,
    audioProfileLabel: 'Hi-Def Pocket Stereo',
    eqLowDb: 2.5,
    eqHighHz: 18000,
    shellGradient: 'from-[#f7efe2] to-[#eadcc8]',
    screenBg: '#1f2c27',
    accentHex: '#5c7c66',
    description: 'Plug into HearthSync PC via USB, edit Artist/Title tags, add custom .mp3s & customize charms/holders!',
  },
  smartphone: {
    id: 'smartphone',
    order: 5,
    name: 'HearthPhone Music Hub',
    shortName: 'Phone Apps',
    icon: '📱',
    mediaLabel: 'Cloud & Music Apps',
    mediaIcon: '☁️',
    portable: true,
    carCompatible: true,
    supportsCustomMp3: true,
    supportsCustomizer: true,
    workShiftsRequired: 5,
    unlockCostStars: 180,
    audioProfileLabel: 'Spatial Hi-Fi Lossless',
    eqLowDb: 3.0,
    eqHighHz: 20000,
    shellGradient: 'from-[#1e293b] to-[#0f172a]',
    screenBg: '#0b1120',
    accentHex: '#a855f7',
    description: 'The ultimate modern music phone! Switch between StreamLeaf, CreekFM Radio, CozyCast & HearthPod.',
  },
};

export interface PhoneMusicAppDef {
  id: PhoneMusicAppId;
  name: string;
  icon: string;
  color: string;
  tagline: string;
  perk: string;
}

export const PHONE_MUSIC_APPS: readonly PhoneMusicAppDef[] = [
  {
    id: 'streamleaf',
    name: 'StreamLeaf',
    icon: '🍃',
    color: '#16a34a',
    tagline: 'Instant Cloud Streaming',
    perk: 'Stream ANY unlocked song or backend MP3 immediately — no 64 MB limit!',
  },
  {
    id: 'creekfm',
    name: 'CreekFM Radio',
    icon: '📻',
    color: '#ea580c',
    tagline: 'Live Valley Radio Stations',
    perk: 'One-tap curated biome stations: Maple Lo-Fi, Harbor Folk, Alpine Chill & Night Drive.',
  },
  {
    id: 'cozycast',
    name: 'CozyCast EQ',
    icon: '🎛️',
    color: '#7c3aed',
    tagline: 'Studio Sound & EQ Modes',
    perk: 'Switch between Warm Vinyl Sim, Bass Boost, and Spatial Concert Hall audio!',
  },
  {
    id: 'hearthpod_app',
    name: 'HearthPod Sync',
    icon: '🎧',
    color: '#0284c7',
    tagline: 'Local Files & CarPlay',
    perk: 'Direct access to your custom synced MP3s, PC studio & In-Hands Customizer.',
  },
];

export interface RadioStationDef {
  id: string;
  name: string;
  freq: string;
  icon: string;
  trackId: string;
}

export const CREEK_FM_STATIONS: readonly RadioStationDef[] = [
  { id: 'fm-maple', name: 'Maple Morning FM', freq: '94.5', icon: '🏡', trackId: 'synth-maple-morning' },
  { id: 'fm-work', name: 'Workshop Groove', freq: '98.1', icon: '🔨', trackId: 'synth-hearth-groove' },
  { id: 'fm-cove', name: 'Pirate Cove Breeze', freq: '101.7', icon: '🏴‍☠️', trackId: 'synth-cove-shanty' },
  { id: 'fm-meadow', name: 'Sunlit Meadow Waltz', freq: '104.3', icon: '🌾', trackId: 'synth-meadow-waltz' },
  { id: 'fm-stars', name: 'Frostpine Starlight', freq: '106.9', icon: '🔭', trackId: 'synth-frostpine-stars' },
  { id: 'fm-night', name: 'Night Drive Lo-Fi', freq: '108.5', icon: '🌙', trackId: 'synth-night-drive' },
];
