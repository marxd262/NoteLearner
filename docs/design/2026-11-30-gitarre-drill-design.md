# Gitarre im Drill – Design (Phase 2b)

Stand 2026-11-30. Setzt die Gitarren-Eingabe aus `2026-11-30-gitarre-karten-design.md` und `2026-11-30-gitarre-gate-kopfzeile-design.md` fort, die beim Nutzer am Helix ohne Fehlerkennung laufen. Der Drill ist in `2026-11-30-notelearner-design.md` §5.11 beschrieben.

## 1. Warum

Im Drill spielt man an der Gitarre, aber die App prüft heute nicht, ob der richtige Ton kommt. Das automatische Weiter läuft rein nach Zeit oder Anzahl der Durchgänge. Mit der Gitarre als Eingabe soll der Drill:
- zeigen, ob der richtige Ton auf der richtigen Saite kam, und bei einem Fehler, **was gespielt wurde**,
- erst weitergehen, wenn die Töne sitzen (fehlerfreie Durchgänge),
- das Timing zeigen, ohne es zu bewerten.

## 2. Ziele, Nicht-Ziele, Anti-Ziele

**Ziele**
- Mit „Eingabe: Gitarre“ prüft der Drill in den Schritten 1–5 jeden geforderten Ton.
- **Schritt 1** bekommt ein **optionales Metronom**. Ohne Metronom **folgt** die App dem Spieler.
- **Bei einem falschen Ton** zeigt die App, was gespielt wurde: rote Stelle auf der Saite und „gespielt: C₃“.
- **Auto-Weiter mit Gitarre:** Es geht nach N **fehlerfreien** Durchgängen weiter.
- **Timing:** Der Versatz zum Schlag (zu früh oder zu spät) wird angezeigt, aber **nicht gewertet** (Nutzerentscheidung C).
- **Zusammenfassung:** Am Ende einer Runde zeigt die App Durchgänge und Fehler, zum Beispiel „3 Durchgänge, 2 Fehler: C♯ auf Saite 3, F auf Saite 5“.

**Nicht-Ziele**
- **Kein Einfluss auf den Lernstand** (Nutzerentscheidung A). Drill-Versuche landen nicht in Karten-Statistik, Freischaltung oder Weak Spots.
- Keine Timing-Wertung und keine Kalibrierung in dieser Phase.
- Schritt 6 (Tempo-Seite) bekommt keine Gitarre.
- Keine Akustik-Gitarre, auch keinen Schutz davor, dass das Mikrofon den Metronom-Klick hört.

**Anti-Ziele**
- **Der Metronom-Klick oder ein nachklingender Ton wird als gespielter Ton gewertet.**
- **Ein Ton zählt für den falschen Schlag.**
- **Fehlerhafte Messung blockiert den Fortschritt.** Ohne Gitarren-Signal läuft der Drill weiter wie heute und bleibt nicht hängen.
- **Das Layout springt** beim Umschalten oder pro Schlag.

## 3. Rahmenbedingungen

- **Was gilt:** alles aus den Vorgänger-Specs (keine neue Abhängigkeit, `file://` in Zen, de/en, beide Designs, Tokens, keine Bundnummern, das Layout bleibt stehen).
- **Bestehende Bausteine:**
  - Drill: `src/ui/drill.ts`, `src/drill/metronome.ts` (Web-Audio-Vorausplanung, eigener AudioContext), `src/drill/timeline.ts` (`DrillTimeline`, `COUNT_IN = 4`), `src/drill/sequence.ts`.
  - Gitarre: `openSaved`, `GuitarAnswers` (Anschlag über Gate, Auswertefenster von 150 ms mit `accepts`), `createGateMeter`, Mini-Tuner in `session.ts`, `settings.answerInput`, `settings.input` (Gerät, Kanal, Gate).
- **Messwerte:** Erkennung im Median 43 ms. Firefox meldet `outputLatency` als 0, der Wert ist also unzuverlässig.

## 4. Ansätze (Builder-Wahl, vom Nutzer überlassen)

