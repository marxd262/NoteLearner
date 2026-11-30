# NoteLearner – Design

Stand: 2026-11-30

## 1. Wozu

Ziel ist, dass ich die Noten auf dem Griffbrett in beide Richtungen in unter 1 s finde:

- **Name → Position:** Ich höre oder lese einen Notennamen und finde die Stelle.
- **Position → Name:** Ich sehe eine Stelle und nenne die Note.

Grundlagen kenne ich schon: die 12 Noten, die leeren Saiten, die Sonderregel der B-Saite, Oktaven und die Beziehungen am 5. und 7. Bund.

Die bisherigen Werkzeuge waren Fretboard Forever und ein Anki-Deck. Mit Anki gab es diese Probleme:

1. Das Wissen kam nicht auf dem Griffbrett an. Die Karten fühlten sich losgelöst vom Instrument an.
2. Es war langsam.
3. Die Selbstbewertung ging schlecht, weil ein Maßstab fehlte.
4. Es war nicht nachvollziehbar, wann welche Karte kommt.
5. Wenn die fälligen Karten durch waren, konnte ich nicht weiter üben.

Fretboard Forever habe ich nur 2 Wochen genutzt. Nach 3 Wiederholungen konnte ich die Töne spielen, aber eher als auswendig gelernte Bewegungsfolge. Die Positionen selbst hatte ich nicht wirklich gelernt. Wahrscheinliche Ursachen: zu wenig Übungszeit und die immer gleiche Saitenfolge 6 → 1 → 6.

Das Toolkit läuft lokal im Browser als dauerhaft offener Tab am PC. Die Gitarre steht daneben.

## 2. Ziele, Nicht-Ziele, Anti-Ziele

**Ziele (v1)**
- Startseite mit Karten, die zu den Tools führen.
- **Tool „Karten“** im keybr-Stil:
  - automatische Bewertung über die Antwortzeit,
  - dynamische Zielzeit, Start bei 3 s,
  - systematisches Freischalten,
  - Fokus auf das Schwächste,
  - beliebig lange Sitzungen.
- **Modus „Weak Spots“** auf denselben Karten und Daten.
- **Tool „Drill“**: geführtes Spielen an der echten Gitarre, aufgebaut wie die Schritte von Fretboard Forever (§5.11), mit:
  - Metronom,
  - Auto-Weiter nach Zeit,
  - optional zufälliger Saitenfolge.
- Fortschritt bleibt erhalten, mit JSON-Export und -Import als Backup.
- Das Datenmodell ist offen für andere Stimmungen und Saitenzahlen. In v1 ist nur die 6-saitige Gitarre in Standardstimmung angelegt.

**Nicht-Ziele (v1)**
- Eingabe über Mikrofon und Gitarre: Kommt später.
  - Im Tool „Karten“ als zusätzliche Eingabe auf denselben Karten.
  - Im Tool „Drill“ für Auto-Weiter nach 3 richtigen Durchgängen.
- FSRS oder Anki-artige Tagesplanung: Später nachrüstbar, siehe §5.6.
- Handy- und Tablet-Layout, Konten, Synchronisation, Hosting.
- Bünde über 12 hinaus.
- Töne abspielen.

**Anti-Ziele** (gilt als Fehlschlag, selbst wenn es technisch funktioniert)
- Ich muss selbst bewerten, wie gut eine Antwort war.
- Undurchsichtig, warum welche Karte kommt.
- „Für heute fertig“-Sperre.
- Dieselbe Karte direkt hintereinander.
- Die gemessene Zeit hängt vor allem an der Mausbewegung statt an der Erinnerung.
- Isolierte Karten ohne Bezug zum ganzen Griffbrett.

## 3. Rahmenbedingungen

- Läuft am Windows-PC im Browser, mit Maus und deutscher QWERTZ-Tastatur.
- Ohne Server und ohne Internet. Start durch Öffnen von `dist/index.html` als angepinnter Tab.
- Daten liegen nur im Browser-Speicher (`localStorage`). Gelöschte Browserdaten bedeuten Verlust, deshalb gibt es den Export.

## 4. Ansätze

**Lern-Engine**
- **Gewählt: keybr-Modell.** Die Zeit bewertet automatisch, das Freischalten hängt an einer Sicherheitsschwelle, und die Auswahl ist nach Schwäche gewichtet.
  - Passt zum Ziel Geschwindigkeit, die Sitzung ist endlos, und es gibt keine Selbstbewertung.
- **Verworfen: FSRS (`ts-fsrs`) als Kern.**
  - Optimiert, ob man etwas über Tage behält, nicht die Geschwindigkeit.
  - Plant in Tagen und erzeugt genau die „fertig für heute“-Sperre und die Undurchsichtigkeit, die mich an Anki gestört haben.
- **Später möglich: Hybrid.** FSRS als „Täglicher Check“ für Karten, die schon sitzen.

