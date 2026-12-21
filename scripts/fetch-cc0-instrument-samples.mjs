/**
 * Downloads curated CC0-1.0 studio acoustic instrument samples from:
 *   - Versilian Studios Chamber Orchestra 2 Community Edition (sgossner/VSCO-2-CE)
 *   - Versilian Community Sample Library (sgossner/VCSL)
 *
 * Trims leading silence & transcodes each WAV to compact 128kbps MP3 via ffmpeg into:
 *   public/audio/instruments/<voice>/<id>.mp3
 * and emits src/data/assets/instrumentSampleManifest.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import os from 'node:os';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const OUT_ROOT = path.join(REPO_ROOT, 'public', 'audio', 'instruments');
const MANIFEST_PATH = path.join(REPO_ROOT, 'src', 'data', 'assets', 'instrumentSampleManifest.ts');
const TMP_DIR = path.join(os.tmpdir(), 'hb_cc0_samples');
fs.mkdirSync(OUT_ROOT, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

const NOTE_TO_SEMI = {
  C: 0, 'C#': 1, Db: 1,
  D: 2, 'D#': 3, Eb: 3,
  E: 4,
  F: 5, 'F#': 6, Gb: 6,
  G: 7, 'G#': 8, Ab: 8,
  A: 9, 'A#': 10, Bb: 10,
  B: 11,
};

function parseMidiFromFilename(filePath) {
  const base = path.basename(filePath, '.wav');
  // Match tokens like C4, A#3, Bb2, F#5 separated by _, -, or spaces
  const m = base.match(/(?:^|[_\-\s])([A-G][#b]?)(-?\d)(?:$|[_\-\s.])/);
  if (!m) return null;
  const semi = NOTE_TO_SEMI[m[1]];
  if (semi === undefined) return null;
  const oct = parseInt(m[2], 10);
  return (oct + 1) * 12 + semi;
}

async function fetchTree(repo) {
  const res = await fetch(`https://api.github.com/repos/${repo}/git/trees/master?recursive=1`, {
    headers: { 'User-Agent': 'hearth-and-beam-audio-fetcher' },
  });
  if (!res.ok) throw new Error(`GitHub tree fetch failed for ${repo}: ${res.status}`);
  const data = await res.json();
  return data.tree.filter((n) => n.type === 'blob' && n.path.toLowerCase().endsWith('.wav')).map((n) => n.path);
}

function pickNearest(candidates, targetMidis) {
  const parsed = candidates
    .map((p) => ({ path: p, midi: parseMidiFromFilename(p) }))
    .filter((x) => x.midi !== null);

  const chosen = [];
  const usedMidi = new Set();
  for (const target of targetMidis) {
    let best = null;
    let bestDist = 999;
    for (const c of parsed) {
      if (usedMidi.has(c.midi)) continue;
      const d = Math.abs(c.midi - target);
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    if (best) {
      usedMidi.add(best.midi);
      chosen.push(best);
    }
  }
  return chosen.sort((a, b) => a.midi - b.midi);
}

async function downloadAndTranscode(repo, remotePath, outMp3, maxSec = 3.2) {
  const rawUrl = `https://raw.githubusercontent.com/${repo}/master/${remotePath
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`;
  const res = await fetch(rawUrl, { headers: { 'User-Agent': 'hearth-and-beam-audio-fetcher' } });
  if (!res.ok) throw new Error(`Download failed (${res.status}): ${rawUrl}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const tmpWav = path.join(TMP_DIR, `tmp_${Date.now()}_${Math.random().toString(36).slice(2)}.wav`);
  fs.writeFileSync(tmpWav, buf);
  fs.mkdirSync(path.dirname(outMp3), { recursive: true });
  try {
    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-i', tmpWav,
        '-t', String(maxSec),
        '-af', 'silenceremove=start_periods=1:start_silence=0.01:start_threshold=-45dB,loudnorm=I=-16:TP=-1.5:LRA=11',
        '-ac', '1',
        '-ar', '44100',
        '-b:a', '128k',
        outMp3,
      ],
      { stdio: 'ignore' }
    );
  } finally {
    fs.rmSync(tmpWav, { force: true });
  }
}

async function main() {
  console.log('Fetching CC0-1.0 trees from sgossner/VSCO-2-CE and sgossner/VCSL...');
  const [vsco, vcsl] = await Promise.all([
    fetchTree('sgossner/VSCO-2-CE'),
    fetchTree('sgossner/VCSL'),
  ]);

  const melodicPlans = [
    {
      voice: 'piano_grand',
      repo: 'sgossner/VCSL',
      files: vcsl.filter((p) => p.includes('Grand Piano, Steinway B/NoSus/') && p.includes('vl2_rr1')),
      targets: [48, 55, 60, 67, 72, 79],
      maxSec: 3.4,
    },
    {
      voice: 'piano_upright',
      repo: 'sgossner/VSCO-2-CE',
      files: vsco.filter((p) => p.startsWith('Keys/Upright Nr1/') && p.includes('_f_RR1')),
      targets: [48, 55, 60, 67, 72, 79],
      maxSec: 3.0,
    },
    {
      voice: 'guitar_acoustic',
      repo: 'sgossner/VCSL',
      files: vcsl.filter((p) => p.includes('Composite Chordophones/Strumstick/') && !p.toLowerCase().includes('rel')),
      targets: [48, 55, 60, 67, 72],
      maxSec: 2.8,
    },
    {
      voice: 'violin',
      repo: 'sgossner/VSCO-2-CE',
      files: vsco.filter((p) => p.startsWith('Strings/Solo Violin/Arco Vib/') && p.includes('_f')),
      targets: [57, 64, 69, 76],
      maxSec: 2.4,
    },
    {
      voice: 'harp',
      repo: 'sgossner/VSCO-2-CE',
      files: vsco.filter((p) => p.startsWith('Strings/Harp/') && p.includes('_mf')),
      targets: [48, 55, 60, 67, 72, 79],
      maxSec: 3.2,
    },
    {
      voice: 'trumpet',
      repo: 'sgossner/VSCO-2-CE',
      files: vsco.filter(
        (p) =>
          p.startsWith('Brass/Trumpet/') &&
          !p.toLowerCase().includes('mute') &&
          !p.toLowerCase().includes('harmon') &&
          !p.toLowerCase().includes('stacc') &&
          (p.includes('sus') || p.includes('vib') || p.includes('v2') || p.includes('v1'))
      ),
      targets: [58, 65, 70, 77],
      maxSec: 2.2,
    },
    {
      voice: 'french_horn',
      repo: 'sgossner/VSCO-2-CE',
      files: vsco.filter(
        (p) =>
          p.startsWith('Brass/F Horn/') &&
          !p.toLowerCase().includes('mute') &&
          !p.toLowerCase().includes('stacc')
      ),
      targets: [48, 55, 60, 67],
      maxSec: 2.4,
    },
    {
      voice: 'flute',
      repo: 'sgossner/VSCO-2-CE',
      files: vsco.filter((p) => p.startsWith('Woodwinds/Flute/expvib/') && p.includes('_v1_1')),
      targets: [60, 67, 72, 79, 84],
      maxSec: 2.2,
    },
    {
      voice: 'saxophone',
      repo: 'sgossner/VCSL',
      files: vcsl.filter(
        (p) => p.includes('Aerophones/Reed Aerophones/Tenor Saxophone/') && p.includes('vl2_rr1')
      ),
      targets: [46, 53, 58, 65, 70],
      maxSec: 2.2,
    },
    {
      voice: 'marimba',
      repo: 'sgossner/VSCO-2-CE',
      files: vsco.filter((p) => p.startsWith('Percussion/Marimba/')),
      targets: [48, 55, 60, 67, 72, 79],
      maxSec: 2.0,
    },
  ];

  const melodicManifest = {};

  for (const plan of melodicPlans) {
    const picked = pickNearest(plan.files, plan.targets);
    console.log(`[${plan.voice}] Found ${plan.files.length} candidates -> selected ${picked.length} anchors`);
    melodicManifest[plan.voice] = [];
    for (const item of picked) {
      const relOut = `/audio/instruments/${plan.voice}/m${item.midi}.mp3`;
      const absOut = path.join(REPO_ROOT, 'public', relOut.slice(1));
      await downloadAndTranscode(plan.repo, item.path, absOut, plan.maxSec);
      melodicManifest[plan.voice].push({ midi: item.midi, url: relOut });
    }
  }

  // Drum kit pads (all 10 pads from VCSL / VSCO-2-CE CC0)
  const drumPickers = [
    { id: 'kick', repo: 'sgossner/VCSL', match: (p) => p.includes('Bass Drum 1/BDrumNew_hit_v2_rr1') },
    { id: 'snare', repo: 'sgossner/VCSL', match: (p) => p.includes('Snare Drum, Modern 1/Snare2_HitSN_v5_rr1') || p.includes('Snare Drum, Modern 1/Snare2_HitNS_v2_rr1') },
    { id: 'rimshot', repo: 'sgossner/VSCO-2-CE', match: (p) => p.includes('Percussion/Snare2-taps_v3_rr1') },
    { id: 'tom_high', repo: 'sgossner/VCSL', match: (p) => p.includes('Tom 1/Mallet/TomH_HitM_v2_rr1') },
    { id: 'tom_floor', repo: 'sgossner/VCSL', match: (p) => p.includes('Tom 2/Mallet/TomL_HitM_v2_rr1') },
    { id: 'hihat_closed', repo: 'sgossner/VCSL', match: (p) => p.includes('Hi-Hat Cymbal/HiHat_Close_rr1') },
    { id: 'hihat_open', repo: 'sgossner/VCSL', match: (p) => p.includes('Hi-Hat Cymbal/HiHat_Open') },
    { id: 'crash', repo: 'sgossner/VCSL', match: (p) => p.includes('Clash Cymbals 1/cymbal_crash1_ff2') },
    { id: 'ride', repo: 'sgossner/VCSL', match: (p) => p.includes('Suspended Cymbal 1/') && p.toLowerCase().includes('hit') },
    { id: 'cowbell', repo: 'sgossner/VCSL', match: (p) => p.includes('Cowbells/Cowbell1_Hit_v2_rr1') },
  ];

  const drumManifest = {};
  for (const d of drumPickers) {
    const pool = d.repo === 'sgossner/VCSL' ? vcsl : vsco;
    const hit = pool.find(d.match);
    if (!hit) {
      console.warn(`[drum:${d.id}] No match found, will use synth fallback`);
      continue;
    }
    const relOut = `/audio/instruments/drum_kit/${d.id}.mp3`;
    const absOut = path.join(REPO_ROOT, 'public', relOut.slice(1));
    await downloadAndTranscode(d.repo, hit, absOut, 2.0);
    drumManifest[d.id] = relOut;
    console.log(`[drum:${d.id}] -> ${relOut} (from ${hit})`);
  }

  const ts = `/**
 * Auto-generated manifest of CC0-1.0 studio acoustic instrument samples
 * sourced from Versilian Studios VSCO-2-CE & VCSL (public/audio/instruments/).
 */
export interface SampleAnchor {
  midi: number;
  url: string;
}

export const MELODIC_SAMPLE_MANIFEST: Record<string, readonly SampleAnchor[]> = ${JSON.stringify(
    melodicManifest,
    null,
    2
  )};

export const DRUM_SAMPLE_MANIFEST: Record<string, string> = ${JSON.stringify(
    drumManifest,
    null,
    2
  )};
`;

  fs.writeFileSync(MANIFEST_PATH, ts, 'utf8');
  console.log(`Wrote manifest to ${MANIFEST_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