| | Ansatz | Abwägung |
|---|---|---|
| **gewählt** | **Schlagzeiten über `AudioContext.getOutputTimestamp()` auf `performance.now()` umrechnen.** Die Anschlagzeiten liegen schon auf dieser Uhr. Fehlt die Methode, gilt `performance.now() + (t − currentTime) × 1000`. | Enthält die Ausgabe-Verzögerung, soweit der Browser sie kennt, und kommt ohne Kalibrierung aus. |
| | Umrechnung nur über `currentTime` beim Einplanen | Einfacher, ignoriert aber die Ausgabe-Verzögerung immer. |
| **gewählt** | **Reiner Baustein `BeatJudge`** (`src/drill/beat-judge.ts`): bekommt Schläge (Zeit und erwartete MIDI-Noten) und Antworten (MIDI-Note und Zeit) und liefert pro Schlag das Ergebnis | Ohne Browser testbar. `drill.ts` übernimmt nur das Verdrahten und die Anzeige. |
| | Wertung direkt in `drill.ts` | `drill.ts` ist schon groß, und Timing-Fälle wären schwer zu testen. |
| **gewählt** | **Reiner Baustein `FollowSequence`** für Schritt 1 ohne Metronom | Weiterspringen und das Zählen fehlerfreier Durchgänge sind testbar. |

## 5. Verhalten

### 5.1 Schalter, Kopfzeile, Mikrofon

- In der Kopfzeile des Drills steht derselbe Umschalter **„Eingabe: Tastatur | Gitarre“** wie in Karten. Er setzt dieselbe Einstellung `settings.answerInput`, gilt also überall.
- Mit **Tastatur** läuft der Drill unverändert wie heute.
- Mit **Gitarre** steht unter der Kopfzeile dieselbe **Pegelleiste** wie in Karten: Signal-Punkt, Gerät, Pegel mit Gate-Griff, Gate-Wert und Mini-Tuner. Sie nutzt dasselbe Gate, und ihr Platz ist immer reserviert.
- **Mikrofon:**
  - Es öffnet sich wie in Karten, sobald die Eingabe auf Gitarre steht, schon vor dem Start.
  - Es schließt beim Umschalten auf Tastatur und beim Verlassen der Seite.
  - Fehler beim Öffnen stehen in der Statuszeile des Drills, mit einem Link auf Fortschritt › Gitarre. Der Drill bleibt ohne Prüfung bedienbar.
- **Bauteile:** Pegelleiste und Tuner werden aus `session.ts` in ein gemeinsames Bauteil herausgelöst, das beide Seiten nutzen. Ein Vorschlag dafür ist `src/ui/guitar-meter-row.ts`, die interne Aufteilung entscheidet der Builder.

### 5.2 Erwarteter Ton

- Zu jeder Position im Drill gehören ein Ton (`pc`) und eine Saite. Richtig ist jede MIDI-Note `inst.strings[s] + f` mit `f` in 0…`inst.frets` und `(open + f) % 12 === pc`. Bund 0 und 12 klingen eine Oktave auseinander und gelten beide.
- Das Auswertefenster aus `GuitarAnswers` (150 ms) bekommt diese Prüfung als `accepts`. Ein Streifer der Nachbarsaite wird damit verziehen.

### 5.3 Mit Metronom (Schritte 2–5 und Schritt 1 mit Metronom)

- **Schlagfenster:** Jeder Schlag mit Ton (nicht das Einzählen) hat ein Fenster von **½ Schlag davor bis ½ Schlag danach**, gemessen an seiner Zeit auf der `performance.now()`-Uhr.
- **Zuordnung:**
  - Der **erste Anschlag** im Fenster eines Schlags ist seine Antwort, nach Anwendung des Auswertefensters.
  - Weitere Anschläge im selben Fenster werden ignoriert.
  - Ein Anschlag zählt nie für zwei Schläge.
- **Ergebnis pro Schlag:**
  - **richtig:** grün, die Note passt.
  - **falsch:** rot, eine andere Note.
  - **nichts:** grau, kein Anschlag im Fenster.
