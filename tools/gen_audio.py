"""Génère audio/*.mp3 + audio/index.json à partir de keys.json.
Moteur par défaut : edge-tts (voix neuronales Microsoft, gratuites).
--espeak : voix de secours hors ligne (tests locaux uniquement)."""
import asyncio, hashlib, json, os, subprocess, sys, time
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VOICES = {'n': 'fr-FR-DeniseNeural', 'f': 'sq-AL-AnilaNeural', 'm': 'sq-AL-IlirNeural'}
RATE = {'n': '+0%', 'f': '-8%', 'm': '-8%'}
def fname(k): return hashlib.sha1(k.encode()).hexdigest()[:12] + '.mp3'
async def edge(k, out):
    import edge_tts
    v, t = k.split('|', 1)
    for i in range(5):
        try:
            await edge_tts.Communicate(t, VOICES[v], rate=RATE[v]).save(out)
            if os.path.getsize(out) > 500: return
        except Exception as e:
            print('retry', k, e, file=sys.stderr)
        time.sleep(2 + 2 * i)
    raise SystemExit('échec TTS: ' + k)
def espeak(k, out):
    v, t = k.split('|', 1)
    voice = {'n': 'fr+f3', 'f': 'sq+f3', 'm': 'sq+m3'}[v]
    subprocess.run(['espeak-ng', '-v', voice, '-s', '140', '-w', '/tmp/x.wav', t], check=True, capture_output=True)
    subprocess.run(['ffmpeg', '-nostdin', '-loglevel', 'error', '-y', '-i', '/tmp/x.wav', '-ac', '1', '-b:a', '48k', out], check=True)
async def main():
    keys = json.load(open(os.path.join(ROOT, 'keys.json')))
    os.makedirs(os.path.join(ROOT, 'audio'), exist_ok=True)
    idx = {}
    for k in keys:
        f = fname(k); out = os.path.join(ROOT, 'audio', f); idx[k] = f
        if os.path.exists(out) and '--force' not in sys.argv: continue
        if '--espeak' in sys.argv: espeak(k, out)
        else: await edge(k, out)
    json.dump(idx, open(os.path.join(ROOT, 'audio', 'index.json'), 'w'), ensure_ascii=False)
    print(len(idx), 'fichiers audio')
asyncio.run(main())
