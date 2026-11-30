# Gitarre als Eingabe – Design

Stand 2026-11-30. Ergänzt `2026-11-30-notelearner-design.md` (dort §8 „Später“ Punkt 1 und §14 „Gitarre per Mikrofon“).

Dieses Dokument beschreibt zwei Phasen:
- **Phase 1, Testseite** (§3–§9) ist vollständig beschrieben und wird jetzt gebaut.
- **Phase 2, Gitarren-Schalter** (§10) hält fest, was schon entschieden ist. Die offenen Fragen dort werden nach Phase 1 mit echten Messwerten geklärt und bekommen ein eigenes Design.

## 1. Warum

Mit Klicken und Tippen trainiert man das Erkennen. Das Ziel des Nutzers ist aber, Töne mit der Hand auf dem Griffbrett zu finden, so wie beim Spielen. Bei Anki fühlte es sich deshalb „nicht auf dem Griffbrett gelernt“ an. Die Gitarre als Eingabe schließt diese Lücke.

Vor dem Gitarren-Schalter braucht es Gewissheit über das Signal:
- Kommt der Browser an den Eingang des Helix LT, und an welchen Kanal?
- Wie sauber ist das Signal?
- Wie schnell wird ein Ton erkannt?

Die Testseite beantwortet das. Sie bleibt dauerhaft in der App, damit man auch bei anderen Personen prüfen kann, ob es bei ihnen läuft.

## 2. Ziele, Nicht-Ziele, Anti-Ziele

**Ziele (Phase 1)**
- Ein Reiter „Gitarre“ unter Fortschritt. Er zeigt:
  - Eingang und Pegel,
  - den erkannten Ton mit Oktave,
  - ein Stimmgerät,
  - ein Griffbrett mit allen Stellen des Tons,
  - die Messwerte.
- Ein kopierbarer Bericht für die Fehlersuche bei anderen.
- Die Tonerkennung als eigenes, getestetes Modul, das Phase 2 unverändert nutzt.

**Nicht-Ziele (Phase 1)**
- Keine Abfrage von Karten, keine Versuche, keine Statistik.
- Kein Einfluss auf den Lernstand.
- Keine Akustik-Gitarre als Ziel. Sie muss nicht scheitern, wird aber nicht optimiert. Rauschschwelle und Klick-Schutz kommen später.
- Kein Kammerton außer 440 Hz.
- Keine Akkord- oder Mehrstimmen-Erkennung.

**Anti-Ziele (Fehlschlag, auch wenn es technisch läuft)**
- Die Seite zeigt einen Ton an, obwohl keiner gespielt wird (Rauschen, Brummen, Nachklang).
- Ein gespielter Ton wird regelmäßig eine Oktave falsch angezeigt.
- Nach dem Verlassen der Seite bleibt das Mikrofon offen.
- Läuft es nicht, sieht man nur eine leere Seite statt eines Grundes.

## 3. Rahmenbedingungen

- **Laufzeit:** `dist/index.html` über `file://`, gepinnter Tab im Zen-Browser (Firefox-Basis). Chromium-Browser sollen ebenfalls funktionieren.
- **Hardware des Nutzers:**
  - E-Gitarre am **Helix LT per USB**, manchmal ein anderes Audio-Interface.
  - Keine weitere Audio-Software läuft gleichzeitig.
- **Keine neue Laufzeit-Abhängigkeit.** Der Build bleibt eine einzelne Datei (vite-plugin-singlefile).
- **Signal-Filter:** Der Stream wird angefordert mit `echoCancellation: false`, `noiseSuppression: false` und `autoGainControl: false`. Die Sprachfilter des Browsers verfälschen sonst das Gitarrensignal.
- **Tonumfang der Erkennung:** 60 Hz bis 1400 Hz. Das reicht von Drop-Stimmungen bis zum 24. Bund der hohen e-Saite.
- **Allgemeine Regeln** (Brief und bisheriges Design):
  - de/en über `t()`,
  - Notennamen über die Einstellung „Notennamen“,
  - helles und dunkles Design,
  - „Weniger Bewegung“ wird respektiert,
  - keine Bundnummern am Griffbrett,
  - das Layout bleibt stehen.

## 4. Ansätze (Builder-Wahl, vom Nutzer überlassen)

