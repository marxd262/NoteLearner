# <img src="logo/notelearner-mark.svg" width="32" height="32" alt=""> NoteLearner

A practice tool for learning the notes on the guitar fretboard. It runs entirely in your browser: no server, no account. Your progress is stored locally in the browser (IndexedDB).

- **Drill**: six steps with a metronome. Find one note on every string, play it in time, then with sharps and flats, in pairs and without pauses. Click a note of the current round or use ← → to switch.
- **Cards**: position → name, text → name (the position in words, like "string 3 · fret 5"), name → position, zones and all of a note (every place of a note on frets 0–12), with new notes unlocked step by step. Several ways to ask the same note build more paths to it in memory. With keyboard input you also hear each answer: a calibrated electric guitar plays the note of the place (can be switched off in the settings).
- **Weak Spots**: practises the spots where you are slowest or make the most mistakes.
- **Progress**: heatmap, practice time, history and an overview of your data.
- **Guitar input** (optional): play your real guitar instead of using the keyboard, through an audio interface or a USB device (tested with a Line 6 Helix LT). It includes a noise gate, a tuner and a test page under *Progress › Guitar*. In the drill the app judges every beat and shows what you played.

The interface is available in English and German, with light and dark themes.

## Getting started

**Online:** [marxd262.github.io/NoteLearner](https://marxd262.github.io/NoteLearner/). Nothing to install, and progress stays in your browser. After the first visit it also works offline, and your browser can install it like an app. The online version and a local copy keep separate progress; move it with export/import under *Progress › Data*.

**Local copy:** requires [Node.js](https://nodejs.org) 22 or newer.

```sh
npm install
npm run build
```

Then open `dist/index.html` in your browser (Chromium-based or Firefox) and pin the tab. The file is self-contained, so you can also pass it on on its own.

For guitar input the browser asks for microphone access. Choose your audio interface as the input.

## Development

| Command | Purpose |
|---|---|
| `npm run dev` | Development server with live reload |
| `npm test` | Tests (Vitest) |
| `npx tsc --noEmit -p .` | Type check |

On Windows, run the tests from a path with an uppercase drive letter (`C:\…`, not `c:\…`).

Layout: `src/core` (learning state, statistics, storage), `src/drill` (metronome, sequences, judging), `src/audio` (pitch detection), `src/ui` (pages). Design documents (in German) are in [`docs/design`](docs/design).

## License

[GPL-3.0-or-later](LICENSE)
