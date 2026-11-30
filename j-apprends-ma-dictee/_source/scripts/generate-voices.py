"""Enregistre les dictées avec Piper et retire le silence initial des WAV livrés."""
import argparse
import json
import wave
from pathlib import Path

import numpy as np
from piper import PiperVoice, SynthesisConfig

ROOT = Path(__file__).resolve().parents[1]
LETTERS = {
    "a": "ah.", "b": "[[be]]", "c": "[[se]]", "d": "dé.",
    "e": "[[ə]]", "f": "[[ɛf]]", "g": "[[ʒe]]", "h": "[[aʃ]]",
    "i": "[[i]]", "j": "[[ʒi]]", "k": "[[ka]]", "l": "[[ɛl]]",
    "m": "[[ɛm]]", "n": "haine.", "o": "eau.", "p": "[[pe]]",
    "q": "[[ky]]", "r": "[[ɛʁ]]", "s": "[[ɛs]]", "t": "thé.",
    "u": "hue.", "v": "[[ve]]", "w": "double vé", "x": "[[iks]]",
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


def shorten_vowel(samples, rate, duration=0.205):
    limit = round(rate * duration)
    if len(samples) <= limit:
        return samples
    short = samples[:limit].copy()
    fade = round(rate * 0.025)
    short[-fade:] = short[-fade:] * np.linspace(1, 0, fade)
    return short


def isolate_after_a(samples, rate):
    """Retire le « a » qui aide Piper à articuler l’attaque du p suivant."""
    size = round(rate * 0.005)
    frames = samples[:len(samples) // size * size].reshape(-1, size).astype(np.float64)
    rms = np.sqrt(np.mean(frames ** 2, axis=1))
    vowels = np.flatnonzero(rms >= rms.max() * 0.12)
    gaps = np.flatnonzero(np.diff(vowels) > 5)
    if not len(gaps):
        raise ValueError("Impossible d’isoler la syllabe après le « a ».")
    second_vowel = int(vowels[gaps[-1] + 1]) * size
    search = max(0, second_vowel - round(rate * 0.022))
    start = search + onset(samples[search:], rate)
    isolated = samples[max(0, start - round(rate * 0.002)):].astype(np.float64)
    attack = round(rate * 0.012)
    isolated[:attack] *= np.linspace(2.4, 1, attack)
    fade = round(rate * 0.0015)
    isolated[:fade] *= np.linspace(0, 1, fade)
    return np.clip(isolated, -32768, 32767)


def focus_voiced_stop_release(samples, rate):
    """Raccourcit la présonorisation pour rendre la détente plus nette."""
    size = round(rate * 0.005)
    frames = samples[:len(samples) // size * size].reshape(-1, size).astype(np.float64)
    power = np.mean(frames ** 2, axis=1)
    changes = np.mean(np.diff(frames, axis=1) ** 2, axis=1)
    release = np.flatnonzero((power >= power.max() * 0.04) & (changes >= power * 0.006))
    if not len(release):
        return samples
    start = max(0, (int(release[0]) - 3) * size)
    result = samples[start:].astype(np.float64)
    fade = round(rate * 0.0015)
    result[:fade] *= np.linspace(0, 1, fade)
    return result


def tighten_stop_release(samples, rate, final_t=False):
    """Réduit le souffle à l’attaque et, pour « tite », isole le t final."""
    size = round(rate * 0.005)
    frames = samples[:len(samples) // size * size].reshape(-1, size).astype(np.float64)
    rms = np.sqrt(np.mean(frames ** 2, axis=1))
    crossings = np.mean(np.diff(np.signbit(frames), axis=1), axis=1)
    vowel = np.flatnonzero((rms >= rms.max() * 0.3) & (crossings < 0.17))
    if not len(vowel):
        raise ValueError("Voyelle introuvable après la consonne.")
    start = max(0, (int(vowel[0]) - 3) * size)
    result = samples[start:].astype(np.float64)
    attack = round(rate * 0.0015)
    result[:attack] *= np.linspace(0, 1, attack)
    if final_t:
        # Le t final est un bruit bref. La voyelle qui le suit dans la
        # synthèse de « Tite » est retirée pour ne garder que /tit/.
        burst = np.flatnonzero(
            (np.arange(len(rms)) > vowel[0] + 22)
            & (crossings > 0.25)
            & (rms >= rms.max() * 0.035)
        )
        if not len(burst):
            raise ValueError("Détente du t final introuvable dans « tite ».")
        release = int(burst[0])
        strongest = release + int(np.argmax(rms[release:release + 6]))
        end = (strongest + 2) * size - start
        result = result[:end]
        fade = round(rate * 0.006)
        result[-fade:] *= np.linspace(1, 0, fade)
    return result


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
    samples = samples.astype("<i2")
    start = onset(samples, rate)
    if start * 1000 > 10 * rate:
        # Certains traitements de consonnes exposent un nouveau silence initial.
        samples = samples[max(0, start - round(rate * 0.002)):].copy()
        fade = round(rate * 0.0015)
        samples[:fade] = samples[:fade] * np.linspace(0, 1, fade)
    destination.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(destination), "wb") as stream:
        stream.setparams((1, 2, rate, len(samples), "NONE", "not compressed"))
        stream.writeframes(samples.tobytes())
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
        samples = shorten_vowel(samples, rate)
    elif text == "hue.":
        samples = shorten_vowel(samples, rate, 0.18)
    elif text == "ah.":
        samples = shorten_vowel(samples, rate, 0.22)
    elif text in {"à pas.", "[[a pə]]"}:
        samples = isolate_after_a(samples, rate)
    elif text in {"bi.", "do."}:
        samples = focus_voiced_stop_release(samples, rate)
    elif text in {"thé.", "[[ti]]", "pu.", "Tite."}:
        samples = tighten_stop_release(samples, rate, final_t=text == "Tite.")
    elif text == "raque.":
        samples = emphasize_rac_release(samples, rate)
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
            voice = entry.get("voice", {})
            syllable_texts = voice.get("syllables", [None] * len(syllables))
            if len(syllable_texts) != len(syllables):
                raise ValueError(f"Nombre de pistes syllabiques incorrect pour {spelling}.")
            word_text = voice.get("word") or PRONUNCIATION.get(spelling, f"[[{phrase}]]")
            yield destination / "mot.wav", word_text
            for index, (part, phonemes) in enumerate(zip(spoken_parts, syllables), 1):
                # With SIWIS, the ordinary French phonemization of « eau »
                # yields a clearer closed vowel than the bare IPA symbol.
                text = f"[[{phonemes}]]"
                if part.casefold() == "au" and phonemes == "o":
                    text = "eau."
                elif spelling in {"enfance", "enfant"} and part == "en":
                    text = "an."
                elif spelling == "habiter" and part == "bi":
                    text = "bi."
                elif spelling == "se disputer" and part == "pu":
                    text = "pu."
                elif spelling == "se retrouver" and part == "trou":
                    text = "trou."
                elif spelling == "adorer" and part == "do":
                    text = "do."
                elif spelling == "écouter" and part == "é":
                    text = "hé."
                elif spelling == "fillette" and part == "llette":
                    text = "yette."
                elif (spelling, part) in {("parents", "pa"), ("passionner", "pas")}:
                    text = "à pas."
                elif spelling in {"petit", "petite"} and part == "pe":
                    text = "[[a pə]]"
                elif spelling == "petite" and part == "tite":
                    text = "Tite."
                elif spelling == "caractère" and part == "rac":
                    text = "raque."
                elif part in PRONUNCIATION:
                    text = PRONUNCIATION[part]
                yield destination / f"s{index}.wav", syllable_texts[index - 1] or text
            letters.update(letter.lower() for letter in spelling if letter not in SEPARATORS)
    for letter in sorted(letters):
        yield Path("lettres") / f"{ord(letter)}.wav", LETTERS[letter]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", type=Path, help="Chemin de la voix Piper .onnx")
    parser.add_argument("--output", type=Path, default=ROOT / "public/audio")
    args = parser.parse_args()

    voice = PiperVoice.load(args.model)
    durations = [write_clip(voice, text, args.output / path) for path, text in recordings()]
    print(f"{len(durations)} fichiers WAV. Silence initial maximal : {max(durations):.2f} ms.")


if __name__ == "__main__":
    main()
