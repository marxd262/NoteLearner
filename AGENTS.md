# AGENTS.md

Guide for AI coding agents working on NoteLearner. Read this before changing code. For what the app does, see [README.md](README.md); for why it behaves the way it does, see the design documents in [docs/design](docs/design) (German).

## What this is

A fretboard-note trainer that runs entirely in the browser. `npm run build` produces one self-contained `dist/index.html` (via `vite-plugin-singlefile`) that users open from disk over `file://`. There is no server and no backend, and the app has no runtime dependencies. Everything must keep working from `file://`, so do not use ES-module workers, fetch calls to local files, or anything else that needs an origin.

Stack: TypeScript (strict), Vite, Vitest with happy-dom, plain DOM and template strings. There is no framework, so do not add one.

## Commands

```sh
npm install
npm test                 # vitest run — the whole suite, ~460 tests
npx tsc --noEmit -p .    # type check (tests do not type-check)
npm run build            # dist/index.html
npm run dev              # dev server
```

- **Windows:** run Vitest from a path with an uppercase drive letter (`cd C:/dev/...`); started from `c:/...` the suite fails.
- Run all three (tests, tsc, build) before you call a change done.
- Every push to `main` runs `.github/workflows/pages.yml`: type check, tests, build, then deploy `dist/` to GitHub Pages. A red suite blocks the deploy.

## Layout

| Folder | Responsibility |
|---|---|
| `src/main.ts` | Boot, hash router (`#/`, `#/drill`, `#/karten`, `#/weak`, `#/fortschritt[/zeit, /daten, /gitarre]`), debounced saving, cross-tab sync via `BroadcastChannel` |
| `src/core/` | Pure logic: state and migration (`store.ts`), IndexedDB/localStorage persistence (`db.ts`, `persist.ts`), attempt statistics (`stats.ts`), card selection (`select.ts`), unlock order (`unlock.ts`), practice-time log (`practice.ts`), instrument model (`instrument.ts`) |
| `src/drill/` | Drill engine: string sequences (`sequence.ts`), beat timeline (`timeline.ts`), Web Audio metronome (`metronome.ts`), beat judging (`beat-judge.ts`, `beat-clock.ts`), step-1 follow mode (`follow.ts`), round summary (`tally.ts`) |
| `src/audio/` | Guitar input: device opening (`input.ts`, `open-saved.ts`), YIN pitch detection (`pitch.ts`), pluck/onset tracking with noise gate (`note-tracker.ts`), turning plucks into answers (`guitar-answers.ts`), synthetic test signals (`test-signals.ts`) |
| `src/ui/` | Pages and widgets. A page is `(root, app) => cleanup`; see the `Page` and `App` types in `main.ts` |
| `src/styles.css` | The single stylesheet with all design tokens (see below) |
| `public/` | Copied next to `index.html` unchanged: `sw.js` (service worker, network first), `manifest.webmanifest`, `icons/*.png`. Registered by `src/ui/pwa.ts` only on https/localhost, never on `file://` or in the dev server |
| `scripts/make-icons.mjs` | Renders `public/icons/*.png` from the logo shapes (Node built-ins only); run it after changing the logo |
| `logo/` | SVG marks: `notelearner-mark-mono.svg` is imported with `?raw` by `src/ui/logo.ts` (home mark and favicon, recoloured to the accent); `notelearner-mark.svg` is the full-colour mark used in the README |

Logic lives in `core/`, `drill/` and `audio/` with no DOM access, and is tested directly. `ui/` wires it to the DOM.

## Conventions

- **Tests first.** Each behaviour change gets a failing test, then the fix. UI tests mount a page into happy-dom and drive it with real key events and clicks (`window.dispatchEvent(new KeyboardEvent("keydown", …))`). Audio and timing are faked:
  - Fake `AudioContext`: its `currentTime` is driven by the test, and `getOutputTimestamp` maps context seconds to ms.
  - Fake input whose `read()` returns `tone(hz)` or silence.
  - Fake `raf`, plus `vi.useFakeTimers()`.
  - See `src/ui/drill-guitar.test.ts` for the full harness. Use `seededRng` from `core/testutil.ts` for deterministic shuffles.
- **Every user-visible string goes through `src/ui/i18n.ts`** with both `de` and `en`. The `en` dictionary is typed against `de`, so a missing key fails tsc. Note names go through `label(pc, pref)`, which respects the user's naming setting (English, German H/B, solfège).
- **Styling:** use the tokens in `:root` of `styles.css`:
  - Spacing: `--space-*` on a 4 px grid.
  - Type and radius: `--fs-*`, `--radius-*`.
  - Colour: `--text/--text2/--muted`, `--accent`, `--ok/--bad`, `--line*`.
  - Light and dark are each authored explicitly (`[data-theme]` plus `prefers-color-scheme`); never invert one to get the other.
  - Chrome stays neutral graphite with one pearl-blue accent; colour belongs to the fretboard and data.
  - No gradients on chrome, glows, emoji or uppercase labels.
  - Icons come from `src/ui/icons.ts` (one stroke family).