| | Ansatz | Abwägung |
|---|---|---|
| **gewählt** | **AnalyserNode je Kanal, YIN im Hauptthread pro Frame (`requestAnimationFrame`)** | Am einfachsten. Die zeitliche Auflösung liegt bei etwa 16 ms. Das reicht für die Anzeige und die Messung der Erkennungsdauer. YIN auf 2048 Samples kostet nur wenige Millisekunden. |
| | AudioWorklet mit YIN im Audio-Thread | Genaueres Timing und kein Ruckeln, wenn der Hauptthread beschäftigt ist. Im Single-File-Build muss das Worklet aber als Blob-URL eingebunden werden, und das Testen ist aufwendiger. Das wird erst gebraucht, wenn Phase 2 zeigt, dass 16 ms nicht reichen. |
| | Bibliothek (pitchy/MPM, CREPE) | Eine neue Abhängigkeit. CREPE bringt zudem ein großes Modell mit. YIN ist klein genug, um es selbst zu schreiben. |

Die Erkennung ist eine reine Funktion auf einem Sample-Puffer. Ein späterer Umzug ins Worklet ändert sie also nicht.

## 5. Die Seite

Route `#/fortschritt/gitarre`, vierter Reiter „Gitarre“ (en „Guitar“) neben Noten, Übungszeit und Daten.

```
 Noten   Übungszeit   Daten   Gitarre
 Eingang [Line 6 Helix      ▾]  Kanal [7 ▾]   [Starten]
 Pegel   1 ▁   2 ▁   …   7 ▆▆▆   8 ▁
                 A₂   +3 Cent
        ◄─────────────|──●─────────────►
        E   [A]   D   G   H   e
 [Griffbrett: alle Stellen des gehörten Tons in Bund 0–12]
 Erkannt nach 85 ms · 48 kHz · Ein-/Ausgabe-Latenz 10 ms
 Filter aus: Echo ✓  Rauschen ✓  Pegelautomatik ✓
                                      [Bericht kopieren]
```

### 5.1 Start und Ende
- **Ohne Start kein Zugriff.** Das Mikrofon wird erst auf „Starten“ angefragt. Ein Klick des Nutzers ist ohnehin für den AudioContext nötig.
- **Wechsel zu „Stoppen“.** Nach dem Start heißt der Knopf „Stoppen“.
- **Sauber freigeben.** Beim Stoppen und beim Verlassen der Route werden alle Tracks gestoppt und der AudioContext geschlossen. Der Browser zeigt danach keinen Mikrofon-Hinweis mehr. Die Route meldet sich dafür über den Rückgabewert der Page ab, wie bei Home.
- **Fehler werden als Text an der Stelle des Griffbretts angezeigt**, mit Grund und nächstem Schritt:
  - Zugriff verweigert,
  - kein Eingabegerät,
  - Gerät belegt,
  - `getUserMedia` fehlt oder die Seite gilt nicht als sicherer Kontext,
  - sonstiger Fehler mit der Meldung des Browsers.

### 5.2 Eingang
- **Gerät:**
  - Auswahl aus `enumerateDevices()` (nur `audioinput`).
  - Vor der ersten Freigabe sind die Namen leer. Dann steht dort „Standardgerät“, die Liste füllt sich nach dem Start.
  - Ein Wechsel startet den Stream mit `deviceId: { exact }` neu.
- **Kanal:**
  - Auswahl 1…N, wobei N `track.getSettings().channelCount` ist. Fehlt der Wert, gilt die Kanalzahl des Source-Nodes.
  - Der Stream wird mit möglichst vielen Kanälen angefordert (`channelCount: { ideal: 32 }`). Was ankommt, wird angezeigt, auch wenn es nur 1 oder 2 Kanäle sind.
  - Ein ChannelSplitter liefert jeden Kanal an einen eigenen AnalyserNode.
- **Merken:**
  - `settings.input = { deviceId, deviceLabel, channel }`.
  - Beim nächsten Start wird zuerst die `deviceId` gesucht, dann der `deviceLabel`. Die IDs können sich ändern, der Name meist nicht. Fehlt beides, gilt das Standardgerät.
  - Ein gespeicherter Kanal größer als N fällt auf 1 zurück.
