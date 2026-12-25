"""Records every downtown line with Kokoro (Apache-2.0), on this computer. Nothing is sent anywhere.
  node scripts/voices/lines.mjs
  .work/voices/venv/Scripts/python scripts/voices/record.py            # only lines without a recording
Model files (kokoro-v1.0.onnx, voices-v1.0.bin) sit in .work/voices. Writes public/audio/voices/*.mp3 and src/data/voiceLines.json."""
import json, os
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro
W, OUT, MAN = '.work/voices', 'public/audio/voices', 'src/data/voiceLines.json'
# One voice each: a blend of two, and how fast they talk.
CAST = {
    'rosa': ('af_heart', 'af_heart', 1.04), 'sol': ('am_michael', 'am_puck', 1.0), 'basil': ('am_puck', 'am_fenrir', 1.06), 'wren': ('bf_emma', 'bf_isabella', 1.0), 'juniper': ('af_bella', 'af_heart', .98), 'quill': ('bm_george', 'bm_fable', .98),
    'marlo': ('am_fenrir', 'am_eric', 1.04), 'ash': ('af_sarah', 'af_kore', 1.05), 'teddy': ('am_michael', 'am_echo', .95), 'noor': ('af_nicole', 'af_kore', 1.0), 'pip': ('am_puck', 'am_liam', 1.1), 'olive': ('bf_emma', 'af_heart', .95), 'finn': ('am_liam', 'am_michael', 1.04), 'sunny': ('af_bella', 'af_nova', 1.02), 'moss': ('am_fenrir', 'am_onyx', .96),
    'artie': ('bm_fable', 'am_michael', .95), 'tessa': ('af_kore', 'af_aoede', 1.04), 'mom': ('af_heart', 'af_sarah', .97), 'marco': ('am_fenrir', 'am_puck', 1.03), 'denise': ('af_aoede', 'af_bella', 1.0), 'bram': ('am_onyx', 'bm_george', .95), 'kendra': ('af_kore', 'af_bella', 1.04), 'omar': ('am_echo', 'am_michael', .98)}
PACE = {'excited': 1.06, 'laughing': 1.04, 'surprised': 1.03, 'sad': .92, 'sleepy': .9, 'thinking': .95, 'scared': 1.02, 'love': .97}
SWAP = {('f', 'm'): {'af_heart': 'am_michael', 'af_sarah': 'am_echo', 'af_kore': 'am_liam', 'af_nicole': 'am_echo', 'af_bella': 'am_puck', 'af_nova': 'am_eric', 'bf_emma': 'bm_george', 'bf_isabella': 'bm_fable', 'af_aoede': 'am_eric'}, ('m', 'f'): {'am_michael': 'af_heart', 'am_puck': 'af_bella', 'am_fenrir': 'af_kore', 'am_eric': 'af_nova', 'am_echo': 'af_sarah', 'am_liam': 'af_aoede', 'am_onyx': 'af_nicole', 'bm_george': 'bf_emma', 'bm_fable': 'bf_isabella'}}
lines = json.load(open(f'{W}/lines.json', encoding='utf8')); os.makedirs(OUT, exist_ok=True); man = json.load(open(MAN)) if os.path.exists(MAN) else {}
k = Kokoro(f'{W}/kokoro-v1.0.onnx', f'{W}/voices-v1.0.bin'); live = {q['key'] for q in lines}; made = 0
for q in lines:
    f = f"{OUT}/{q['key']}.mp3"
    if q['key'] in man and os.path.exists(f): continue
    a, b, pace = CAST[q['npc']]
    want = None if q['female'] is None else 'f' if q['female'] else 'm'  # the voice goes with the face
    if want: a, b = [SWAP[(v[1], want)][v] if v[1] != want else v for v in (a, b)]
    style = k.get_voice_style(a) * .6 + k.get_voice_style(b) * .4
    s, r = k.create(q['text'], voice=style, speed=pace * PACE.get(q['feeling'], 1), lang='en-gb' if a[0] == 'b' else 'en-us')
    on = np.where(np.abs(s) > .012)[0]; s = s[max(0, on[0] - int(.012 * r)):on[-1] + int(.12 * r)]; s = s * min(3, .11 / np.sqrt((s[np.abs(s) > .01] ** 2).mean())); s = np.clip(s, -.98, .98)
    sf.write(f, s.astype(np.float32), r, format='MP3', subtype='MPEG_LAYER_III', compression_level=.6)
    # How loud each 1/25 s is, 0 to 9: the mouth opens with it.
    n = r // 25; e = np.array([np.sqrt((s[i:i + n] ** 2).mean()) for i in range(0, len(s), n)]); e = np.clip(np.round(9 * np.minimum(1, e / np.percentile(e, 92)) ** .7), 0, 9).astype(int)
    man[q['key']] = [round(len(s) / r, 2), ''.join(map(str, e))]; made += 1
    if made % 40 == 0: json.dump(man, open(MAN, 'w'))
for old in set(man) - live: man.pop(old); p = f'{OUT}/{old}.mp3'; os.path.exists(p) and os.remove(p)
json.dump(dict(sorted(man.items())), open(MAN, 'w'), separators=(',', ':')); print('recorded', made, 'in all', len(man), round(sum(v[0] for v in man.values())), 's', round(sum(os.path.getsize(f'{OUT}/{x}.mp3') for x in man) / 1e6, 1), 'MB')
