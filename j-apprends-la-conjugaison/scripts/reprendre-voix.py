"""Régénère avec Piper les phrases dont la transcription nécessite une correction."""
import argparse
import json
import re
import subprocess
import tempfile
import wave
from collections import Counter
from pathlib import Path

import numpy as np
from piper import PiperVoice, SynthesisConfig


FORMS = {
    "colorier": ("kɔlɔʁˈi", "kɔlɔʁˈi", "kɔlɔʁˈi", "kɔlɔʁjˈɔ̃", "kɔlɔʁjˈe", "kɔlɔʁˈi"),
    "jouer": ("ʒˈu", "ʒˈu", "ʒˈu", "ʒwˈɔ̃", "ʒwˈe", "ʒˈu"),
}
PLURAL_FORMS = {"arroser": "aʁˈoz"}
LIAISONS = {"es": "z", "ons": "z", "ez": "z"}
SUBJECT_PRONOUNS = {"je", "j’", "tu", "il", "elle", "on", "nous", "vous", "ils", "elles"}
PLURAL_COMPLEMENTS = {
    "bracelets", "cousins", "feuilles", "fraisiers", "livres", "petits",
    "pommes", "voisins", "élèves", "étoiles",
}
CONFIG = SynthesisConfig(length_scale=1.09, noise_scale=0.58, noise_w_scale=0.68, volume=0.86)
PACK_SIZE = 24


def phonemes(voice, text):
    return " ".join("".join(sentence) for sentence in voice.phonemize(text))


def remove_liaison(voice, words, index, spelling, consonants):
    match = re.search(f"([{consonants}])(?=[,.!?]?$)", words[index])
    if not match:
        return False
    before = words[index][:match.start()]
    isolated = phonemes(voice, spelling + ".")
    if re.sub(r"[ˈˌ.\-ʲ]", "", before) != re.sub(r"[ˈˌ.\-ʲ]", "", isolated):
        return False
    words[index] = before + words[index][match.end():]
    return True


def natural_liaisons(voice, question, words):
    spelling = question["text"].lower().split()
    if len(spelling) != len(words):
        return set()
    changes = set()
    subject = question["subject"].lower()
    verb_index = len((question["prefix"] + subject).split()) - question["elision"]

    for index, (left, right) in enumerate(zip(spelling, spelling[1:])):
        right = right.rstrip(".!?")
        if right == "et" and remove_liaison(voice, words, index, left, "zt"):
            changes.add("avant et")
        if left == "et" and remove_liaison(voice, words, index, left, "t"):
            changes.add("après et")
        if (index == verb_index - 1 and subject not in SUBJECT_PRONOUNS
                and left.endswith(("s", "x")) and remove_liaison(voice, words, index, left, "z")):
            changes.add("après le groupe sujet")
        if (index > verb_index and left in PLURAL_COMPLEMENTS and right in {"à", "au", "aux", "en"}
                and remove_liaison(voice, words, index, left, "z")):
            changes.add("avant le complément prépositionnel")
    return changes


def corrected(voice, question):
    original = phonemes(voice, question["text"])
    words = original.split()
    subject = question["subject"]
    prefix = question["prefix"]
    verb = question["verb"]
    form = question["stem"] + question["ending"]
    index = len((prefix + subject).split()) - question["elision"]
    changes = natural_liaisons(voice, question, words)

    if question["ending"] == "ent":
        # Au présent, ces verbes ont la même prononciation au singulier et au pluriel.
        if verb in FORMS:
            pronunciation = FORMS[verb][question["person"]]
        elif verb in PLURAL_FORMS:
            pronunciation = PLURAL_FORMS[verb]
        else:
            singular = question["stem"] + "e"
            pronunciation = phonemes(voice, f"Elle {singular}.").split()[-1].rstrip(".")
        ending = "." if words[index].endswith(".") else ""
        words[index] = pronunciation + ending
        changes.add("terminaison -ent")
    elif verb in FORMS:
        ending = "." if words[index].endswith(".") else ""
        words[index] = FORMS[verb][question["person"]] + ending
        changes.add(verb)
    elif question["ending"] in LIAISONS:
        isolated = phonemes(voice, f"Elle {form}.").split()[-1].rstrip(".")
        if words[index] == isolated + LIAISONS[question["ending"]]:
            words[index] = isolated
            changes.add("liaison après le verbe")

    left, conjunction, _ = subject.partition(" et ")
    if conjunction:
        index = len((prefix + left).split()) - 1
        if words[index + 1] != "e":
            raise ValueError(f"Conjonction introuvable dans {question['text']!r} ({original})")
        # Supprime la séparation et l’accent détaché à la jointure « X et ».
        words[index] = re.sub("[ˈˌ]", "", words[index]).rstrip("ʲ") + words.pop(index + 1)
        changes.add("sujet coordonné")

    return " ".join(words), changes


def write_pack(voice, batch, source, destination):
    rate = voice.config.sample_rate
    margin = round(rate * 0.1)
    guard = np.zeros(margin, dtype=np.int16).tobytes()
    position = 0

    with wave.open(str(source), "wb") as wav:
        wav.setparams((1, 2, rate, 0, "NONE", "not compressed"))
        for question, pronunciation in batch:
            samples = np.concatenate([
                chunk.audio_int16_array
                for chunk in voice.synthesize(f"[[{pronunciation}]]", syn_config=CONFIG)
            ])
            audible = np.flatnonzero(np.abs(samples.astype(np.int32)) > 145)
            if not audible.size:
                raise ValueError(f"Enregistrement silencieux pour {question['text']!r}")
            start = max(0, audible[0] - round(rate * 0.045))
            end = min(len(samples), audible[-1] + round(rate * 0.095))
            samples = samples[start:end]
            duration = len(samples) + margin
            question["audio"] = [destination.name, round(position / rate, 5), round(duration / rate, 5)]
            wav.writeframes(samples.tobytes() + guard)
            position += duration

    subprocess.run([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(source),
        "-codec:a", "libmp3lame", "-b:a", "32k", str(destination),
    ], check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("voice", type=Path, help="Modèle Piper fr_FR-siwis-medium.onnx et sa configuration voisine")
    parser.add_argument("--ent", action="store_true", help="Reprendre uniquement les phrases à la troisième personne du pluriel")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    bank = root / "phrases.json"
    corpus = json.loads(bank.read_text(encoding="utf-8"))
    voice = PiperVoice.load(args.voice)
    revised = []
    counts = Counter()

    for question in corpus:
        if args.ent and question["ending"] != "ent":
            continue
        pronunciation, changes = corrected(voice, question)
        if changes:
            revised.append((question, pronunciation))
            counts.update(changes)

    with tempfile.TemporaryDirectory() as scratch:
        staging = Path(scratch)
        destination = root / "assets" / "audio"
        pack_name = "piper-siwis-ent" if args.ent else "piper-siwis-reprise"
        for index in range(0, len(revised), PACK_SIZE):
            path = staging / f"{pack_name}-{index // PACK_SIZE:02d}.mp3"
            write_pack(voice, revised[index:index + PACK_SIZE], staging / "piper.wav", path)
            print(path.name, flush=True)
        for path in staging.glob("*.mp3"):
            (destination / path.name).write_bytes(path.read_bytes())

    bank.write_text(json.dumps(corpus, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(revised)} lectures reprises : {dict(counts)}")


if __name__ == "__main__":
    main()
