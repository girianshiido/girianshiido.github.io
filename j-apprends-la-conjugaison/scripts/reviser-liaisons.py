"""Réenregistre les phrases dont une liaison doit être corrigée."""
import argparse
import json
import runpy
from collections import Counter
from pathlib import Path

from piper import PiperVoice

ROOT = Path(__file__).resolve().parents[1]
FUTURE = runpy.run_path(str(Path(__file__).with_name("ajouter-futur.py")))
AUDIO = FUTURE["AUDIO"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("voice", type=Path, help="Modèle Piper et sa configuration voisine")
    args = parser.parse_args()
    voice = PiperVoice.load(args.voice)
    for tense in ("present", "futur"):
        path = ROOT / f"niveaux-{tense}.json"
        banks = json.loads(path.read_text(encoding="utf-8"))
        unique = {question["text"]: question for bank in banks.values() for question in bank}
        changes = {}
        for text, question in unique.items():
            raw = AUDIO["phonemes"](voice, text).split()
            detected = AUDIO["natural_liaisons"](voice, question, raw)
            if detected:
                changes[text] = detected
        for bank in banks.values():
            for question in bank:
                if question["text"] in changes:
                    question.pop("audio", None)

        if tense == "futur":
            stems = FUTURE["future_stems"](voice, {question["verb"] for question in unique.values()})
            def transcribe(question):
                return FUTURE["future_pronunciation"](voice, question, stems)
        else:
            def transcribe(question):
                return AUDIO["corrected"](voice, question)[0]

        count = FUTURE["record"](voice, banks, f"piper-siwis-liaisons-{tense}", transcribe)
        path.write_text(json.dumps(banks, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
        summary = Counter(kind for kinds in changes.values() for kind in kinds)
        print(f"{tense}: {len(unique)} transcriptions contrôlées, {count} réenregistrées ({dict(summary)})", flush=True)


if __name__ == "__main__":
    main()