**Reihenfolge beim Freischalten**
- **Gewählt: C, von Ankern aus.** Neue Positionen liegen nah an Bekanntem, Stammtöne kommen vor ♯/♭, und die Saiten wechseln bewusst.
- **Verworfen: A, Note für Note.** Am Anfang gibt es nur 2–3 verschiedene Antworten.
- **Verworfen: B, Zonen.** Springt zu wenig, und die tiefen Bünde sind teils schon bekannt.

**Wiederholung in der Sitzung**
- **Gewählt:** Karten kommen mehrfach, aber mit mindestens 4 anderen Karten dazwischen.
- Begründung:
  - Wiederholtes Abrufen ist entscheidend fürs Behalten (Karpicke & Roediger 2008).
  - Automatisierung braucht viele Abrufe (Logan 1988).
  - Geballtes Wiederholen bringt wenig (Cepeda et al. 2006).

**Start und Betrieb**
- **Gewählt: A, eine einzige HTML-Datei.** Ohne Server, Tab anpinnen.
- **Verworfen fürs Erste: B, GitHub Pages.** Das ist der spätere Weg, falls das Handy dazukommen soll.

## 5. Entscheidungen im Detail

Mit **(C)** markierte Punkte sind meine Festlegungen als Designer und können korrigiert werden. Alle anderen Punkte sind mit dem Nutzer abgestimmt.

### 5.1 Instrument-Modell

```ts
type Instrument = { id: string; name: string; strings: number[]; frets: number };
// strings: MIDI-Nummern der leeren Saiten, tief → hoch
const GUITAR_6_STD = { id: "gtr6-std", name: "Gitarre 6 (E-Standard)", strings: [40,45,50,55,59,64], frets: 12 };
```

- Tonklasse einer Position: `(strings[s] + fret) % 12`.
- Andere Stimmungen, 7- oder 8-Saiter und Bässe sind nur weitere Einträge in dieser Liste.
- Fortschritt wird pro Instrument-`id` getrennt gespeichert.
- **(C)** Darstellung: Die hohe e-Saite liegt oben, so wie man von oben auf die eigene Gitarre schaut und wie in Tabs.
- **(C)** Bundmarkierungen bei 3, 5, 7, 9 und 12, die 12 doppelt. Bund 0 wird als Sattel-Spalte gezeichnet.

### 5.2 Karten

Es gibt zwei Kartentypen. Beide hängen an einer **Positionsgruppe**, das ist Saite + Tonklasse.

| Typ | Frage | Antwort | Anzahl (6 Saiten, Bund 0–12) |
|---|---|---|---|
| `pos2name` | Ein Punkt auf (Saite, Bund) leuchtet. | Notenname über die Tastatur (§5.5) oder per Klick auf eine von 12 Namens-Schaltflächen | 6 × 13 = 78 |
| `name2pos` | Notenname plus hervorgehobene Saite | Klick auf einen Bund dieser Saite | 6 × 12 = 72 |

- `name2pos` hängt an (Saite, Tonklasse), nicht am Bund. Bei Tonklassen, die auf Bund 0 und Bund 12 liegen, sind beide Klicks richtig. **(C)**
- `pos2name`: C♯ und D♭ gelten beide als richtig.
- `name2pos`: Die Schreibweise der Frage wechselt zufällig 50/50 zwischen ♯ und ♭.
- **(C)** Klicks auf andere Saiten als die hervorgehobene werden ignoriert. Sie zählen weder als Antwort noch als Fehler.
- Karten-ID: `${instrumentId}:${typ}:${saite}:${bund|tonklasse}`.

### 5.3 Messung und Sicherheit

- Die Zeit läuft vom Erscheinen der Frage bis zur letzten Eingabe. Die Rückmeldung danach zählt nicht mit.
- Pro Karte werden die letzten 20 Versuche gespeichert, jeweils `{ ts, ms, correct }`. Dazu kommen Summen (Anzahl, Fehler) und `firstSeen`.
- **(C)** Effektive Zeit eines Versuchs: Ist er richtig, gilt `ms`. Ist er falsch, gilt `max(ms, 2 × Zielzeit)`.
- **(C)** Kartenzeit: exponentiell gleitender Mittelwert über die gespeicherten Versuche, chronologisch, mit α = 0,3.
- **Zwei Zielzeiten**, eine pro Richtung (`pos2name`, `name2pos`). Sie werden unabhängig voneinander eingestellt. Jede Karte rechnet mit der Zielzeit ihrer Richtung. Grund: In `name2pos` steckt immer die Mauszeit.
- **Sicherheit** = `Zielzeit / Kartenzeit`.
  - Eine Karte **sitzt**, wenn die Sicherheit ≥ 1,0 ist und sie mindestens 3 Versuche hat. **(C)**
  - Karten ohne Versuch haben Sicherheit 0.
- Jede Zielzeit ist frei einstellbar in Schritten von 0,1 s, Standard je 3,0 s.
  - „Dynamisch“ heißt: Ich stelle sie selbst herunter, sobald ich mich sicher fühle. Das Tool senkt sie nie automatisch.
  - Die Sicherheit wird bei jedem Anzeigen aus den gespeicherten Versuchen neu berechnet.
  - Wird eine Zielzeit gesenkt, sinken also sofort alle Werte dieser Richtung, und es greift das Sperren aus §5.4.
  - **(C)** Wenn alles freigeschaltet ist und alle Karten sitzen, zeigt das Tool einen Hinweis: „Alles sitzt bei X s. Zielzeit senken?“

