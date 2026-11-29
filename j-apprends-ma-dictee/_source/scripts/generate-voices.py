"""Enregistre les dictées avec Piper et retire le silence initial des WAV livrés."""
import argparse
import json
import wave
from pathlib import Path

import numpy as np
from piper import PiperVoice, SynthesisConfig

ROOT = Path(__file__).resolve().parents[1]
LETTERS = {
    "a": "[[a]]", "b": "[[be]]", "c": "[[se]]", "d": "dé.",
    "e": "[[ə]]", "f": "[[ɛf]]", "g": "[[ʒe]]", "h": "[[aʃ]]",
    "i": "[[i]]", "j": "[[ʒi]]", "k": "[[ka]]", "l": "[[ɛl]]",
    "m": "[[ɛm]]", "n": "haine.", "o": "eau.", "p": "[[pe]]",
    "q": "[[ky]]", "r": "[[ɛʁ]]", "s": "[[ɛs]]", "t": "[[te]]",
    "u": "[[y]]", "v": "[[ve]]", "w": "double vé", "x": "[[iks]]",
    "y": "i grec", "z": "[[zɛd]]",
    "à": "a accent grave", "â": "a accent circonflexe",
    "ç": "c cédille", "é": "e accent aigu", "è": "e accent grave",
    "ê": "e accent circonflexe", "ë": "e tréma", "î": "i accent circonflexe",
    "ï": "i tréma", "ô": "o accent circonflexe", "ù": "u accent grave",
    "û": "u accent circonflexe", "ü": "u tréma", "ÿ": "i grec tréma",
    "œ": "o e liés", "æ": "a e liés",
}
SEPARATORS = {" ", "’", "-"}
PRONUNCIATION = {
    "auteur": "auteur.",
    "autrice": "autrice.",
    "bêtise": "bêtise.",
    "frère": "frère.",
    "grand": "grand.",
}