- **Entschieden** wird ein Schlag, sobald seine Antwort da ist oder sein Fenster endet.
- **Anzeige pro Schlag:**
  - Die Schlag-Punkte (`[data-beats]`) färben sich nach dem Ergebnis.
  - **Timing (Variante C):** Ein kleiner Strich am Punkt zeigt den Versatz der Antwort zum Schlag, links für zu früh und rechts für zu spät, bis ±½ Schlag. Er wird nicht gewertet. Die genaue Optik bestimmt der Builder.
  - **Bei falsch:**
    - Die gespielte Stelle auf der **geforderten Saite** wird rot markiert, falls der Ton dort liegt.
    - Neben der Saitenangabe steht „gespielt: C₃“, mit der Oktave als Tiefziffer.
    - Beides bleibt bis zum nächsten Schlag stehen.
- **Fehlerfreier Durchgang:** Ein Durchgang ist fehlerfrei, wenn alle seine Schläge „richtig“ sind. Auch „nichts“ zählt als Fehler.
- **Auto-Weiter mit Gitarre:**
  - Es geht weiter nach **N fehlerfreien Durchgängen in Folge** (`ds.autoCycles`, Standard 3). Ein Fehler setzt die Folge auf 0 zurück.
  - Gewechselt wird wie bisher an der Grenze eines Durchgangs.
  - Schritt 5 bleibt endlos.
  - Ohne Auto-Weiter wird gewertet und angezeigt, aber von Hand weitergeschaltet.
- **Schritt 1 mit Metronom:**
  - Ein Schalter **„Metronom“** in Schritt 1, Standard aus, gespeichert in `settings.drill.step1Metronome`.
  - Ist er an, läuft Schritt 1 im Ablauf von Schritt 2: Einzählen, pro Schlag eine Saite, Saitenfolge nach Einstellung, Tempo aus `ds.bpm`.
  - Die Hilfe von Schritt 1 bleibt: Alle Stellen des Tons sind auf dem Griffbrett sichtbar, der Schalter „Notennamen“ ebenfalls.
  - Das Auto-Weiter mit Metronom läuft auch ohne Gitarre nach N Durchgängen.

### 5.4 Schritt 1 ohne Metronom: die App folgt

- Angezeigt wird wie bisher die Saitenfolge des Durchgangs. Die aktuelle Saite ist hervorgehoben.
- Mit Gitarre:
  - Jeder Anschlag (nach dem Auswertefenster) wird an der aktuellen Saite gemessen.
  - **Richtig:** Die Markierung springt zur nächsten Saite.
  - **Falsch:** Die Markierung bleibt, und die Anzeige „gespielt: …“ erscheint wie in §5.3.
- Ein Durchgang ist **fehlerfrei**, wenn er ohne falschen Anschlag zu Ende gespielt wurde.
- **Auto-Weiter mit Gitarre:** nach N fehlerfreien Durchgängen in Folge (`ds.autoCycles`) statt nach X Sekunden. Ohne Gitarre bleibt es bei X Sekunden.

### 5.5 Zusammenfassung

- **Während des Laufs** steht in der Statuszeile „fehlerfrei in Folge: 2 / 3“.
- **Beim Stoppen** (Space oder Esc) oder bei einem **Wechsel des Tons oder Schritts** schreibt die App eine Zusammenfassung in die Statuszeile, zum Beispiel „3 Durchgänge, 2 Fehler: C♯ auf Saite 3, F auf Saite 5“.
  - Sie listet höchstens 5 Fehler, zusammengefasst nach Ton und Saite.
  - Fehlerfrei lautet sie „3 Durchgänge, keine Fehler“.
- Die Zusammenfassung wird **nicht gespeichert** (Nutzerentscheidung A).

### 5.6 Sonderfälle

