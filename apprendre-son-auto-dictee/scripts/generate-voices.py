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
# Stressed words or homophones give Piper enough context to articulate short names.
LETTERS = dict(zip("abcdefghijklmnopqrstuvwxyz", (
    "Ah.", "Bé.", "[[se]]", "[[de]]", "[[ə]]", "[[ɛf]]", "[[ʒe]]",
    "Hache.", "I.", "J’ai.", "[[ka]]", "Elle.", "[[ɛm]]", "Haine.",
    "Eau.", "Pé.", "Cul.", "Air.", "[[ɛs]]", "[[te]]", "Hue.",
    "[[ve]]", "double vé", "[[iks]]", "i grec", "[[zɛd]]",
)))
LETTERS.update({
    "à": "a accent grave", "â": "a accent circonflexe", "ç": "c cédille",
    "é": "E accent tégu.", "è": "e accent grave", "ê": "e accent circonflexe",
    "ë": "e tréma", "î": "i accent circonflexe", "ï": "i tréma",
    "ô": "o accent circonflexe", "ù": "u accent grave", "û": "u accent circonflexe",
    "ü": "u tréma", "ÿ": "i grec tréma", "œ": "E dans l’o.", "æ": "a e liés",
    "’": "apostrophe", "-": "trait d’union",
})
WORDS = re.compile(r"[^\W\d_]+(?:[’'-][^\W\d_]+)*")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", type=Path)
    scope = parser.add_mutually_exclusive_group()
    scope.add_argument("--dictation", help="Regenerate only this dictation, using the existing voice index.")
    scope.add_argument("--letters", nargs="+", metavar="LETTER",
                       help="Regenerate these letter clips and keep the other recordings.")
    parser.add_argument("--speed", choices=("all", "normal", "slow"), default="all",
                        help="Choose which recording speeds to regenerate.")
    args = parser.parse_args()
    requested_letters = set(args.letters or [])
    if requested_letters - LETTERS.keys():
        parser.error(f"Unknown letters: {requested_letters - LETTERS.keys()}")
    entries = [] if args.letters else json.loads((ROOT / "dictations.json").read_text())
    if args.dictation:
        entries = [entry for entry in entries if entry["id"] == args.dictation]
        if not entries:
            parser.error(f"Unknown dictation: {args.dictation}")
    voice = PiperVoice.load(args.model)
    rate = voice.config.sample_rate
    folder = ROOT / "assets/voix"
    folder.mkdir(parents=True, exist_ok=True)

    def pcm(text, config):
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
        for key, clip in clips:
            index[key] = [len(payload), len(payload) + len(clip)]
            payload.extend(clip)
        version = hashlib.sha256(payload).hexdigest()[:16]
        path = folder / f"{name}-{version}.bin"
        path.write_bytes(payload)
        return dict(file=path.relative_to(ROOT).as_posix(), clips=index)

    index_file = folder / "index.json"
    partial = args.dictation or args.letters or args.speed != "all"
    library = json.loads(index_file.read_text()) if partial else {}
    speeds = {"normal": 1.06, "slow": 1.33}
    for speed, length_scale in speeds.items():
        if args.speed not in ("all", speed):
            continue
        config = SynthesisConfig(length_scale=length_scale)
        tracks = library if speed == "normal" else library.setdefault("slow", {})
        suffix = "" if speed == "normal" else "-lent"
        if args.letters:
            previous = tracks["letters"]
            stored = (ROOT / previous["file"]).read_bytes()
            clips = (
                (key, mp3(pcm(text, config)) if key in requested_letters or key not in previous["clips"]
                 else stored[slice(*previous["clips"][key])])
                for key, text in LETTERS.items()
            )
            tracks["letters"] = write_pack("lettres" + suffix, clips)
            continue
        if not args.dictation or "letters" not in tracks:
            tracks["letters"] = write_pack("lettres" + suffix, (
                (key, mp3(pcm(text, config))) for key, text in LETTERS.items()
            ))
        dictations = tracks.setdefault("dictations", {})
        for entry in entries:
            parts = ([entry["title"]] if entry.get("includeTitle") else []) + entry["sentences"]
            # Use the /z/ as the onset of « étranges » so Piper articulates the liaison.
            spoken_parts = [part.replace("personnages étranges", "personnages zétranges")
                            for part in parts] if entry["id"] == "autodictee-7" else parts
            readings = [pcm(text, config) for text in spoken_parts]
            gap = np.zeros(round(rate * 0.85), dtype=np.int16)
            full = np.concatenate([x for i, clip in enumerate(readings) for x in ((gap, clip) if i else (clip,))])
            words = list(dict.fromkeys(word for part in parts for word in WORDS.findall(part.lower())))
            missing = set("".join(words)) - LETTERS.keys()
            if missing:
                raise ValueError(f"Unrecorded letters: {missing}")
            clips = [("full", full), *((f"part-{i}", clip) for i, clip in enumerate(readings))]
            clips.extend((f"word-{word}", pcm(word + ".", config)) for word in words)
            pack = write_pack(entry["id"] + suffix, ((key, mp3(samples)) for key, samples in clips))
            offset = 0
            cue_times = []
            for clip in readings:
                end = offset + len(clip)
                cue_times.append([round(offset / rate, 3), round(end / rate, 3)])
                offset = end + len(gap)
            pack["cueTimes"] = cue_times
            dictations[entry["id"]] = pack
    index_file.write_text(json.dumps(library, indent=2, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