- **Pegel:**
  - Ein Balken pro Kanal (RMS in dBFS, Skala −60 … 0 dB).
  - Ab −1 dBFS wird der Balken als übersteuert markiert.
  - So sieht man, auf welchem Kanal die Gitarre ankommt, auch ohne Ton-Erkennung.

### 5.3 Ton und Stimmgerät (gewählter Kanal)
- **Rauschschwelle:** Unter −50 dBFS RMS gilt der Kanal als still. Dann wird kein Ton angezeigt, und Ton, Nadel und Griffbrett gehen in einen neutralen Zustand. Die Schwelle steht als Konstante im Code.
- **YIN:**
  - Schwelle 0,15 und parabolische Interpolation.
  - Liefert Frequenz und Klarheit (1 − d′). Unter einer Klarheit von 0,8 gibt es kein Ergebnis.
- **Stabil:** Ein Ton gilt als erkannt, wenn dieselbe MIDI-Note in **3 aufeinanderfolgenden Frames** kommt. Das verhindert Flackern beim Anschlag.
- **Anzeige:**
  - Notenname nach der Einstellung „Notennamen“, mit Oktave in wissenschaftlicher Schreibweise (A₂, E₄, mit tiefgestellter Zahl).
  - Abweichung in Cent (ganzzahlig, mit Vorzeichen) zur nächsten temperierten Note bei A4 = 440 Hz.
- **Nadel:**
  - Bereich ±50 Cent.
  - Innerhalb ±5 Cent gilt der Ton als gestimmt und wird mit `--ok` markiert.
  - Die Nadel wird leicht geglättet (gleitender Mittelwert über ein paar Frames). Bei „Weniger Bewegung“ springt sie ohne Übergang.
- **Saitenreihe:** Die leeren Saiten des aktuellen Instruments in der Konvention der App (tiefe E bis hohe e, Name nach Einstellung). Hervorgehoben ist die leere Saite, die dem gehörten Ton am nächsten liegt (kleinster Abstand in MIDI, bei Gleichstand die tiefere).

### 5.4 Griffbrett
- Es ist dasselbe Griffbrett wie überall (`renderFretboard`), keine Klicks.
- **Markiert sind alle Stellen mit `inst.strings[s] + fret === midi`** für Bund 0 bis `inst.frets`, in der richtigen Oktave. Beim E4 leuchten zum Beispiel die hohe e-Saite leer, die H-Saite im 5. Bund und die G-Saite im 9. Bund. Die Markierung verwendet den vorhandenen Stil `target`.
- **Ohne Ton oder außerhalb des Bereichs bleibt das Brett leer.** Die Höhe ändert sich dabei nicht.

### 5.5 Messwerte
- **Erkennungsdauer:** Zeit vom Anschlag bis zum stabil erkannten Ton.
  - **Anschlag:** Der RMS-Pegel steigt in einem Frame um mindestens 12 dB über den Wert des Vorframes und liegt dann über der Rauschschwelle.
  - **Angezeigt** wird der letzte Wert und der Median der letzten 10 Werte.
  - **Grenzen:** Kommt 1000 ms nach einem Anschlag kein stabiler Ton, wird dieser Anschlag verworfen. Ein neuer Anschlag ersetzt den alten.
  - **Erneuter Anschlag:** Wird derselbe Ton noch während des Klingens erneut angeschlagen, kann der Sprung unter 12 dB bleiben. Dann gibt es keinen Messwert. Das ist für die Testseite in Ordnung, denn der Median zählt nur erfasste Anschläge.
- **Abtastrate:** `audioContext.sampleRate`.
- **Latenz:** `baseLatency` und `outputLatency`. Fehlt ein Wert, steht dort „–“.
- **Filter:** aus `track.getSettings()`. ✓ bedeutet „abgeschaltet“. Meldet der Browser einen Filter als aktiv, steht dort ✗ mit dem Hinweis, dass die Erkennung schlechter sein kann.
- **Kanäle:** angefordert und erhalten.

### 5.6 Bericht kopieren
- Schreibt per `navigator.clipboard.writeText` einen Text in die Zwischenablage. Danach erscheint kurz „Kopiert“. Geht die Zwischenablage nicht, öffnet sich der Text in einem markierten Textfeld.
- **Der Text enthält:**
  - Datum, Version der App (aus `package.json`) und `navigator.userAgent`,
  - Gerätename, Kanäle angefordert und erhalten, gewählter Kanal,
  - Filter-Status, Abtastrate und Latenzen,
  - die letzten 10 Erkennungsdauern und den Median,
  - den höchsten Pegel pro Kanal seit dem Start,
  - den letzten Fehler, falls es einen gab.