### 5.4 Freischalten (Variante C)

- **Jede Richtung hat ihren eigenen Fortschritt.** Beide Richtungen nutzen dieselbe Reihenfolge, zählen aber getrennt.
- Freigeschaltet wird in **Positionen** (Saite, Bund).
  - In `pos2name` schaltet eine Position ihre eigene Karte frei.
  - In `name2pos` schaltet sie die Karte ihrer Gruppe frei. Ist die Gruppe schon frei, etwa weil Bund 12 auf Bund 0 folgt, ändert sich nichts an den Karten.
- Die Reihenfolge erzeugt eine reine Funktion `unlockOrder(instrument)` deterministisch:
  1. **Startmenge, sofort frei:** Bund 0 und Bund 12 aller Saiten, also 12 Positionen in 6 Gruppen. Beide kenne ich schon. **(C)**
  2. **Anker, einzeln freigeschaltet:** Bund 5, dann Bund 7 auf allen Saiten. Anker sind von der Regel „Stammtöne zuerst“ ausgenommen, zum Beispiel ist H-Saite Bund 7 = F♯.
  3. **Rest:** Stammtöne vor ♯/♭. Innerhalb dessen aufsteigend nach Abstand zum nächsten Ankerbund (0, 5, 7, 12).
  4. **Gleichstand:** Die nächste Position wird so gewählt, dass ihre Saite sich von den beiden zuletzt gewählten unterscheidet. Dabei wird gierig vorgegangen: zuerst nach Saitenabstand zur vorherigen Saite, dann tiefe vor hohen Bünden.
- **(C)** Die Saitenregel ist eine Heuristik. Wichtig ist nur, dass die Folge springt und reproduzierbar ist.
- **Freischalten (pro Richtung):** Wenn **alle** freigeschalteten Karten **dieser Richtung** sitzen, wird die **erste noch gesperrte Position in `unlockOrder`** frei. Pro Durchgang kommt genau eine Position dazu. **(C)**
  - Weil immer die erste Lücke gefüllt wird, kommen wieder gesperrte Positionen von selbst vor ganz neuen zurück.
  - Eine wieder hinzugefügte Karte hat zunächst niedrige Sicherheit. Die Gewichtung in §5.6 rückt sie deshalb in den Fokus, bis sie wieder sitzt.
- **Sperren (pro Richtung, automatisch):** Wird die Zielzeit einer Richtung **gesenkt**, werden genau die freigeschalteten Karten gesperrt, die bei der neuen Zielzeit **nicht sitzen**.
  - Karten, die noch sitzen, bleiben frei, auch wenn eine Karte davor in der Reihenfolge gesperrt wurde.
  - Die Startmenge (Bund 0 und 12) wird nie gesperrt. Damit gibt es immer mindestens 6 Gruppen, und die Sperr-Regel aus §5.6 kann nie leer laufen.
  - Bei `name2pos` werden mit einer Gruppen-Karte alle Positionen dieser Gruppe gesperrt. Kommt eine davon zurück, ist die Karte wieder frei.
  - **(C)** Gesperrt wird nur beim Senken der Zielzeit, nicht beim normalen Üben. Würde eine abgerutschte Karte sofort gesperrt, könnte ich sie nicht mehr üben, und schon ein einzelner Fehler würde das Freigeschaltete ständig hin und her springen lassen.
  - Die gesammelten Versuche bleiben beim Sperren erhalten.
  - Der Richtungsfilter (§5.7) bestimmt nur, was abgefragt wird. Er ändert nicht, wie freigeschaltet wird.
- Die Reihenfolge ist im UI als Liste sichtbar, eine Spalte pro Richtung, mit Markierungen für erledigt, aktuell und kommend.

### 5.5 Eingabe Position → Name (Tastatur)

| Eingabe | Ergebnis |
|---|---|
| `C` `D` `E` `F` `G` `A` `B` | Stammton, sofort gewertet. Die Groß-/Kleinschreibung wird ignoriert, nur die Shift-Taste (`event.shiftKey`) zählt, damit Caps Lock Stammtöne liefert. |
| `#` dann Buchstabe | ♯ |
| `Shift` + Buchstabe | ♯ |
| `-` dann Buchstabe | ♭ |
| `Backspace` / `Esc` bei offenem Vorzeichen | Vorzeichen verwerfen |

- Ein offenes Vorzeichen wird angezeigt, etwa als „♭ _“.
- Die Zeit stoppt beim letzten Tastendruck.
- Ungültige Kombinationen gelten als falsche Antwort, zum Beispiel E♯ oder F♭ als enharmonische Varianten. **(C)**
- Die Namens-Schaltflächen bleiben zum Klicken da.

### 5.6 Auswahl der nächsten Karte

