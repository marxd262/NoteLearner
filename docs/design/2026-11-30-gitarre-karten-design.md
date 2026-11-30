# Gitarre in Karten – Design (Phase 2a)

Stand 2026-11-30. Setzt `2026-11-30-gitarre-eingabe-design.md` fort: Phase 1 (Testseite) ist fertig und gemessen (§9a dort), §10 dort ist die Vorstufe dieses Dokuments.

Phase 2b (Drill mit Mikrofon) kommt danach als eigenes Design. Das Timing gegen den Takt braucht eigene Entscheidungen.

## 1. Warum

Mit Klicken und Tippen trainiert man das Erkennen. Das Ziel ist, den Ton **mit der Hand auf dem Griffbrett** zu finden. Deshalb sollen dieselben Karten (Name → Position und Zonen) auch gespielt beantwortet werden können. Lernstand und Statistik bleiben dabei ein einziger.

Die Messung in Phase 1 zeigt: Die Erkennung dauert im Median 43 ms, bei Pegeln um −18 dBFS. Firefox liefert vom Helix LT nur einen Kanal, die Erkennung war damit trotzdem zuverlässig.

## 2. Ziele, Nicht-Ziele, Anti-Ziele

**Ziele**
- Ein Schalter **„Eingabe: Tastatur / Gitarre“** in Karten. Weak Spots nutzt dieselbe Seite.
- Mit Gitarre kommen nur Name → Position und Zonen dran.
- Ein gemeinsamer Lernstand mit eigener Zielzeit für die Gitarre.
- Eine Korrektur bei falscher Erkennung: ein Klick aufs Griffbrett in der Auswertung.
- Weiter zur nächsten Frage ohne Tastatur: Auto-Weiter mit einstellbarem Timer und ablaufendem Balken. Space geht immer.

**Nicht-Ziele**
- Drill mit Mikrofon (Phase 2b).
- Weiter durch Anschlagen.
- Fußschalter oder MIDI vom Helix.
- Akustik-Gitarre: Rauschschwelle und Schutz vor dem Klick kommen später.
- Unterscheidung gleicher Tonhöhen auf verschiedenen Saiten. Das geht technisch nicht, siehe §8.

**Anti-Ziele**
- Ein Ton, der von der vorigen Antwort nachklingt, beantwortet die neue Frage.
- Die Gitarre verfälscht die Tastatur-Statistik oder umgekehrt, sodass das Freischalten stockt oder Weak Spots sich mit gekonnten Karten füllt.
- Mit Gitarre in der Hand muss man nach jeder Antwort zur Tastatur greifen.
- Das Mikrofon bleibt nach dem Verlassen der Seite offen.
- Das Layout springt beim Umschalten oder während einer Frage.

## 3. Rahmenbedingungen

- Alles aus `2026-11-30-gitarre-eingabe-design.md` §3 gilt weiter: keine neue Abhängigkeit, Sprachfilter aus, `file://` in Zen.
- Wiederverwendet werden `openInput` (`src/audio/input.ts`), `NoteTracker` (`src/audio/note-tracker.ts`), `positionsFor` (`src/audio/pitch.ts`) und `settings.input` mit Gerät und Kanal aus der Testseite.
- **Speicher:** IndexedDB, Store `attempts` mit den Zeilen `{ cardId, ts, ms, correct }`. `IdbStore` schreibt Deltas und hängt bisher nur neue Versuche an. Für die Korrektur muss ein vorhandener Versuch geändert werden können (§5.7). Für Export und localStorage gilt ein kompaktes Format pro Versuch.
- **Brief:**
  - Prinzipien 1–5 gelten.
  - Die Regel „Nach jeder Antwort wird auf Bestätigung gewartet, Auto-Weiter nur per Checkbox“ bleibt. Neu ist, dass die Checkbox im Gitarren-Modus beim ersten Mal vorausgewählt ist (§5.4).
  - Die Korrektur ist eine bewusste Ausnahme von „keine Selbsteinschätzung“: Sie berichtigt einen Messfehler, nicht die eigene Leistung. Die Zeit bleibt gemessen.

