import { type Naming, noteLabel } from "./instrument";

export type KeyIn = { key: string; shiftKey: boolean; repeat: boolean; ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean };
export type InputState = { pending: -1 | 0 | 1 }; // 1 = ♯, -1 = ♭
export type InputResult = {
  state: InputState;
  handled: boolean;
  answer?: { pc: number | null; label: string }; // pc null = not a valid spelling (E♯, B♯, F♭, C♭ …)
};

// German: h = B natural, b = B♭ (already altered, so it takes no accidental). Solfège: digits 1–7.
const KEYS: Record<Naming, Record<string, number>> = {
  en: { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 },
  de: { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, h: 11, b: 10 },
  solfege: { "1": 0, "2": 2, "3": 4, "4": 5, "5": 7, "6": 9, "7": 11 },
};
const SIGN = { 1: "♯", 0: "", [-1]: "♭" } as Record<number, string>;
const INVALID_PCS = { 1: [4, 11], [-1]: [5, 0] } as Record<number, number[]>; // E♯ B♯ / F♭ C♭

export function parseKey(state: InputState, ev: KeyIn, naming: Naming = "en"): InputResult {
  if (ev.ctrlKey || ev.altKey || ev.metaKey) return { state, handled: false }; // browser shortcuts (Ctrl+F …) are not answers
  if (ev.repeat) return { state, handled: true };
  if (ev.key === "#") return { state: { pending: 1 }, handled: true };
  if (ev.key === "-") return { state: { pending: -1 }, handled: true };
  if ((ev.key === "Backspace" || ev.key === "Escape") && state.pending !== 0)
    return { state: { pending: 0 }, handled: true };
  const key = ev.key.toLowerCase();
  const map = KEYS[naming];
  if (ev.key.length !== 1 || !(key in map)) return { state, handled: false };
  const acc = state.pending !== 0 ? state.pending : ev.shiftKey && naming !== "solfege" ? 1 : 0;
  const done = (answer: InputResult["answer"]): InputResult => ({ state: { pending: 0 }, handled: true, answer });
  const base = map[key];
  if (naming === "de" && key === "b") return done(acc === 0 ? { pc: 10, label: "B" } : { pc: null, label: `B${SIGN[acc]}` });
  if (naming === "de" && key === "h" && acc === -1) return done({ pc: 10, label: "B" });
  const label = noteLabel(base, "sharp", naming) + SIGN[acc];
  return done({ pc: INVALID_PCS[acc]?.includes(base) ? null : (base + acc + 12) % 12, label });
}