def onset(samples, rate):
    """Premier bloc de 1 ms dans une attaque durable au-dessus de −50 dBFS."""
    size = round(rate / 1000)
    frames = samples[:len(samples) // size * size].reshape(-1, size).astype(np.float64)
    loud = np.sqrt(np.mean(frames ** 2, axis=1)) >= 104
    persistent = np.convolve(loud.astype(int), np.ones(8, dtype=int), mode="valid") >= 4
    matches = np.flatnonzero(loud[:len(persistent)] & persistent)
    if not len(matches):
        raise ValueError("Enregistrement silencieux.")
    return int(matches[0]) * size


def shorten_o(samples, rate):
    limit = round(rate * 0.205)
    if len(samples) <= limit:
        return samples
    short = samples[:limit].copy()
    fade = round(rate * 0.025)
    short[-fade:] = short[-fade:] * np.linspace(1, 0, fade)
    return short


def isolate_pa(samples, rate):
    """Récupère « pa » dans « à pas », où la détente du p est plus nette."""
    size = round(rate * 0.005)
    frames = samples[:len(samples) // size * size].reshape(-1, size).astype(np.float64)
    rms = np.sqrt(np.mean(frames ** 2, axis=1))
    vowels = np.flatnonzero(rms >= rms.max() * 0.12)
    gaps = np.flatnonzero(np.diff(vowels) > 5)
    if not len(gaps):
        raise ValueError("Les deux voyelles de « à pas » sont introuvables.")
    second_vowel = int(vowels[gaps[-1] + 1]) * size
    search = max(0, second_vowel - round(rate * 0.022))
    start = search + onset(samples[search:], rate)
    isolated = samples[max(0, start - round(rate * 0.002)):].astype(np.float64)
    attack = round(rate * 0.012)
    isolated[:attack] *= np.linspace(2.4, 1, attack)
    fade = round(rate * 0.0015)
    isolated[:fade] *= np.linspace(0, 1, fade)
    return np.clip(isolated, -32768, 32767)


def emphasize_rac_release(samples, rate):
    """Rapproche du a et rend audible la détente du k final de « rac »."""
    size = round(rate * 0.005)
    frames = samples[:len(samples) // size * size].reshape(-1, size).astype(np.float64)
    rms = np.sqrt(np.mean(frames ** 2, axis=1))
    vowel_end = (int(np.flatnonzero(rms >= rms.max() * 0.1)[-1]) + 1) * size
    tail = samples[vowel_end + round(rate * 0.02):].astype(np.float64)
    if len(tail) < size:
        raise ValueError("Détente du k manquante dans l’enregistrement de « rac ».")
    edges = np.abs(np.diff(tail, prepend=tail[0]))
    release = np.flatnonzero(edges > max(40, edges.max() * 0.18))
    if not len(release):
        raise ValueError("Détente du k inaudible dans l’enregistrement de « rac ».")
    margin = round(rate * 0.003)
    burst = tail[max(0, int(release[0]) - margin):int(release[-1]) + margin].copy()
    burst *= min(5, 3500 / np.max(np.abs(burst)))
    fade = min(margin, len(burst) // 2)
    burst[:fade] *= np.linspace(0, 1, fade)
    burst[-fade:] *= np.linspace(1, 0, fade)
    prefix = samples[:vowel_end + size].astype(np.float64)
    prefix[-margin:] *= np.linspace(1, 0, margin)
    return np.concatenate((prefix, np.zeros(round(rate * 0.04)), burst))


def save_wave(samples, rate, destination):
    destination.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(destination), "wb") as stream:
        stream.setparams((1, 2, rate, len(samples), "NONE", "not compressed"))
        stream.writeframes(samples.astype("<i2").tobytes())
    with wave.open(str(destination), "rb") as stream:
        measured = onset(np.frombuffer(stream.readframes(stream.getnframes()), dtype="<i2"), rate) * 1000 / rate
    if measured > 10:
        raise ValueError(f"{destination} commence par {measured:.1f} ms de silence.")
    return measured


def write_clip(voice, text, destination):
    config = SynthesisConfig(length_scale=1.06, noise_scale=0.42, noise_w_scale=0.42, volume=0.86)
    chunks = list(voice.synthesize(text, syn_config=config))
    rate = chunks[0].sample_rate
    samples = np.concatenate([chunk.audio_int16_array for chunk in chunks])
    start = onset(samples, rate)
    samples = samples[max(0, start - round(rate * 0.002)):].copy()
    fade = round(rate * 0.0015)
    samples[:fade] = samples[:fade] * np.linspace(0, 1, fade)
    if text == "eau.":
        samples = shorten_o(samples, rate)
    elif text == "à pas.":
        samples = isolate_pa(samples, rate)
    elif text == "raque.":
        samples = emphasize_rac_release(samples, rate)
    return save_wave(samples, rate, destination)


def write_fant_vowel(source, destination):
    """Isole de « fant » la voyelle qui sert aussi pour « en »."""
    with wave.open(str(source), "rb") as stream:
        rate = stream.getframerate()
        samples = np.frombuffer(stream.readframes(stream.getnframes()), dtype="<i2")

    # La frication du f est beaucoup plus faible que la voyelle qui suit.
    size = round(rate * 0.005)
    frames = samples[:len(samples) // size * size].reshape(-1, size).astype(np.float64)
    rms = np.sqrt(np.mean(frames ** 2, axis=1))
    vowel = rms >= rms.max() * 0.12
    starts = np.flatnonzero(vowel[:-1] & vowel[1:])
    if not len(starts):
        raise ValueError(f"Voyelle introuvable dans « fant » : {source}.")
    start = max(0, int(starts[0]) * size - round(rate * 0.002))
    samples = samples[start:].copy()
    fade = round(rate * 0.0015)
    samples[:fade] = samples[:fade] * np.linspace(0, 1, fade)
    return save_wave(samples, rate, destination)


def recordings():
    letters = set()
    for pack_path in sorted((ROOT / "packs").glob("*.json")):
        pack = json.loads(pack_path.read_text())
        for entry in pack["words"]:
            parts = entry["parts"].split("|")
            spelling = "".join(parts)
            syllables = entry["ipa"].split()
            spoken_parts = [part for part in parts if part not in SEPARATORS]
            if len(syllables) != len(spoken_parts):
                raise ValueError(f"Découpage et phonèmes incompatibles pour {spelling}.")
            destination = Path(pack["id"]) / entry["id"]
            sounds = iter(syllables)
            phrase = "".join(" " if part in SEPARATORS else next(sounds) for part in parts)
            word_text = PRONUNCIATION.get(spelling, f"[[{phrase}]]")
            yield destination / "mot.wav", word_text
            for index, (part, phonemes) in enumerate(zip(spoken_parts, syllables), 1):
                # With SIWIS, the ordinary French phonemization of « eau »
                # yields a clearer closed vowel than the bare IPA symbol.
                text = f"[[{phonemes}]]"
                if part.casefold() == "au" and phonemes == "o":
                    text = "eau."
                elif spelling == "enfance" and part == "en":
                    text = "an."
                elif spelling == "enfant" and part == "en":
                    text = destination / "s2.wav"
                elif spelling == "fillette" and part == "llette":
                    text = "yette."
                elif spelling == "parents" and part == "pa":
                    text = "à pas."
                elif spelling == "caractère" and part == "rac":
                    text = "raque."
                elif part in PRONUNCIATION:
                    text = PRONUNCIATION[part]
                yield destination / f"s{index}.wav", text
            letters.update(letter.lower() for letter in spelling if letter not in SEPARATORS)
    for letter in sorted(letters):
        yield Path("lettres") / f"{ord(letter)}.wav", LETTERS[letter]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", type=Path, help="Chemin de la voix Piper .onnx")
    parser.add_argument("--output", type=Path, default=ROOT / "public/audio")
    args = parser.parse_args()

    voice = PiperVoice.load(args.model)
    clips = list(recordings())
    durations = [write_clip(voice, text, args.output / path) for path, text in clips if isinstance(text, str)]
    durations += [write_fant_vowel(args.output / text, args.output / path) for path, text in clips if isinstance(text, Path)]
    print(f"{len(durations)} fichiers WAV. Silence initial maximal : {max(durations):.2f} ms.")


if __name__ == "__main__":
    main()