- **Keine weiteren persönlichen Daten.** Der Gerätename ist das Einzige, was der Nutzer sieht, bevor er den Text weitergibt.

### 5.7 Sonstiges
- **Übungszeit:** Die Seite zählt nicht als Übung, wie Daten. Der Auto-Modus der Übungszeit-Leiste pausiert wie bei jedem Routenwechsel.
- **Tastatur:** keine eigenen Kürzel.

## 6. Datenmodell

- `settings.input: { deviceId: string | null; deviceLabel: string | null; channel: number }`
  - Standard `{ null, null, 1 }`.
  - Die Normalisierung prüft die Typen, `channel` muss eine ganze Zahl ≥ 1 sein.
- In Phase 1 werden keine Versuche gespeichert.

## 7. Aufbau im Code (Vorschlag, intern dem Builder überlassen)

- `src/audio/pitch.ts`: reine Funktionen, ohne DOM und ohne Web Audio.
  - `yin(buf, sampleRate, { minHz, maxHz }) → { hz, clarity } | null`
  - `midiFromHz`, `centsOff`, `rmsDb`
  - `positionsFor(inst, midi)`
  - `nearestOpenString(inst, midi)`
  - `Stabilizer` (n Frames)
  - `OnsetTimer` (Anschlag → stabil, mit 1000-ms-Verwerfung)
- `src/audio/input.ts`: Stream öffnen (mit den Vorgaben aus §3), Splitter, Analyser pro Kanal, `close()`.
- `src/ui/guitar-test.ts`: die Page und der Bericht.

## 8. Tests

- **YIN mit künstlichen Signalen bei 48 kHz:**
  - Sinus für E2, A2, E4 und E5, jeweils ±3 Cent genau.
  - Sägezahn und ein „gitarrenähnlicher“ Ton, bei dem die 2. Harmonische stärker ist als der Grundton: keine Oktavfehler.
  - Stille und weißes Rauschen ergeben `null`.
- **Umrechnung:**
  - `midiFromHz` und `centsOff` für 440, 445 und 110 Hz.
  - `positionsFor` für E4 ergibt (e,0), (H,5), (G,9).
  - `nearestOpenString` bei Gleichstand ergibt die tiefere Saite.
- **Stabilizer und OnsetTimer:**
  - Erst nach 3 gleichen Frames gilt ein Ton als stabil.
  - Die Erkennungsdauer stimmt bei einer künstlichen Frame-Folge.
  - Nach 1000 ms wird verworfen.
- **Store:** Normalisierung und Standardwerte von `settings.input`.
- **Page in happy-dom, ohne `getUserMedia`:**
  - Der Reiter erscheint.
  - Ohne Start wird kein Mikrofon angefragt.
  - Fehlt `getUserMedia`, steht der Fehlertext da.
  - Der Bericht enthält die Pflichtfelder.
  - Beim Verlassen der Route wird `close()` aufgerufen (mit einem Mock-Eingang).

## 9. Risiken

- **`file://` in Zen/Firefox:**
  - Ob `getUserMedia` dort erlaubt ist und ob die Freigabe gemerkt wird, ist ungeprüft. Gilt die Seite nicht als sicherer Kontext, sagt die Fehlermeldung das.
  - Notfalls ginge `npm run dev` (localhost) oder später GitHub Pages.
- **Helix-Kanäle:**
  - Es ist unklar, ob Windows und Browser mehr als 2 Kanäle herausgeben. Firefox mischt oft auf Stereo herunter.
  - Kommt das trockene Signal (USB 7) nicht an, bleibt nur ein cleanes Preset auf USB 1/2.
  - Die Testseite soll genau das sichtbar machen. Sie scheitert nicht daran.
- **Bearbeitetes Signal:** Verzerrung, Delay und Hall verschlechtern YIN. Die Anzeige von Klarheit und Pegel hilft beim Erkennen.
- **Zeitauflösung:** Etwa 16 ms durch `requestAnimationFrame`. Die Erkennungsdauer ist also auf rund einen Frame genau. Das reicht für die Entscheidung über die Zielzeit in Phase 2.