- **Pool:** alle freigeschalteten Karten der aktiven Richtungen.
- **Sperre:** Karten, deren Positionsgruppe unter den letzten 4 gezeigten Karten war, sind gesperrt. Das gilt für beide Richtungen, damit die eine Richtung die andere nicht verrät.
  - Bei kleinem Pool wird die Sperre auf `Gruppen − 1` verkürzt.
- **Fehler:** Eine falsch beantwortete Karte kommt erzwungen nach dem Sperr-Abstand wieder, also nach 4 anderen Karten, bei kleinem Pool nach `Gruppen − 1`. So kann die Auswahl nie leer laufen.
- **Gewichtung** **(C)**, zufällig gezogen nach `w`:
  `w = clamp(1 / max(Sicherheit, 0,05), 0,2, 5) × (1 + Fehler der letzten 5) × (1 + min(Tage seit zuletzt gesehen / 7, 2))`
  - Der letzte Faktor deckt das Vergessen über die Tage ab, ohne Tagesplanung.
  - Neu freigeschaltete Karten haben Sicherheit 0 und kommen damit schnell dran.
- **Später möglich:** FSRS ergänzen. Die gespeicherten Versuche mit Zeitstempel reichen dafür als Grundlage.

### 5.7 Sitzung, Rückmeldung, Ansicht

- **Sitzung:** Space startet und pausiert, Esc beendet. Die Sitzung ist endlos.
- **Richtungsfilter:** beide (Standard), nur `pos2name` oder nur `name2pos`.
- **Nach jeder Antwort** zeigt das Griffbrett kurz die richtige Stelle **und alle Stellen dieser Tonklasse** auf dem ganzen Griffbrett.
  - Bei richtiger Antwort dauert das ~800 ms, bei falscher ~1500 ms, dann auch mit meiner Antwort markiert. **(C)**
  - Danach geht es automatisch weiter. Eine Taste überspringt die Rückmeldung.
- **Immer sichtbar:**
  - Zielzeit,
  - Zeit der letzten Antwort,
  - Sicherheit der aktuellen Karte nach der Antwort,
  - Fortschritt beim Freischalten pro Richtung, zum Beispiel „Bild → Name: 14 / 78 frei“.
- **Übersicht:** Heatmap des Griffbretts, getrennt nach Richtung. Jede Position ist nach Sicherheit eingefärbt, gesperrte Positionen sind grau.
  - Das löst das Anki-Problem, dass ich nicht sehen konnte, wo ich stehe.

### 5.8 Modus „Weak Spots“

- Nutzt dieselben Karten und Daten wie das Tool „Karten“.
- Der Pool sind die **N schwächsten** freigeschalteten Karten der aktiven Richtungen, sortiert nach Sicherheit aufsteigend. **(C)**
  - Standard ist N = 10, Minimum N = 5.
  - Der Pool wird vor jeder Karte neu berechnet. Eine Karte, die nach einem Fehler erzwungen wiederkommt, kommt auch dann, wenn sie inzwischen aus dem Pool gefallen ist.
- Es wird nichts freigeschaltet. Sperre, Fehler-Wiederholung und Rückmeldung funktionieren wie in §5.6 und §5.7.
- Die Versuche fließen in dieselbe Statistik ein.

### 5.9 Speicherung

- Ein einziger `localStorage`-Schlüssel `notelearner.v1`:
  `{ version: 1, settings: { targetMs: { pos2name, name2pos }, directions, weakN, instrumentId }, unlocked: { [instrumentId]: { pos2name: number[], name2pos: number[] } }, cards: { [cardId]: { attempts: [...≤20], total, wrong, firstSeen } } }`
- `unlocked` ist die einzige Quelle dafür, was freigeschaltet ist: pro Richtung die Menge der freigeschalteten Positionen, als Indizes in `unlockOrder`. Geändert wird sie nur durch das Freischalten und Sperren aus §5.4.
- Export und Import als JSON-Datei auf der Startseite. Beim Import wird vor dem Überschreiben nachgefragt.
- Die Größe bleibt durch die 20 Versuche pro Karte begrenzt, bei rund 150 Karten unter 200 KB.

### 5.10 Seiten und Technik

- **Technik:** Vite + TypeScript, ohne UI-Framework. `vite-plugin-singlefile` erzeugt eine einzige `dist/index.html`. Vitest für die Logik.
- **Routing über den Hash:**
  - `#/` ist die Startseite mit Karten: „Drill“, „Karten (Lernen)“, „Weak Spots“ und „Fortschritt“ (die Heatmap). Dazu Export und Import.
  - `#/drill`, `#/karten`, `#/weak`, `#/fortschritt`.
- Das Griffbrett wird als SVG gezeichnet, über die volle Breite.
- **Tests** für die reinen Funktionen:
  - Tonklasse,
  - Kartenerzeugung für 6 und 7 Saiten,
  - `unlockOrder` (deterministisch, Stammtöne zuerst, keine gleiche Saite direkt hintereinander, soweit möglich),
  - Sicherheit und Mittelwert,
  - Freischalten und Sperren: Die erste Lücke wird zuerst gefüllt, nach dem Senken bleiben sitzende Karten frei, und die Startmenge wird nie gesperrt,
  - Sperre und Fehler-Wiederholung bei der Auswahl,
  - Eingabe-Parser,
  - Drill:
    - Erzeugung der Saitenfolge (Original und zufällig ohne direkte Wiederholung, auch über Durchgangsgrenzen hinweg),
    - Paarbildung,
    - Mischen.
