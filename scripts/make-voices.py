#!/usr/bin/env python3
"""Voice clips for the roadside characters, from src/data/voices.json, with Kokoro.

Kokoro (https://github.com/thewh1teagle/kokoro-onnx, Apache-2.0) runs locally; it is only needed
to regenerate the clips, the game ships the resulting files in public/assets/voice/.

    python3 -m venv .venv && .venv/bin/pip install kokoro-onnx soundfile
    # model files from the kokoro-onnx releases page: kokoro-v1.0.onnx and voices-v1.0.bin
    .venv/bin/python scripts/make-voices.py <dir with the model files>

Writes public/assets/voice/<lang>_<id>.mp3 (mono, 64 kb/s) via ffmpeg.
"""
import json
import pathlib
import subprocess
import sys
import tempfile

import soundfile as sf
from kokoro_onnx import Kokoro
from kokoro_onnx.config import EspeakConfig

# espeak-ng only turns text into phonemes; the voice is Kokoro's neural model. The copy bundled
# with kokoro-onnx has a build-machine data path baked in, so prefer the system one when present.
SYSTEM_ESPEAK = pathlib.Path('/usr/lib/x86_64-linux-gnu')
espeak = EspeakConfig(lib_path=str(SYSTEM_ESPEAK / 'libespeak-ng.so.1'), data_path=str(SYSTEM_ESPEAK / 'espeak-ng-data')) \
    if (SYSTEM_ESPEAK / 'espeak-ng-data' / 'phontab').exists() else None

ROOT = pathlib.Path(__file__).resolve().parent.parent
MODELS = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '.')
OUT = ROOT / 'public' / 'assets' / 'voice'
OUT.mkdir(parents=True, exist_ok=True)

kokoro = Kokoro(str(MODELS / 'kokoro-v1.0.onnx'), str(MODELS / 'voices-v1.0.bin'), espeak_config=espeak)
for line in json.loads((ROOT / 'src' / 'data' / 'voices.json').read_text()):
    lang = 'pt-br' if line['lang'] == 'pt' else 'en-us'
    samples, rate = kokoro.create(line['text'], voice=line['voice'], speed=line.get('speed', 1.0), lang=lang)
    out = OUT / f"{line['lang']}_{line['id']}.mp3"
    with tempfile.NamedTemporaryFile(suffix='.wav') as wav:
        sf.write(wav.name, samples, rate)
        # trim leading/trailing silence, normalise loudness, mono mp3
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav.name, '-af',
                        'silenceremove=start_periods=1:start_threshold=-45dB:stop_periods=1:stop_threshold=-45dB:stop_duration=0.15,loudnorm=I=-16:TP=-1.5',
                        '-ac', '1', '-b:a', '64k', str(out)], check=True)
    print(out.relative_to(ROOT), f"{len(samples) / rate:.1f}s")