## 4. Ansätze (Builder-Wahl, vom Nutzer überlassen)

| | Ansatz | Abwägung |
|---|---|---|
| **gewählt** | **Eigenes Modul `GuitarAnswers`**, das aus den `NoteTracker`-Frames Antwort-Ereignisse macht (§5.2). Die Karten-Seite abonniert es. | Ohne Browser testbar und für den Drill wiederverwendbar. Etwas mehr Struktur. |
| | Logik direkt in `session.ts` | Weniger Dateien, aber `session.ts` ist schon groß, und die Regeln wären nur über die ganze Seite testbar. |
| **gewählt** | **Umrechnung beim Rechnen:** Gespeichert wird die echte Zeit plus die Eingabe. Für Sicherheit und Freischalten zählt eine Gitarren-Zeit als `ms × Tastatur-Ziel / Gitarren-Ziel`. | Die vorhandene Statistik bleibt unverändert. Ändert man eine Zielzeit, wird die Historie neu gedeutet. Das ist heute schon so. |
| | Getrennte Statistik je Eingabe | Vom Nutzer ausgeschlossen (gemeinsamer Lernstand). |
| **gewählt** | **Weiter-Balken als CSS-Animation** (`scaleX` 1 → 0 über die Wartezeit), Pause über `animation-play-state` | Kein JavaScript pro Bild. Bei „Weniger Bewegung“ bleibt der Balken stehen, der Timer läuft trotzdem. |

## 5. Verhalten

### 5.1 Schalter und Einstellungen

- **Wo:** In der oberen Leiste von Karten (und Weak Spots) steht ein Umschalter **Eingabe [Tastatur | Gitarre]**, als zwei Segmente.
- **Gitarre an:**
  - Ein Feld **„Zielzeit Gitarre [5] s“** erscheint neben den beiden anderen Zielzeiten. Bereich und Schritte wie bei diesen.
  - Darunter erscheint eine Statuszeile: ein Punkt (grau ohne Signal, `--ok` über der Rauschschwelle), der Gerätename und „hört: A₂“.
- **Kartentypen:**
  - Mit Gitarre ist Position → Name in der Auswahl ausgegraut, mit dem Hinweis „nur mit Tastatur“.
  - Wären danach keine Typen mehr übrig, wird Name → Bild gewählt.
  - Die Auswahl der Tastatur bleibt gespeichert und gilt wieder nach dem Zurückschalten.
- **Gespeichert:**
  - `settings.answerInput: "keyboard" | "guitar"`, Standard `"keyboard"`.
  - `settings.targetMs.guitar`, Standard 5000.
  - `settings.autoNextBy` (§5.4).

### 5.2 Antworten aus dem Mikrofon (`GuitarAnswers`)

- **Mikrofon:**
  - Es öffnet sich, sobald Karten mit Eingabe Gitarre startet. Der Start per Space oder Klick zählt als Nutzergeste.
  - *Geändert 2026-11-30 (Nutzerwunsch):* Das Mikrofon öffnet sich schon beim Öffnen der Seite mit Gitarre und beim Umschalten auf Gitarre, damit man vor der ersten Frage stimmen und die Erkennung prüfen kann. Fragen kommen weiter erst mit Space. Hält der Browser das Audio zurück, startet es beim ersten Klick oder Tastendruck.
  - Es schließt beim Verlassen der Seite und beim Umschalten auf Tastatur.
  - Gerät und Kanal kommen aus `settings.input`, mit derselben Suche über den Namen wie auf der Testseite.
- **Fehler beim Öffnen:**
  - Der Grund steht an Stelle der Frage, mit denselben Texten wie auf der Testseite und einem Link auf Fortschritt › Gitarre.
  - Der Schalter bleibt auf Gitarre. Ein erneuter Start versucht es noch einmal.