- **Betrieb:** `npm run dev` zum Entwickeln. `npm run build`, danach `dist/index.html` öffnen und den Tab anpinnen.

### 5.11 Tool „Drill“ (Fretboard-Forever-Stil)

Ich spiele an der echten Gitarre. Das Tool gibt Ton, Saite und Takt vor. Es prüft nicht, ob ich richtig spiele. Das kommt später über das Mikrofon.

**Schritte** (Aufbau wie Fretboard Forever; Saite 1 = hohe e-Saite, Saite 6 = tiefe E-Saite, n = Saitenzahl des Instruments)

| Schritt | Töne | Ablauf pro Ton | Metronom | Hinweis im Tool |
|---|---|---|---|---|
| 1 | 7 Stammtöne | ein **Durchgang**: Saite 6 → 1, dann 2 → 6 (2n − 1 = 11 Schläge) | nein, eigenes Tempo | Griffbrett zeigt alle Stellen des Tons (Bund 0–12). Schalter „Notennamen“ beschriftet das ganze Griffbrett. „Weiter nach 3× fehlerfrei“ |
| 2 | 7 Stammtöne | wie 1 | ja | leeres Griffbrett. „Weiter nach 3× fehlerfrei“ |
| 3 | 10 Vorzeichen-Namen (C♯ D♭ D♯ E♭ F♯ G♭ G♯ A♭ A♯ B♭) | wie 1 | ja | „Weiter nach 3× fehlerfrei“ |
| 4 | 9 Paare aus Stammtönen | Ton 1 auf Saite 6 → 1, dann Ton 2 auf Saite 1 → 6 (2n = 12 Schläge pro Paar) | ja | „Weiter, wenn es sich leicht anfühlt“ |
| 5 | Stammtöne ohne Ende | jeder Ton ein halber Durchgang (n Schläge), die Richtung wechselt pro Ton (6 → 1, 1 → 6, …) | ja | „Ohne Fehler durchspielen“ |
| 6 | – | Tempo-Seite: Regler und Hinweis „Schritte 2–5 mit höherem Tempo wiederholen, Ziel 80 BPM“, dazu eine Schaltfläche „Zu Schritt 2“ | – | – |

- **Reihenfolge:** Bei jedem Start eines Schritts neu gemischt (Fisher-Yates).
  - Oben steht die Reihe der kommenden Töne, der aktuelle hervorgehoben, so wie bei Fretboard Forever.
  - In Schritt 5 wird nach jeder Runde aus 7 Tönen neu gemischt. **(C)** Dabei steht nie derselbe Ton zweimal direkt hintereinander.
- **(C) Paare in Schritt 4:** 9 zufällige Paare aus zwei verschiedenen Stammtönen, neu gezogen beim Start des Schritts.
  - Vom Nutzer bestätigt: Ton 1 läuft abwärts über die Saiten, Ton 2 aufwärts.
- **Saitenfolge** (Schalter, gilt in allen Schritten):
  - **Original:** wie in der Tabelle.
  - **Zufällig:** Gleiche Anzahl Schläge pro Ton, aber die Saite pro Schlag ist zufällig. Dieselbe Saite kommt nie zweimal direkt hintereinander, auch nicht beim Wechsel zum nächsten Ton.
    - Pro Durchgang aus 11 Schlägen kommt jede Saite mindestens einmal vor. **(C)**
    - **(C)** In Schritt 1 gibt es keinen Takt. Dort zeigt das Tool stattdessen die ganze zufällige Saitenfolge des Durchgangs als Zahlenreihe (zum Beispiel „4 1 5 2 6 3 …“), die man im eigenen Tempo abspielt.
- **Anzeige:**
  - großer aktueller Ton,
  - **große Saitenangabe** („Saite 4“),
  - die aktuelle Saite auf dem Griffbrett hervorgehoben, in beiden Saitenfolgen,
  - Schlag-Anzeige.
  - **(C)** Auch im Original-Modus ist die Saite hervorgehoben, damit man bei 80 BPM nicht den Faden verliert.
- **Metronom:**
  - Web Audio mit Vorausplanung, damit es im Hintergrund-Tab und unter Last nicht schwankt.
  - Tempo 30–200 BPM, Schritte von 1 BPM. Standard 40.
  - Betonter Klick auf dem ersten Schlag jedes Durchgangs bzw. Tons. **(C)**
  - 4 Schläge Einzählen vor dem Start. **(C)**
