"""Temporary benchmark fixture. Only the fixed public sample is processed."""
import json, sys, time, pathlib, urllib.request
from piper import PiperVoice

name = 'en_US-lessac-low.onnx'
for suffix in ('', '.json'):
    urllib.request.urlretrieve('https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/low/'+name+suffix, name+suffix)
voice = PiperVoice.load(name)
lines = json.load(sys.stdin)
started = time.perf_counter()
ids = []
for line in lines:
    for sentence in voice.phonemize(line):
        ids.append(voice.phonemes_to_ids(sentence))
config = json.loads(pathlib.Path(name+'.json').read_text())
pathlib.Path('input.json').write_text(json.dumps(dict(ids=ids,seconds=time.perf_counter()-started,rate=config['audio']['sample_rate'],size=pathlib.Path(name).stat().st_size)))
