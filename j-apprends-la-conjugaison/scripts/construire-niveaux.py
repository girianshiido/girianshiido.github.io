"""Construit les trois banques de phrases et enregistre les nouvelles lectures."""
import argparse
import json
import runpy
import tempfile
from pathlib import Path

from piper import PiperVoice

ROOT = Path(__file__).resolve().parents[1]
AUDIO = runpy.run_path(str(Path(__file__).with_name("reprendre-voix.py")))
ENDINGS = ("e", "es", "e", "ons", "ez", "ent")
PRONOUNS = (("Je",), ("Tu",), ("Il", "Elle"), ("Nous",), ("Vous",), ("Ils", "Elles"))
SHORT_VERBS = """
chanter passer parler jouer danser dessiner colorier marcher sauter tomber rester compter
arriver entrer avancer reculer tourner glisser bouger nager rêver travailler crier téléphoner
""".split()
OBJECTS = {
    "dessiner": ("un chat", "une maison"),
    "regarder": ("la lune", "un nuage"),
    "écouter": ("la radio", "une chanson"),
    "préparer": ("le goûter", "une salade"),
    "porter": ("un sac", "une écharpe"),
    "laver": ("les fraises", "le vélo"),
    "chercher": ("la clé", "un chat"),
    "trouver": ("une clé", "un crayon"),
    "couper": ("une pomme", "le papier"),
    "colorier": ("une fleur", "un papillon"),
    "ranger": ("les jouets", "les livres"),
    "planter": ("un arbre", "des tulipes"),
    "arroser": ("les fleurs", "les tomates"),
    "observer": ("les fourmis", "les oiseaux"),
    "visiter": ("un musée", "un château"),
    "lancer": ("un ballon", "une balle"),
    "ramasser": ("des feuilles", "des cailloux"),
    "fabriquer": ("une cabane", "un masque"),
    "gonfler": ("des ballons", "une bouée"),
    "décorer": ("le sapin", "la classe"),
    "raconter": ("une histoire", "une blague"),
    "fermer": ("le cartable", "la fenêtre"),
}
NOUNS = {
    2: ("La fille", "Le garçon", "Le bébé", "La maîtresse", "Le voisin"),
    5: ("Les enfants", "Les élèves", "Les garçons", "Les filles", "Les voisines"),
}
COORDINATION = {
    3: ("Lina et moi", "Mon frère et moi", "Sami et moi", "Ma sœur et moi"),
    4: ("Toi et Lina", "Toi et ta sœur", "Toi et Sami", "Toi et ton frère"),
    5: ("Jules et Inès", "Zoé et Amir", "Ma sœur et mon frère", "Les filles et les garçons"),
}
OPENINGS = ("Ce matin", "Après l’école", "Le mercredi", "Cet après-midi", "Samedi matin", "Aujourd’hui")


def make_question(verb, person, subject, complement="", opening="", proper_name=False):
    ending = ENDINGS[person]
    stem = verb[:-2]
    if ending == "ons":
        if stem.endswith("g"):
            stem += "e"
        elif stem.endswith("c"):
            stem = stem[:-1] + "ç"
    elision = subject == "Je" and stem[0] in "aâeéèêiouy"
    if elision:
        subject = "J’"
    if opening and not proper_name:
        subject = subject[0].lower() + subject[1:]
    prefix = f"{opening}, " if opening else ""
    tail = f" {complement}." if complement else "."
    text = prefix + subject + ("" if elision else " ") + stem + ending + tail
    return dict(verb=verb, person=person, prefix=prefix, subject=subject, elision=elision,
                stem=stem, ending=ending, tail=tail, text=text)


def levels_from(original):
    short = [
        make_question(verb, person, subject)
        for verb in SHORT_VERBS
        for person, subjects in enumerate(PRONOUNS)
        for subject in subjects
    ]

    intermediate = short.copy()
    for index, verb in enumerate(SHORT_VERBS):
        for person, subjects in NOUNS.items():
            intermediate.append(make_question(verb, person, subjects[index % len(subjects)]))
    for index, (verb, objects) in enumerate(OBJECTS.items()):
        for person, pronouns in enumerate(PRONOUNS):
            subjects = NOUNS.get(person, pronouns)
            intermediate.append(make_question(verb, person, subjects[index % len(subjects)], objects[index % 2]))
    intermediate.append(make_question("fermer", 5, "Les enfants", "le cartable"))

    advanced = [question.copy() for question in original if question["prefix"] and question["tail"] != "."]
    complements = {}
    for question in original:
        if question["tail"] != ".":
            choices = complements.setdefault(question["verb"], [])
            tail = question["tail"][1:-1]
            if tail not in choices:
                choices.append(tail)
    for index, (verb, choices) in enumerate(complements.items()):
        for person, pronouns in enumerate(PRONOUNS):
            subjects = COORDINATION.get(person, NOUNS.get(person, pronouns))
            subject = subjects[(index + person) % len(subjects)]
            tail = choices[(index * 2 + person) % len(choices)]
            opening = OPENINGS[(index + person) % len(OPENINGS)]
            proper_name = subject.startswith(("Lina ", "Sami ", "Jules ", "Zoé "))
            advanced.append(make_question(verb, person, subject, tail, opening, proper_name))
    return {str(level): list({q["text"]: q for q in bank}.values())
            for level, bank in enumerate((short, intermediate, advanced), 1)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("voice", type=Path, help="Modèle Piper fr_FR-siwis-medium.onnx et sa configuration voisine")
    args = parser.parse_args()
    original = json.loads((ROOT / "phrases.json").read_text(encoding="utf-8"))
    levels = levels_from(original)
    unique = {question["text"]: question for bank in levels.values() for question in bank}
    existing = {question["text"]: question["audio"] for question in original}
    destination = ROOT / "assets" / "audio"
    voice = PiperVoice.load(args.voice)
    revised = []

    for text, question in unique.items():
        if text in existing:
            question["audio"] = existing[text]
        else:
            pronunciation, _ = AUDIO["corrected"](voice, question)
            revised.append((question, pronunciation))

    with tempfile.TemporaryDirectory() as scratch:
        staging = Path(scratch)
        pack_size = AUDIO["PACK_SIZE"]
        for index in range(0, len(revised), pack_size):
            path = staging / f"piper-siwis-niveaux-{index // pack_size:02d}.mp3"
            AUDIO["write_pack"](voice, revised[index:index + pack_size], staging / "piper.wav", path)
            print(path.name, flush=True)
        for path in staging.glob("*.mp3"):
            (destination / path.name).write_bytes(path.read_bytes())

    for bank in levels.values():
        for question in bank:
            question["audio"] = unique[question["text"]]["audio"]
    (ROOT / "niveaux.json").write_text(json.dumps(levels, ensure_ascii=False, separators=(",", ":")) + "\n",
                                     encoding="utf-8")
    print({level: len(bank) for level, bank in levels.items()}, len(revised), "nouveaux enregistrements")


if __name__ == "__main__":
    main()