- **Auto-Weiter** (optional, standardmäßig aus):
  - Schritte 2–5: nach **N Durchgängen** zum nächsten Ton. N ist 1–10, Standard 3. Angezeigt wird zusätzlich die Dauer in Sekunden beim aktuellen Tempo.
    - Gewechselt wird immer an der Grenze eines Durchgangs, also im Takt.
    - Bei Schritt 4 zählt ein Paar als Durchgang. Bei Schritt 5 ist ohnehin immer Auto-Weiter aktiv.
  - Schritt 1: nach **X Sekunden**, 5–120 s, Standard 30 s.
  - Ohne Auto-Weiter wechselt man von Hand.
- **Tastatur:**
  - `Space` startet und stoppt,
  - `←` / `→` wechselt zum vorherigen / nächsten Ton,
  - `PgUp` / `PgDn` wechselt zum vorherigen / nächsten Schritt,
  - `R` schaltet die Saitenfolge um. **(C)**
- **Gespeichert** in `settings.drill`:
  - aktueller Schritt,
  - BPM,
  - Saitenfolge,
  - Auto-Weiter (an/aus, N, X).
  - Die gemischte Reihenfolge wird nicht gespeichert.
- Der Drill nutzt dasselbe Instrument-Modell (§5.1). Durchgangslänge und Saitenzahl ergeben sich aus `strings.length`.

## 6. Dem Builder überlassen

- Visuelle Gestaltung im Detail: Farben, Typografie, Layout der Startkarten.
- Interne Modulstruktur.
- Genaue Darstellung der Heatmap.
- Gleichstands-Regeln innerhalb der in §5.4 genannten Heuristik.

## 7. Risiken

- `localStorage` unter `file://`: Chrome und Edge teilen den Speicher für alle `file://`-Seiten.
  - Für dieses eine Tool ist das unkritisch.
  - Wenn ich Browserdaten lösche, ist der Fortschritt weg. Dagegen hilft nur der Export.
- Die Mauszeit bleibt bei `name2pos` drin. Abmildern lässt sich das mit großen Klickflächen. Ganz weg ist sie erst mit dem Mikrofon.

## 8. Später (Reihenfolge offen)

1. Mikrofon-Eingabe: Tonhöhe per Autokorrelation oder YIN, Tonklasse plus Saite plausibilisieren.
   - Im Tool „Karten“ als zusätzliche Eingabe.
   - Im Tool „Drill“ als Auto-Weiter nach 3 richtigen Durchgängen.
2. Weitere Instrumente und Stimmungen in der Auswahl. Bünde bis 24.
3. FSRS-„Täglicher Check“.
4. GitHub Pages und Handy-Layout.
5. Git-Repository: auf Wunsch des Nutzers vorerst nicht.

## 9. Offen

- Nichts. Das Dokument wurde am 2026-11-30 vom Nutzer freigegeben.

## 10. Nachtrag 2026-11-30: Bestätigen, Auswertung, Verlauf

Vom Nutzer freigegeben. Wo dieser Nachtrag frühere Abschnitte ändert, gilt der Nachtrag.

### 10.1 Weiter erst nach Bestätigung (ändert §5.7)

- Nach jeder Antwort, ob richtig oder falsch, wartet die Sitzung, bis ich bestätige: `Space` oder der Knopf „Weiter“.
  - Andere Tasten und Klicks aufs Griffbrett tun in dieser Phase nichts.
  - `Esc` beendet die Sitzung auch in dieser Phase.
- Die Checkbox **„Auto-Weiter“** stellt das alte Verhalten wieder her: weiter nach 800 ms bei richtiger und 1500 ms bei falscher Antwort. Sie wird in `settings.autoNext` gespeichert, Standard ist aus.

### 10.2 Auswertung unter dem Griffbrett (in der Warte-Phase)

- **Überblick pro aktiver Richtung** (nur im Modus „Karten“):
  - „x / N frei“,
  - **nächste Position** (Saite, Bund, Note) oder „Alles freigeschaltet“,
  - **was fehlt**: die freigeschalteten Karten dieser Richtung, die noch nicht sitzen, jeweils mit Sicherheit und geschätzten fehlenden Antworten,
  - **voraussichtlich** „in ca. N Antworten“ oder „noch nicht absehbar“.
- **Schätzung**:
  - Pro Karte, die nicht sitzt, ist das Tempo `p` der Median der letzten 5 richtigen Zeiten.
  - Gibt es kein `p` oder ist `p ≥ Zielzeit`, ist die Karte nicht absehbar.
  - Sonst wird der Mittelwert mit `p` fortgeschrieben, bis die Karte sitzt (Sicherheit ≥ 1 und ≥ 3 Versuche), höchstens 100 Schritte. Das ergibt `needed(c)`.
  - Gesamt: `ceil(Σ needed / Anteil)`. Der Anteil ist das Gewicht der fehlenden Karten am Gewicht des ganzen Pools, nach der Gewichtung aus §5.6.
  - Ist eine fehlende Karte nicht absehbar, ist es auch das Gesamtergebnis.
- **Kleines Griffbrett** für die Richtung der gerade beantworteten Karte:
  - frei = eingefärbt nach Sicherheit,
  - gesperrt = grau,
  - die nächste Position umrandet.
