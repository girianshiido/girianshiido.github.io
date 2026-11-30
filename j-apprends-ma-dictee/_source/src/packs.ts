import dictee6 from "../packs/dictee-6.json";
import dictee2 from "../packs/dictee-2.json";
import dictee3 from "../packs/dictee-3.json";

export const PACKS: Pack[] = [dictee6, dictee2, dictee3];
type PackEntry = (typeof dictee6.words)[number] & { legacyPrefix?: string };
export type Pack = Omit<typeof dictee6, "words"> & { words: PackEntry[] };
export type VariantId = "syllables" | "letters";
export const VARIANT_ORDER: VariantId[] = ["syllables", "letters"];
export const SERIES_SIZE = 6;

const LABELS = { syllables: "Morceaux syllabiques", letters: "Toutes les lettres" };
const FIXED_SEPARATORS = /^[ ’-]$/u;

export function isSeparator(text: string) {
  return FIXED_SEPARATORS.test(text);
}

function makeVariant(id: VariantId, tokens: string[], audio: (index: number, text: string) => string) {
  const pieces: string[] = [];
  const clips: string[] = [];
  const slots = tokens.map((text) => {
    if (isSeparator(text)) return text;
    const index = pieces.length;
    pieces.push(text);
    clips.push(audio(index, text));
    return index;
  });
  return { id, label: LABELS[id], pieces, clips, slots };
}

export function makeWordCards(pack: Pack) {
  return pack.words.map((entry) => {
    const syllables = entry.parts.split("|");
    const word = syllables.join("");
    const prefix = `audio/${pack.id}/${entry.id}`;
    return {
      entryId: entry.id,
      word,
      previousWord: `${entry.legacyPrefix ?? ""}${word}`,
      group: entry.group,
      image: `illustrations/${pack.id}/${entry.id}.webp`,
      audio: `${prefix}/mot.wav`,
      variants: [
        makeVariant("syllables", syllables, (index) => `${prefix}/s${index + 1}.wav`),
        makeVariant("letters", [...word], (_, letter) => `audio/lettres/${letter.toLowerCase().codePointAt(0)}.wav`),
      ],
    };
  });
}