- **Gerät getrennt:** Die Seite pausiert und zeigt den Text „Gerät getrennt“.
- **Eine Antwort ist ein stabil erkannter Ton**, der **nach dem Zeigen der Frage** entsteht, und zwar
  - nach einem **Anschlag** (Pegelsprung ≥ 12 dB, wie im `NoteTracker`), der nach `shownAt` liegt, **oder**
  - als **Tonwechsel**: eine stabile Note, die sich von der Note unterscheidet, die beim Zeigen der Frage stabil war. Das fängt das Neuanschlagen ab, wenn der alte Ton noch so laut klingt, dass der Sprung unter 12 dB bleibt.
  - Was beim Zeigen der Frage schon klingt und gleich bleibt, ist **keine** Antwort.
  - *Überholt 2026-11-30:* Der Tonwechsel zählt nicht mehr, nur noch Anschläge. Neu sind Noise-Gate und Auswertefenster, siehe `2026-11-30-gitarre-gate-kopfzeile-design.md` §5.2–5.3.
- **Gemessene Zeit:**
  - Mit Anschlag: Zeitpunkt des Anschlags minus `shownAt`. Das entspricht dem Moment, in dem die Saite angeschlagen wurde.
  - Ohne Anschlag (Tonwechsel): Zeitpunkt der stabilen Note minus `shownAt`.
  - rAF-Zeitstempel und `performance.now()` laufen auf derselben Uhr.

### 5.3 Name → Position und Zonen

- **Name → Position:**
  - Die **erste** Antwort entscheidet, wie ein Klick (Nutzerentscheidung A).
  - Richtig ist die Antwort, wenn ihre MIDI-Note `inst.strings[card.string] + f` für ein `f` aus `card.frets` ergibt. Bund 0 und 12 klingen eine Oktave auseinander und gelten beide.
  - Ist die Antwort falsch und liegt der gehörte Ton auf der gefragten Saite (Bund 0–12), wird er dort als „wrong“ markiert. Andernfalls steht er nur in der Auswertung.
- **Zonen:** Sie laufen wie beim Klick.
  - Jede Antwort, deren MIDI-Note eine noch offene Stelle der Zone trifft, markiert diese Stelle als gefunden. Die Reihenfolge ist beliebig, eine Wiederholung wird ignoriert.
  - **Anderer Notenname:** Die Antwort zählt als Fehlversuch. Die Stellen dieser MIDI-Note innerhalb der Zone werden rot markiert. Gibt es keine, kommt der Ton in die Liste „gehört“ der Auswertung. Die Frage läuft weiter.
  - **Richtiger Name in falscher Oktave**, also eine Stelle außerhalb der Zone: wird ignoriert (Nutzerentscheidung).
  - Der Versuch endet, wenn alle Stellen gefunden sind. Richtig ist er nur ohne Fehlversuch. Die Zeit läuft bis zur letzten Stelle.
- **Klicks aufs Griffbrett** sind während der Frage aus.
- **Die Auswertung** zeigt zusätzlich, was gehört wurde und wo, zum Beispiel „gehört A₂ (Saite 5, Bund 0)“ oder bei Zonen die gehörten Töne der Reihe nach.

### 5.4 Weiter zur nächsten Frage (beide Eingaben)

- **Space** geht immer sofort weiter, auch während der Timer läuft. Das ist der bestehende Knopf „Weiter“.
- **Einstellungen:** `settings.autoNextBy = { keyboard: { on, okMs, badMs }, guitar: { on, okMs, badMs } }`.
  - Standard Tastatur: `{ on: <bisheriges settings.autoNext>, okMs: 800, badMs: 1500 }`. Das sind die bisherigen Konstanten. `settings.autoNext` wird übernommen und entfällt.
  - Standard Gitarre: `{ on: true, okMs: 1500, badMs: 4000 }`.
- **Bedienung:** Neben der Checkbox „Auto-Weiter“ stehen die beiden Zeiten als kleine Zahlenfelder in Sekunden, Bereich 0,5–10 s, Schritt 0,5. Sie gehören zur gerade gewählten Eingabe.
- **Ablaufender Balken:**
  - Er erscheint immer, wenn Auto-Weiter läuft, in beiden Modi.
  - Es ist eine 2 px hohe Linie direkt unter der Auswertungszeile. Ihr Platz ist immer reserviert, sodass nichts springt.