## 9a. Messung mit der Testseite (2026-11-30, Nutzer, Zen/Firefox 161, Helix LT per USB)

- **`file://` in Zen:** Mikrofonzugriff funktioniert. Das Risiko aus §9 ist erledigt.
- **Kanäle:** Firefox liefert vom Helix **nur 1 Kanal** (USB 1 bzw. der Main-Mix). An den trockenen Kanal USB 7 kommt der Browser nicht heran. Mit dem Preset des Nutzers war die Erkennung trotzdem zuverlässig. Ein cleanes Preset ist also nicht zwingend.
- **Erkennungsdauer:** 12–49 ms, Median 43 ms, über alle Noten von Bund 0–12. Die technische Verzögerung ist also vernachlässigbar gegenüber der Zielzeit. Die Zeit für Greifen und Anschlagen dominiert.
- **Pegel:** Die Spitze liegt bei −18 dBFS, weit über der Rauschschwelle von −50 dBFS und ohne Übersteuerung.
- **Filter:** Alle drei sind abgeschaltet.
- **Latenz:** Firefox meldet für Ein- und Ausgabe 0 ms. Das ist kein echter Messwert, sondern ein Wert, den der Browser nicht befüllt.
- **Stimmgerät und Noten-Erkennung** wurden vom Nutzer als korrekt und zuverlässig bestätigt.

## 10. Phase 2: Gitarren-Schalter (entschieden, wird nach Phase 1 ausgearbeitet)

> Ausgearbeitet für Karten in `2026-11-30-gitarre-karten-design.md` (Phase 2a). Der Drill folgt als Phase 2b.

**Vom Nutzer entschieden**
- Kein eigener Modus. Stattdessen ein **Schalter „Eingabe: Tastatur / Gitarre“** in Karten. Weak Spots nutzt dieselbe Seite und bekommt ihn automatisch mit.
- Mit Gitarre kommen nur **Name → Position** und **Zonen** dran. Position → Name ist in der Kartentyp-Auswahl ausgegraut, mit dem Hinweis „nur mit Tastatur“.
- **Ein gemeinsamer Lernstand:** Freischalten, Sicherheit, Weak Spots und Fortschritt gibt es nur einmal.
- **Eigene Zielzeit für die Gitarre**, Start 5 s, einstellbar. Dieser Startwert wird mit den Messwerten aus Phase 1 überprüft.
- Jeder Versuch merkt sich die Eingabe und wird an der Zielzeit seiner Eingabe gemessen. Es zählt also die relative Geschwindigkeit.
- **Fokus E-Gitarre.** Akustik ist eine spätere Erweiterung (Rauschschwelle und Schutz vor dem Metronom-Klick).

**Vorgeschlagen, ohne Widerspruch, beim Ausarbeiten von Phase 2 noch einmal bestätigen lassen**
- Die Seite bleibt gleich, Klicks auf das Brett sind aus. Eine kleine Anzeige zeigt Signal und gehörten Ton.
- In den Popups sind gespielte Versuche unterscheidbar, zum Beispiel durch eine andere Punktform.
- Im Drill gibt es denselben Schalter. Das automatische Weiter kommt dann nach 3 fehlerfreien Durchgängen.

**Offen, wird mit den Messwerten aus Phase 1 geklärt**
- Was als falsch gilt: der erste stabile falsche Ton oder erst nach einer Wartezeit? Darf man korrigieren?
- Umgang mit Nachklang der vorherigen Antwort und mit Nachbarsaiten.
- Zonen per Gitarre: Reihenfolge beliebig, Zeit bis zur letzten Stelle, wie beim Klicken?
- Drill: Was heißt „fehlerfrei“ im Takt (Zeitfenster um den Schlag)?
- Wird ein AudioWorklet nötig?

## 11. Dem Builder überlassen

- Optik im Detail innerhalb des Briefs: Pegelbalken, Nadel, Anordnung der Messwerte.
- Interne Modulstruktur jenseits von §7.
- Genaue Glättung der Nadel.
- Die Formulierungen der Fehlertexte, solange jeder Grund und nächsten Schritt nennt.