- **In Weak Spots** gibt es stattdessen das kleine Griffbrett und die Liste der aktuellen schwachen Karten mit ihrer Sicherheit.

### 10.3 Popup beim Hovern

- Gilt für das kleine Griffbrett und die Heatmaps auf der Fortschrittsseite.
- Inhalt:
  - Note, Saite, Bund, Richtung,
  - Sicherheit, Kartenzeit, Anzahl Versuche, Fehlerquote, zuletzt gesehen.
- Dazu zwei kleine SVG-Liniendiagramme über alle Versuche:
  - Antwortzeit mit einer Linie bei der Zielzeit, falsche Versuche rot,
  - Sicherheit nach jedem Versuch, mit einer Linie bei 1,0.
- Ohne Diagramm-Bibliothek.

### 10.4 Voller Verlauf (ändert §5.3 und §5.9)

- **Alle Versuche** werden gespeichert, die Grenze von 20 entfällt.
- **Gespeichert** wird kompakt als `[ts in s, ms, 1|0]`. Im Speicher bleibt es `{ ts, ms, correct }`. Die Speicherversion ist 2.
- **Ältere Daten** (Version 1 mit Objekt-Versuchen) werden beim Laden und Importieren automatisch übernommen.
- **Füllstand:**
  - Ab 80 % von 5 000 000 Zeichen zeigt die Startseite eine Warnung mit Hinweis auf den Export.
  - Schlägt das Speichern fehl, erscheint ein sichtbarer Hinweis, statt die Sitzung kaputtzumachen.

## 11. Nachtrag: Sprache und Notennamen

Vom Nutzer gewählt: Variante a, zunächst nur Deutsch und Englisch.

- **Zwei getrennte Einstellungen**, beide auf der Startseite und beide gespeichert:
  - `settings.lang` (`de` | `en`, Standard `de`) stellt alle Texte um.
  - `settings.naming` (`en` | `de` | `solfege`, Standard `en`) stellt die Notennamen um.
- **Benennungen:**
  - `en`: C D E F G A B.
  - `de`: C D E F G A H, B steht für B♭.
  - `solfege`: Do Re Mi Fa Sol La Si.
- **Tastatur je Benennung:**
  - `en`: wie in §5.5.
  - `de`: `h` = H und `b` = B (B♭). B nimmt kein Vorzeichen, `-` und `h` ergibt B.
  - `solfege`: Ziffern `1`–`7`, Vorzeichen nur über `#` und `-` davor.
- **Weitere Sprachen:** Jede Sprache ist ein eigenes Wörterbuch in `src/ui/i18n.ts`. Eine neue Sprache braucht nur dort einen Eintrag und eine Option in `LANG_NAMES`.

## 12. Nachtrag: Übungszeit (Stoppuhr, Timer, Auto-Erfassung)

Vom Nutzer freigegeben.

- **Leiste:** Sie schwebt zentriert 16 px über dem unteren Rand und ist minimalistisch gestaltet. Sie enthält, in dieser Reihenfolge:
  - Auto-Schalter mit Punkt, der leuchtet, solange gezählt wird,
  - „Heute“,
  - Stoppuhr (▶/⏸, ↺),
  - Timer (Schnellwahl 5/10/15/20 min, ▶/⏸, ↺),
  - Einklapp-Knopf.
- **Einklappen:** Eingeklappt ist sie eine Pille („● 24:10 heute“). Hover öffnet die Leiste, Maus weg klappt sie wieder ein. Der Zustand wird gespeichert.
- **Auto-Erfassung**, an/aus, Standard an. Ein Aktivitäts-Ping kommt von:
  - Karten / Weak Spots: Frage gestellt, Antwort gegeben,
  - Drill: jeder gespielte Schlag, Ton-Wechsel in Schritt 1, Auto-Weiter-Sekunden.

  Pings im Abstand von höchstens 60 s im selben Werkzeug verlängern dieselbe Phase. Sonst beginnt eine neue.
- **Timer-Ende:** kurzer Ton und ein einmaliges Aufleuchten.
- **Protokoll:**
  - Ein Eintrag besteht aus Start, Ende und Werkzeug (`drill` | `karten` | `weak` | `other`). Gespeichert wird er kompakt als `[s, s, i]`.
  - Laufende Stoppuhr oder Timer werden beim Werkzeugwechsel und alle 30 s ins Protokoll geschrieben. Direkt anschließende Einträge desselben Werkzeugs werden zusammengelegt.
- **Zählen:**
  - Pro Werkzeug zählt die Vereinigung der Zeiten. Überlappen sich Auto-Erfassung und Stoppuhr, zählt die Zeit nur einmal.
  - „Sonstiges“ ist Stoppuhr- oder Timer-Zeit auf der Start- oder Fortschrittsseite.
- **Neu laden:**
  - Laufende Uhren laufen nach dem Neuladen weiter, wenn die letzte Speicherung höchstens 5 min her ist.
  - Liegt sie länger zurück, ist die Uhr beim letzten gespeicherten Stand pausiert. So zählt ein geschlossener Tab keine Stunden.