- **New CSS** is appended near related rules. Global `button` styles are strong (height, background, inset shadow), so reset them explicitly for text-like buttons (see `.queue button`).
- **Comments** explain why, in one line. Code and comments are in English, and UI copy is in both languages.
- **No new dependencies** for things a few lines of code can do.
- **Persistence:**
  - `AppState` (`core/store.ts`) is versioned. `loadState` migrates and normalizes untrusted input field by field.
  - Never drop user progress silently: corrupt data is backed up under `notelearner.v1.corrupt-<ts>`.
  - Attempts are stored compactly as `[ts, ms, correct, flags]`.

## Domain notes that are easy to get wrong

- **Strings are indexed 0 = low E (string 6) … 5 = high e (string 1).** UI labels use guitar numbering via `stringNumber()`.
- **Drill passes (steps 1–3)** go `6 5 4 3 2 1 2 3 4 5` (10 beats), and the next pass starts on 6 again, so no string is played twice in a row at the seam. Step 4 is `6→1` then `1→6` (12 beats, two notes); step 5 is one half pass per note, alternating direction. `cycleLen()` in `ui/drill.ts` must match `cycleStrings()` in `drill/sequence.ts`.
- **Card kinds vs directions:** `CardKind` is `pos2name | text2name | name2pos | zone | allnote`, but only `pos2name`/`name2pos` are a `Direction` with their own unlock list and target. `text2name` (the position in words) has its own statistics, unlocks with `pos2name` and uses its target, like `zone` follows `name2pos`. Use `unlockedIdsFor()` and `KEYBOARD_ONLY` instead of indexing by kind. Area cards (`zone`, and `allnote` = every place of a note on frets 0–12) share one `ZoneCard` shape and the `isArea()` check; both unlock when all their places are free in name → position. With the guitar, `allnote` goes string by string from low E, because pitch alone cannot tell strings apart and the same pitch lies on up to three strings there.
- **Sound on answers:** `src/audio/guitar-voice.ts` renders the note of a place (calibrated Karplus-Strong string, tanh drive, eight biquads). Its numbers are measured on a real guitar recording (design doc `docs/design/2026-12-01-ton-beim-antworten-design.md` §6) — do not retune them by ear without a new recording. `src/ui/voice.ts` plays one note at a time with 30 ms fades and stays silent without Web Audio. Karten plays only with keyboard input (a guitar's microphone would hear the speaker) and silences on the next question, pause, end and leaving.
- **Rounds:** a round is one shuffled set: 7 naturals (steps 1, 2, 5), the accidentals (step 3) or 9 pairs (step 4); `roundSize()` gives the size. The drill shows the current round as buttons (`DrillTimeline.round(i)`), and `jumpTo(item, fromBeat)` rewrites the future from a beat on.
- **Guitar answers:**
  - Only plucks count, not sustained notes. A pluck is a rise over the gate (armed only after the level was ≥ 6 dB below it) or a jump ≥ 12 dB.
  - The input ignores the first 300 ms after opening (`WARMUP_MS`), and an answer window of 150 ms (`WINDOW_MS`) prefers notes that would be accepted, so a ringing previous note or a brushed neighbour string does not count as a wrong answer.
  - The gate is user-configurable and defaults to `GATE_DB` (−50 dB).
- **Drill timing:** metronome beats are scheduled on the `AudioContext` clock, plucks arrive in `performance.now()` time. Convert with `ctxToPerfMs` (`drill/beat-clock.ts`), which falls back when a fresh context reports `performanceTime === 0`. `BeatJudge` assigns a pluck to the nearest beat (half-open windows; ties go to the later beat) and waits `GRACE_MS` before declaring a beat "none".
- **Guitar vs keyboard times:** guitar answers are slower by nature. Stats keep the real time, but compare through `effectiveMs()`, which scales by the ratio of the keyboard target to the guitar target (`setGuitarScale`).
- **Audio devices:** `getUserMedia` is opened with echo cancellation, noise suppression and auto-gain off, and up to 32 channels with one analyser per channel (multi-channel USB interfaces such as the Line 6 Helix expose the guitar on one channel). The saved device is found again by id, then by label. Open the input before the user starts a drill so the level meter and tuner work beforehand.

## Verifying UI changes

Unit tests cover behaviour, so check layout in a real browser after visual changes: build, open `dist/index.html`, and try both themes.

For guitar input without a guitar, Chromium can play a WAV file as the microphone:

```
--use-fake-device-for-media-stream --use-fake-ui-for-media-stream --use-file-for-fake-audio-capture=<plucked-note>.wav
```

Playwright with these flags works well for scripted checks.

## Working style expected here

- Make the smallest complete change; finish every caller, test and translation it touches.
- Ask before changing behaviour the user did not ask for; propose with a recommendation.
- Do not commit or push unless asked.