- **Anhalten:**
  - Die Maus über der Auswertung pausiert Timer und Balken. Verlässt sie die Auswertung, laufen beide weiter.
  - Ein Korrektur-Klick (§5.5) stoppt den Timer ganz. Danach geht es nur mit Space oder dem Knopf weiter.

### 5.5 Korrektur bei falscher Erkennung (nur bei Gitarren-Versuchen)

- **Hinweis:** In der Auswertung steht dezent „Falsch erkannt? Klick, wo du gespielt hast.“
- **Name → Position:**
  - Ein Klick auf eine Stelle der **gefragten Saite** bewertet den Versuch neu, mit derselben Regel wie ein Klick im Tastatur-Modus. Klicks auf andere Saiten werden ignoriert.
  - Die Zeit bleibt unverändert. Der Versuch bekommt `corrected: true`.
  - Mehrfaches Korrigieren ist erlaubt. Es gilt der letzte Klick.
- **Zonen:**
  - Ein Klick auf eine **rote Stelle** entfernt diesen Fehlversuch, weil er falsch gehört wurde. Sind danach keine Fehlversuche mehr übrig, wird der Versuch richtig und bekommt `corrected: true`.
  - Andere Klicks werden ignoriert.
  - *Builder-Entscheidung:* Ein Versuch endet bei Zonen erst, wenn alle Stellen gefunden sind. Falsch erkannt sein können also nur Fehlversuche.
- **Folgen einer Korrektur:**
  - Sicherheit, Auswertung und Markierungen werden neu berechnet.
  - Das Freischalten wird mit dem neuen Stand erneut versucht. Eine schon erfolgte Freischaltung wird nicht zurückgenommen, so wie bisher Freischaltungen nie zurückgehen.
  - *Builder-Entscheidung:* Auch die Auswahl der nächsten Karte folgt der Korrektur. Wird ein Fehler zu „richtig“, entfällt die erzwungene Wiederholung nach dem Fehler. Wird „richtig“ zu „falsch“, wird sie gesetzt. Gezählt wird nichts doppelt.

### 5.6 Statistik und Anzeige

- **Versuch:** `Attempt` erhält die optionalen Felder `input?: "guitar"` und `corrected?: true`. Fehlen sie, ist es ein Tastatur-Versuch. Alte Daten bleiben gültig.
- **Effektive Zeit:**
  - Für ein Gitarren-Versuch gilt `ms × Tastatur-Ziel / Gitarren-Ziel` der Karte.
  - Tastatur-Ziel: `targetMs.name2pos`, bei Zonen `targetFor(card)`.
  - Gitarren-Ziel: `targetMs.guitar`, bei Zonen × Zahl der Stellen.
  - Danach gelten die bisherigen Regeln unverändert: falsch zählt mit max(ms, 2 × Ziel), EMA, „sitzt“-Regel.
  - Die Grenze `MAX_MS` (60 s) gilt für die echte Zeit.
- **Popups:**
  - Im Zeitverlauf sind Gitarren-Versuche Rauten statt Punkte, korrigierte haben einen Ring.
  - Die Zeitachse zeigt die effektive Zeit gegen die Tastatur-Zielzeit, damit eine Linie vergleichbar bleibt.
  - Die Zeile „Versuche“ nennt die Gitarren-Anteile, zum Beispiel „Versuche: 12 (5 gespielt)“.
- **Weak Spots** nutzt dieselbe Eingabe und lässt mit Gitarre Position-→-Name-Karten weg.

### 5.7 Datenformat

