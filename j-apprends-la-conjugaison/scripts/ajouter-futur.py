"""Enregistre le futur simple et ajoute le pronom « on » aux deux temps."""
import argparse
import json
import re
import runpy
import tempfile
from pathlib import Path

from piper import PiperVoice

ROOT = Path(__file__).resolve().parents[1]
AUDIO = runpy.run_path(str(Path(__file__).with_name("reprendre-voix.py")))
FUTURE_ENDINGS = ("ai", "as", "a", "ons", "ez", "ont")
FUTURE_SOUNDS = ("e", "a", "a", "ɔ̃", "e", "ɔ̃")
FUTURE_STEMS = {"jouer": "ʒuʁ", "colorier": "kɔlɔʁiʁ", "décorer": "dekɔʁʁ"}
PRESENT_LEVELS = ROOT / "niveaux.json"
FUTURE_LEVELS = ROOT / "niveaux-futur.json"


def text_for(question):
    return (question["prefix"] + question["subject"] + ("" if question["elision"] else " ")
            + question["stem"] + question["ending"] + question["tail"])


def with_on(question):
    line = dict(question, subject="on" if question["prefix"] else "On", elision=False)
    return dict(line, text=text_for(line))


def in_future(question):
    line = dict(question, stem=question["verb"], ending=FUTURE_ENDINGS[question["person"]])
    line.pop("audio", None)
    return dict(line, text=text_for(line))


def future_pronunciation(voice, question, stems):
    words = AUDIO["phonemes"](voice, question["text"]).split()
    AUDIO["natural_liaisons"](voice, question, words)
    subject = question["subject"]
    before = question["prefix"] + subject
    position = len(before.split()) - question["elision"]
    prefix = "ʒ" if question["elision"] else ""
    punctuation = "." if words[position].endswith(".") else ""
    words[position] = prefix + stems[question["verb"]] + "ˈ" + FUTURE_SOUNDS[question["person"]] + punctuation
    left, conjunction, _ = subject.partition(" et ")
    if conjunction:
        position = len((question["prefix"] + left).split()) - 1
        if words[position + 1] != "e":
            raise ValueError(f"Conjonction introuvable dans {question['text']!r}")
        words[position] = re.sub("[ˈˌ]", "", words[position]).rstrip("ʲ") + words.pop(position + 1)
    return " ".join(words)


def future_stems(voice, verbs):
    stems = dict(FUTURE_STEMS)
    for verb in sorted(verbs - stems.keys()):
        phonemes = AUDIO["phonemes"](voice, f"Elle {verb}a.").split()[-1]
        if not phonemes.endswith("ʁˈa."):
            raise ValueError(f"Radical phonétique imprévu pour {verb}: {phonemes}")
        stems[verb] = phonemes.removesuffix("ˈa.")
    return stems


def record(voice, banks, filename, transcribe):
    unique = {question["text"]: question for bank in banks.values() for question in bank}
    queue = [(question, transcribe(question)) for question in unique.values() if "audio" not in question]
    with tempfile.TemporaryDirectory() as work:
        staging = Path(work)
        for start in range(0, len(queue), AUDIO["PACK_SIZE"]):
            path = staging / f"{filename}-{start // AUDIO['PACK_SIZE']:02d}.mp3"
            AUDIO["write_pack"](voice, queue[start:start + AUDIO["PACK_SIZE"]], staging / "piper.wav", path)
            print(path.name, flush=True)
        for path in staging.glob("*.mp3"):
            (ROOT / "assets" / "audio" / path.name).write_bytes(path.read_bytes())
    for bank in banks.values():
        for question in bank:
            question["audio"] = unique[question["text"]]["audio"]
    return len(queue)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("voice", type=Path, help="Modèle Piper fr_FR-siwis-medium.onnx et sa configuration voisine")
    args = parser.parse_args()
    base = json.loads(PRESENT_LEVELS.read_text(encoding="utf-8"))
    present = {}
    for level, bank in base.items():
        additions = []
        seen_verbs = set()
        for question in bank:
            if question["person"] == 2 and question["verb"] not in seen_verbs:
                seen_verbs.add(question["verb"])
                line = with_on(question)
                line.pop("audio", None)
                additions.append(line)
        present[level] = list({line["text"]: line for line in bank + additions}.values())

    future = {level: [in_future(question) for question in bank] for level, bank in present.items()}
    voice = PiperVoice.load(args.voice)
    stems = future_stems(voice, {question["verb"] for bank in future.values() for question in bank})
    print(record(voice, present, "piper-siwis-on", lambda q: AUDIO["corrected"](voice, q)[0]), "phrases avec on", flush=True)
    print(record(voice, future, "piper-siwis-futur", lambda q: future_pronunciation(voice, q, stems)), "phrases au futur", flush=True)
    for path, bank in ((ROOT / "niveaux-present.json", present), (FUTURE_LEVELS, future)):
        path.write_text(json.dumps(bank, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
