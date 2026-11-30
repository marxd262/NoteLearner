export type Instrument = { id: string; name: string; strings: number[]; frets: number };

/** strings: MIDI numbers of the open strings, low → high. */
export const GUITAR_6_STD: Instrument = {
  id: "gtr6-std",
  name: "Gitarre 6 (E-Standard)",
  strings: [40, 45, 50, 55, 59, 64],
  frets: 12,
};

export const INSTRUMENTS: Instrument[] = [GUITAR_6_STD];

export const NATURAL_PCS = [0, 2, 4, 5, 7, 9, 11];

/** en: C D E F G A B · de: C D E F G A H with B = B♭ · solfege: Do Re Mi Fa Sol La Si */
export type Naming = "en" | "de" | "solfege";
const NAMES: Record<Naming, { sharp: string[]; flat: string[] }> = {
  en: {
    sharp: ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"],
    flat: ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"],
  },
  de: {
    sharp: ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "H"],
    flat: ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B", "H"],
  },
  solfege: {
    sharp: ["Do", "Do♯", "Re", "Re♯", "Mi", "Fa", "Fa♯", "Sol", "Sol♯", "La", "La♯", "Si"],
    flat: ["Do", "Re♭", "Re", "Mi♭", "Mi", "Fa", "Sol♭", "Sol", "La♭", "La", "Si♭", "Si"],
  },
};

export function pitchClass(inst: Instrument, string: number, fret: number): number {
  return (inst.strings[string] + fret) % 12;
}

export function isNatural(pc: number): boolean {
  return NATURAL_PCS.includes(pc);
}

export function noteLabel(pc: number, pref: "sharp" | "flat", naming: Naming = "en"): string {
  return NAMES[naming][pref][pc];
}

/** Display number: 1 = highest string. */
export function stringNumber(inst: Instrument, string: number): number {
  return inst.strings.length - string;
}