- **Startseite, Bereich „Übungszeit“:**
  - Heute und Woche als Summe,
  - 7 Tagesbalken, nach Werkzeug gestapelt (Hover zeigt die Minuten),
  - die Wochensumme pro Werkzeug.
- **Größe:** etwa 220 KB im Jahr. Es wird nicht gekürzt.

## 13. Nachtrag: IndexedDB mit Object Stores

Vom Nutzer freigegeben.

- **Datenbank** `notelearner`, Version 1, mit drei Stores:
  - `attempts`: `{ id↑, cardId, ts, ms, correct }`, Indizes `cardId` und `ts`. Nur angehängt, nie geändert.
  - `practice`: `{ id↑, start, end, tool }`, Indizes `start` und `tool`. Einträge werden bei Verlängerung per `put` aktualisiert.
  - `state`: `{ key, value }` für die Schlüssel `settings`, `unlocked`, `cardMeta` (Summen und `firstSeen` pro Karte), `clocks` (Stoppuhr, Timer, `lastSeen`), `lastExport` und `migratedAt`.
- **Im Speicher** bleibt das bisherige `AppState`, und gerechnet wird weiter synchron.
  - Beim Start wird alles einmal geladen.
  - Beim Speichern werden nur die Änderungen geschrieben: neue Versuche, neue oder geänderte Phasen, dazu die kleinen `state`-Einträge. Das geschieht in einer Transaktion, kurz gebündelt (250 ms). Beim Verlassen der Seite wird sofort geschrieben.
- **Import:** leert alle Stores und schreibt den Stand neu. **Export:** bleibt im bisherigen JSON-Format, alte Backups bleiben importierbar.
- **Übernahme:**
  - Ist die Datenbank leer und gibt es einen Stand im localStorage, wird er übernommen und zurückgelesen.
  - Erst wenn die Anzahl der Versuche übereinstimmt, wird der localStorage-Eintrag gelöscht. Der Zeitpunkt wird als `migratedAt` vermerkt.
- **Rückfall:** Lässt sich IndexedDB nicht öffnen, läuft die App wie bisher auf localStorage.
- **Tabs:** Nach jedem Schreiben geht eine Nachricht über `BroadcastChannel("notelearner")`. Andere Tabs laden den Stand dann neu.
- **Daten-Tab:**
  - Speicherort, belegter Platz und Kontingent laut `navigator.storage.estimate()`.
  - Die Stores mit Anzahl, ältestem und neuestem Eintrag.
  - Schema-Version und Zeitpunkt der Übernahme.
  - Die Neustart-Prüfung und das Backup wie bisher.
  - Die 5-MB-Warnung gilt nur noch im Rückfall auf localStorage.

**Änderung zu §12 (vom Nutzer gewünscht):** Die Ruhezeit der Auto-Erfassung beträgt 15 s statt 60 s. Eine bewusste Pause beendet die laufende Phase sofort. Als bewusste Pause zählen: Space-Pause oder Esc in Karten und Weak Spots, das Stoppen von Metronom oder Countdown im Drill und der Wechsel der Seite bzw. des Werkzeugs.

## 14. Nachtrag: Zonen-Karten und Auswahl der Kartentypen

Vom Nutzer freigegeben.

- **Kartentyp `zone`:** Note und Zone, gefragt in der Richtung Name → Griffbrett.
  - Zonen sind 0–3, 3–6, 5–8, 7–10 und 9–12. Das ergibt 60 Karten mit der Kennung `${inst}:zone:${i}:${pc}`.
  - Beantwortet ist die Frage, wenn alle Stellen der Note in der Zone angeklickt sind. Die Zeit läuft bis zum letzten Fund.
  - Ein Klick auf eine falsche Note in der Zone wird rot markiert, und der Versuch zählt als falsch. Klicks außerhalb der Zone werden ignoriert.
  - Zielzeit: Name-→-Bild-Zielzeit × Zahl der Stellen.
- **Freigabe:** Eine Zonen-Karte ist frei, wenn alle ihre Stellen in Name → Bild frei sind.
  - Zonen-Karten halten das Freischalten neuer Positionen nicht auf.
  - Sie haben eigene Zeiten und eine eigene Sicherheit und erscheinen in den Weak Spots.
- **Kartentypen:** `settings.cardTypes` ist eine Teilmenge von {`pos2name`, `name2pos`, `zone`} mit mindestens einem Eintrag. Sie ersetzt `directions` (alte Werte werden übernommen) und wird über ein Auswahlfeld mit Häkchen eingestellt.
- **Anzeige:**
  - In der Auswertung steht „Zonen: x / 60 frei“ mit den schwächsten Zonen.
  - In Fortschritt › Noten gibt es eine Zonen-Tabelle mit 12 × 5 Feldern, eingefärbt nach Sicherheit, mit Popup.
- **Gitarre per Mikrofon:** ~~wird ein eigener, späterer Modus.~~ Überholt: ein Schalter in Karten und Drill, siehe `2026-11-30-gitarre-eingabe-design.md`.
