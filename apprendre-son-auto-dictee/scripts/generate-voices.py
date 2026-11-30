"""Render all speech with Piper: pip install piper-tts==1.8.0; requires ffmpeg."""
import argparse
import hashlib
import json
import re
import subprocess
from pathlib import Path

import numpy as np
from piper import PiperVoice, SynthesisConfig

ROOT = Path(__file__).resolve().parents[1]
LETTERS = dict(zip("abcdefghijklmnopqrstuvwxyz", (
    "[[a]]", "[[be]]", "[[se]]", "[[de]]", "[[ə]]", "[[ɛf]]", "[[ʒe]]",
    "[[aʃ]]", "[[i]]", "[[ʒi]]", "[[ka]]", "[[ɛl]]", "[[ɛm]]", "[[ɛn]]",
    "[[o]]", "[[pe]]", "[[ky]]", "[[ɛʁ]]", "[[ɛs]]", "[[te]]", "[[y]]",
    "[[ve]]", "double vé", "[[iks]]", "i grec", "[[zɛd]]",
)))
LETTERS.update({
    "à": "a accent grave", "â": "a accent circonflexe", "ç": "c cédille",
    "é": "e accent aigu", "è": "e accent grave", "ê": "e accent circonflexe",
    "ë": "e tréma", "î": "i accent circonflexe", "ï": "i tréma",
    "ô": "o accent circonflexe", "ù": "u accent grave", "û": "u accent circonflexe",
    "ü": "u tréma", "ÿ": "i grec tréma", "œ": "o e liés", "æ": "a e liés",
    "’": "apostrophe", "-": "trait d’union",
})
WORDS = re.compile(r"[^\W\d_]+(?:[’'-][^\W\d_]+)*")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", type=Path)
    args = parser.parse_args()
    voice = PiperVoice.load(args.model)
    config = SynthesisConfig(length_scale=1.06)
    rate = voice.config.sample_rate
    folder = ROOT / "assets/voix"
    folder.mkdir(parents=True, exist_ok=True)

    def pcm(text):
        chunks = [chunk.audio_int16_array for chunk in voice.synthesize(text, syn_config=config)]
        if not chunks:
            raise ValueError(f"No speech: {text!r}")
        samples = np.concatenate(chunks)
        # Trim only quiet outer padding and keep a margin around the attack.
        audible = np.flatnonzero(np.abs(samples.astype(np.int32)) > 200)
        if not audible.size:
            raise ValueError(f"Silent clip: {text!r}")
        return samples[max(0, audible[0] - rate // 25):audible[-1] + rate // 16]

    def mp3(samples):
        return subprocess.run(
            ["ffmpeg", "-loglevel", "error", "-f", "s16le", "-ar", str(rate), "-ac", "1",
             "-i", "pipe:0", "-c:a", "libmp3lame", "-b:a", "48k", "-f", "mp3", "pipe:1"],
            input=samples.astype("<i2").tobytes(), capture_output=True, check=True,
        ).stdout

    def write_pack(name, clips):
        payload, index = bytearray(), {}
        for key, samples in clips:
            clip = mp3(samples)
            index[key] = [len(payload), len(payload) + len(clip)]
            payload.extend(clip)
        version = hashlib.sha256(payload).hexdigest()[:16]
        path = folder / f"{name}-{version}.bin"
        path.write_bytes(payload)
        return dict(file=path.relative_to(ROOT).as_posix(), clips=index)

    library = {"letters": write_pack("lettres", ((key, pcm(value)) for key, value in LETTERS.items())),
               "dictations": {}}
    for entry in json.loads((ROOT / "dictations.json").read_text()):
        parts = ([entry["title"]] if entry.get("includeTitle") else []) + entry["sentences"]
        readings = [pcm(text) for text in parts]
        gap = np.zeros(round(rate * 0.85), dtype=np.int16)
        full = np.concatenate([x for i, clip in enumerate(readings) for x in ((gap, clip) if i else (clip,))])
        words = list(dict.fromkeys(word for part in parts for word in WORDS.findall(part.lower())))
        missing = set("".join(words)) - LETTERS.keys()
        if missing:
            raise ValueError(f"Unrecorded letters: {missing}")
        clips = [("full", full), *((f"part-{i}", clip) for i, clip in enumerate(readings))]
        clips.extend((f"word-{word}", pcm(word + ".")) for word in words)
        library["dictations"][entry["id"]] = write_pack(entry["id"], clips)
    (folder / "index.json").write_text(json.dumps(library, indent=2, ensure_ascii=False) + "\n")

if __name__ == "__main__":
    main()