- **IndexedDB:** Die Zeile wird `{ cardId, ts, ms, correct, input?, corrected? }`. Es gibt keine Schema-Migration, weil die Felder optional sind.
- **Korrektur:** Sie ändert den letzten Versuch der Karte. `IdbStore` muss diesen Datensatz aktualisieren und nicht neu anhängen, auch über den Delta-Mechanismus und die serialisierte Schreibschlange.
- **Export und localStorage:** Das kompakte Versuchsformat bekommt ein optionales viertes Element `flags`: Bit 1 = Gitarre, Bit 2 = korrigiert. Ohne viertes Element ist es ein Tastatur-Versuch. Import und Normalisierung akzeptieren beides.
- **Speicherbedarf:** Steigt um höchstens ein Feld pro Gitarren-Versuch.

## 6. Tests (was belegt werden muss)

- **`GuitarAnswers`:** mit synthetischen Frames aus `test-signals.ts`, ohne DOM.
  - Ein nachklingender Ton aus der Zeit vor `shownAt` ergibt keine Antwort.
  - Ein neuer Anschlag nach `shownAt` ergibt eine Antwort mit der Zeit des Anschlags.
  - Ein Tonwechsel ohne 12-dB-Sprung ergibt eine Antwort.
  - Derselbe Ton ohne neuen Anschlag ergibt keine zweite Antwort.
- **Name → Position mit Gitarre:**
  - Bund 0 und 12 gelten beide als richtig, eine andere Note ist falsch.
  - Klicks aufs Brett sind während der Frage aus.
- **Zonen mit Gitarre:**
  - Die Reihenfolge ist beliebig.
  - Eine Oktave außerhalb der Zone wird ignoriert.
  - Ein anderer Name ergibt einen Fehlversuch, die Frage läuft weiter.
  - Am Ende zählt der Versuch nur ohne Fehlversuch als richtig.
- **Korrektur:**
  - Bei Name → Position wird falsch zu richtig und umgekehrt, `corrected` wird gesetzt, und die Zeit bleibt.
  - Bei Zonen entfernt der Klick auf eine rote Stelle den Fehlversuch.
  - Nach einer Korrektur läuft der Timer nicht weiter.
  - Die geänderte Zeile landet in IndexedDB (fake-indexeddb), ohne Duplikat.
- **Statistik:**
  - Ein Gitarren-Versuch in 2,5 s bei 5 s Ziel ergibt dieselbe Sicherheit wie ein Tastatur-Versuch in 1,5 s bei 3 s Ziel.
  - `MAX_MS` gilt auf die echte Zeit.
- **Auto-Weiter:**
  - Zeiten je Eingabe, Space sofort, die Maus über der Auswertung pausiert.
  - Die alte Einstellung `settings.autoNext` wird übernommen.
- **Schalter:**
  - Position → Name ist ausgegraut, und es gibt einen Fallback auf Name → Bild.
  - Das Mikrofon schließt beim Umschalten und beim Verlassen der Seite.
  - Die Fehler beim Öffnen erscheinen an Stelle der Frage.
- **Format:** Ein Export mit und ohne `flags` lässt sich wieder importieren.

## 7. Dem Builder überlassen

- Optik von Umschalter, Statuszeile, Rauten und Ring in den Popups, innerhalb des Briefs.
- Interne Aufteilung zwischen `GuitarAnswers` und `session.ts`.
- Die genaue Formulierung der neuen Texte (de/en).

## 8. Risiken und bekannte Grenzen

- **Gleiche Tonhöhe auf anderer Saite:** A₃ auf der D-Saite (Bund 7) klingt genau wie A₃ auf der G-Saite (Bund 2) und zählt als richtig. Das lässt sich nicht erkennen. Bei Name → Position ist das Spielen auf der richtigen Saite deshalb Ehrensache.
- **Legato und Hammer-ons** ohne Anschlag werden nur über den Tonwechsel erkannt. Derselbe Ton ohne neuen Anschlag zählt nie.
- **Zielzeit 5 s** ist ein Startwert. Erst echtes Spielen zeigt, ob er passt. Die Technik verbraucht davon weniger als 0,1 s.
- **Korrektur:** Das Ändern eines gespeicherten Versuchs ist neu für `IdbStore`. Auch der Abgleich zwischen Tabs muss die geänderte Zeile übernehmen.