- **Kein Signal** (Pegel unter dem Gate, Gerät getrennt): Die Schläge werden grau („nichts“), der Drill läuft weiter.
- **Gerät getrennt:** Das Metronom läuft weiter. Die Statuszeile zeigt den Text der Testseite und ab dann keine Wertung mehr.
- **Tempo ändern während des Laufs:** Schläge ab dem Wechsel nutzen das neue Fenster. Ein laufender Durchgang zählt nicht als fehlerfrei.
- **Ton wechseln von Hand** (← oder →) oder Schritt wechseln: Die Folge fehlerfreier Durchgänge beginnt bei 0. Die Zusammenfassung bis dahin wird angezeigt.
- **Schlag während des Einzählens:** wird nicht gewertet.

## 6. Datenmodell

- `settings.drill.step1Metronome: boolean`, Standard `false`, wird normalisiert.
- Sonst werden **keine Daten** gespeichert, weder Versuche noch Drill-Statistik.

## 7. Tests (was belegt werden muss)

- **`BeatJudge`:**
  - Der richtige Ton genau auf dem Schlag, ±200 ms davor oder danach, und ein Ton außerhalb von ±½ Schlag.
  - Ein falscher Ton liefert die gespielte Note und den Versatz.
  - Ohne Anschlag ist der Schlag „nichts“.
  - Zwei Anschläge in einem Fenster: Der erste zählt, der zweite ist kein Ergebnis für den nächsten Schlag.
  - Ein Anschlag genau zwischen zwei Schlägen fällt deterministisch in eines der beiden Fenster (das Fenster ist halboffen).
  - Ein fehlerfreier Durchgang erfordert alle Schläge „richtig“.
- **Uhrenabgleich:** `getOutputTimestamp` gemockt und als Ersatz der Weg über `currentTime`.
- **`FollowSequence`:**
  - Richtig springt weiter, falsch bleibt stehen und meldet den gespielten Ton.
  - Fehlerfreie Durchgänge werden gezählt, und ein Fehler setzt die Folge zurück.
  - Nach N fehlerfreien Durchgängen kommt das Signal zum Weiterschalten.
- **Drill-Seite in happy-dom** mit gemockten Deps und Fake-Metronom:
  - Der Umschalter teilt `settings.answerInput` mit Karten.
  - Die Pegelleiste ist da und behält ohne Gitarre ihren Platz.
  - Schritt 1 mit Metronom-Schalter und Speicherung.
  - Rote Stelle und „gespielt: …“ bei einem falschen Ton.
  - Auto-Weiter nach N fehlerfreien Durchgängen und Rücksetzen bei einem Fehler.
  - Die Zusammenfassung beim Stoppen.
  - Ohne Signal läuft der Drill weiter.
  - Beim Verlassen schließt das Mikrofon.
- **Browser:**
  - Mit einer Test-Tondatei, die im Takt anschlägt: grüne Schläge, plausibler Versatz.
  - Mit falschen Tönen: rote Schläge und „gespielt: …“.
  - Die Höhe der Seite bleibt gleich.

## 8. Dem Builder überlassen

- Die Optik des Versatz-Strichs, der roten Markierung und der Zusammenfassung, innerhalb von Brief und Tokens.
- Die interne Aufteilung beim Herauslösen der Pegelleiste.
- Die genauen Texte (de/en).

## 9. Risiken

- **Uhrenabgleich und Latenz:** Ohne Kalibrierung kann der angezeigte Versatz systematisch verschoben sein. Er wird deshalb nur angezeigt und nicht gewertet (Variante C). Eine Kalibrierung ist eine spätere Option.
- **Hohes Tempo:** Bei 200 BPM liegen 300 ms zwischen den Schlägen, das Fenster ist also ±150 ms. Das Auswertefenster von 150 ms reicht dann bis zum nächsten Schlag. Der Builder stellt sicher, dass die Antwort trotzdem dem Schlag ihres Anschlags gehört.
- **Zwei Audio-Kontexte** (Metronom und Mikrofon): Beide laufen nebeneinander. Das Metronom gibt kein Signal in den Gitarren-Eingang (Helix über USB).
