# NoteLearner

Lerntool für die Töne auf dem Gitarrengriffbrett. Läuft komplett lokal im Browser – kein Server, kein Konto; der Lernstand bleibt im Browser (IndexedDB).

- **Drill** – sechs Schritte mit Metronom: einen Ton auf allen Saiten finden, im Takt, mit Vorzeichen, in Paaren, ohne Pause. Die Töne einer Runde lassen sich anklicken oder mit ← → wechseln.
- **Karten** – Position → Name und Name → Position, neue Töne werden nach und nach freigeschaltet.
- **Weak Spots** – übt gezielt die langsamsten und fehlerhaftesten Stellen.
- **Fortschritt** – Heatmap, Übungszeit, Verlauf und Datenübersicht.
- **Gitarre als Eingabe** (optional) – statt der Tastatur die echte Gitarre spielen, per Audio-Interface oder USB-Gerät (getestet mit einem Line 6 Helix LT). Mit Noise-Gate, Stimmgerät und einer Testseite unter *Fortschritt › Gitarre*. Im Drill wertet die App jeden Schlag aus und zeigt, was gespielt wurde.

Oberfläche auf Deutsch und Englisch, helles und dunkles Design.

## Starten

Voraussetzung: [Node.js](https://nodejs.org) 22 oder neuer.

```sh
npm install
npm run build
```

Danach `dist/index.html` im Browser öffnen (Chromium-Browser oder Firefox) und den Tab anpinnen. Die Datei ist eigenständig und lässt sich auch einzeln weitergeben.

Für die Gitarren-Eingabe fragt der Browser nach dem Mikrofon-Zugriff; als Eingang das Audio-Interface wählen.

## Entwickeln

| Befehl | Zweck |
|---|---|
| `npm run dev` | Entwicklungsserver mit Live-Reload |
| `npm test` | Tests (Vitest) |
| `npx tsc --noEmit -p .` | Typprüfung |

Unter Windows die Tests aus einem Pfad mit großem Laufwerksbuchstaben starten (`C:\…`, nicht `c:\…`).

Aufbau: `src/core` (Lernstand, Statistik, Speicher), `src/drill` (Metronom, Abläufe, Bewertung), `src/audio` (Tonerkennung), `src/ui` (Seiten). Die Design-Dokumente liegen in [`docs/design`](docs/design).

## Lizenz

[GPL-3.0-or-later](LICENSE)
