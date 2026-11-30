# Gitarre: Noise-Gate, Anschlag-Regel und neue Kopfzeile – Design (Phase 2a+)

Stand 2026-11-30. Baut auf `2026-11-30-gitarre-karten-design.md` (Phase 2a, umgesetzt) und dem Test des Nutzers mit dem Helix LT auf.

## 1. Warum

Der Test mit dem Helix zeigt, dass die Erkennung grundsätzlich zuverlässig ist. Zwei Probleme stören aber:

1. **Durchklingende Noten:**
   - Ablauf: A auf der E-Saite gespielt, dann kommt die Frage „D auf der A-Saite“. Nach wenigen Millisekunden meldet die App „falsch, A gespielt“.
   - Ursache: Die ausklingende A-Saite kippt in der Erkennung auf die Oktave (A₂ → A₃). Die Tonwechsel-Regel aus Phase 2a wertet das als neue Antwort.
2. **Streifer:** Der Pick berührt beim Anschlag die Nachbarsaite. Deren Ton wird zuerst erkannt und als falsche Antwort gewertet, obwohl die richtige Note gegriffen war.

Außerdem ist die Kopfzeile von Karten unaufgeräumt: Fünf lose Reihen mit Zielzeiten, Kartentypen, Eingabe, Auto-Weiter und Statuszeile. Der Nutzer wünscht eine aufgeräumte Kopfzeile mit Pegelbalken, einem per Drag & Drop verschiebbaren Gate und einem kleinen Tuner.

## 2. Ziele, Nicht-Ziele, Anti-Ziele

**Ziele**
- Nur ein echter **Anschlag** ist eine Antwort. Die Tonwechsel-Regel entfällt.
- Ein **einstellbares Noise-Gate:** Nur was über dem Gate liegt, wird erkannt und gewertet.
- Ein **Auswertefenster gegen Streifer** (Nutzerentscheidung B).
- Eine **neue Kopfzeile** für Karten und Weak Spots, als Variante B mit Leiste 2 und Mini-Tuner (vom Nutzer gewählt).
- **Dasselbe Gate auf der Testseite** (Fortschritt › Gitarre), dort ebenfalls verschiebbar.

**Nicht-Ziele**
- Antworten per Hammer-on oder Legato ohne Anschlag. Sie zählen bewusst nicht mehr.
- Ein automatisch eingemessenes Gate. Es wird von Hand gesetzt.
- Echte Trennung mehrerer gleichzeitig klingender Töne (polyphone Erkennung).
- Änderungen am Drill (Phase 2b).

**Anti-Ziele**
- Ein ausklingender oder mitschwingender Ton beantwortet die nächste Frage.
- Der Pegelbalken zieht mehr Aufmerksamkeit als das Griffbrett.
- Die Seite springt beim Umschalten, beim Öffnen der Einstellungen oder bei wechselndem Pegel.

## 3. Rahmenbedingungen

- Alles aus den Vorgänger-Specs gilt weiter: keine neue Abhängigkeit, `file://` in Zen, de/en, helles und dunkles Design, Tokens, keine Bundnummern, das Layout bleibt stehen.
- Bestehende Bausteine: `NoteTracker` (Rauschschwelle `GATE_DB = −50`, Sprung ≥ 12 dB, `fresh`), `GuitarAnswers` (Warm-up 300 ms, `arm`/`disarm`), `settings.input = { deviceId, deviceLabel, channel }`.
- Gemessen beim Nutzer: Spitzen um −18 dBFS, Erkennung im Median 43 ms.

## 4. Ansätze (Builder-Wahl, vom Nutzer überlassen)

| | Ansatz | Abwägung |
|---|---|---|
| **gewählt** | **Gate als veränderbarer Wert im `NoteTracker`** (`setGate(db)`). Unter dem Gate gibt es keinen Ton, und der Anschlag bezieht sich auf das Gate. | Eine Stelle für Anzeige und Wertung. Ein Verschieben greift sofort, ohne den Tracker neu zu bauen. |
| | Gate nur in der Seite filtern | Tracker und Seite würden verschiedene Schwellen sehen, der Anschlag bliebe vom Gate unabhängig. |
| **gewählt** | **Auswertefenster in `GuitarAnswers`:** `arm(shownAt, accepts)` mit einer Prüffunktion `(midi) => boolean` | Ohne Browser testbar und gleich für Name → Position und Zonen. Die Seite liefert nur die Prüfung. |
| | Fenster in `session.ts` | Die Logik wäre mit Kartenlogik und UI vermischt und schwer zu testen. |
| **gewählt** | **Gate-Griff als `role="slider"`**, mit Zeiger ziehbar und mit Pfeiltasten bedienbar | Auch per Tastatur und mit Screenreader nutzbar. |

## 5. Verhalten

### 5.1 Gate

- Gespeichert wird es in `settings.input.gateDb` (dBFS). Standard −50, Bereich −80 … −10, ganze Zahlen.
  - Es gehört zum Eingang wie Gerät und Kanal.
  - Es gilt in Karten, Weak Spots und auf der Testseite. Eine Änderung an einer Stelle gilt überall.
- **Unter dem Gate** zeigt der `NoteTracker` keinen Ton (`hz`, `cents` und `stable` sind `null`). Pegel und Balken laufen weiter.
- **Bedienung:**
  - Der Griff liegt auf dem Pegelbalken (Skala −60 … 0 dBFS, Werte darunter am linken Rand).
  - Er lässt sich mit der Maus ziehen (Pointer Events mit Capture). Pfeiltasten verschieben ihn um 1 dB, Shift+Pfeil um 6 dB.
  - Gespeichert wird beim Loslassen. Während des Ziehens greift die Wirkung sofort.
  - `aria-valuemin/max/now` und `aria-valuetext` geben „−42 dB“ aus.
  - Daneben steht der Wert als Text, zum Beispiel „Gate −42 dB“.

### 5.2 Anschlag (ersetzt den Tonwechsel)

- **Ein Anschlag liegt vor**, wenn das Signal über dem Gate liegt und
  - im vorigen Frame noch unter dem Gate lag (**Einsatz**), oder
  - um mindestens 12 dB gegenüber dem vorigen Frame gestiegen ist (**Neuanschlag über klingender Saite**).
- **Unverändert:** Der erste Frame nach dem Öffnen ist nie ein Anschlag, und die Anlaufzeit von 300 ms gilt weiter.
- **Die Tonwechsel-Regel entfällt.** Eine stabile Note ohne Anschlag nach `shownAt` ist nie eine Antwort, auch wenn sie sich ändert (Oktavsprung beim Ausklingen, mitschwingende Saite).

### 5.3 Auswertefenster (Nutzerentscheidung B)

- `GuitarAnswers.arm(shownAt, accepts: (midi: number) => boolean)`.
- **Nach jedem Anschlag** (nach `shownAt`) öffnet sich ein Fenster von **150 ms ab dem Anschlag**.
  - Wird darin eine Note stabil, für die `accepts(midi)` gilt, ist das sofort die Antwort.
  - Sonst ist es am Fensterende die **erste** in diesem Fenster stabil gewordene Note.
  - Wird im Fenster keine Note stabil, gibt es keine Antwort. Spätestens bis zum nächsten Anschlag zählt eine danach stabile Note noch zu diesem Anschlag. Wird gar keine stabil, gibt es keine Antwort.
  - Die Antwortzeit ist immer der Zeitpunkt des Anschlags minus `shownAt`.
- **Zonen:** `accepts` prüft gegen die noch offenen Stellen. Die Seite übergibt nach jedem Fund mit `arm` eine aktualisierte Prüfung, ohne `shownAt` zu ändern.
- **Kosten:** Eine falsche Antwort erscheint bis zu 150 ms später. Wer absichtlich zwei Saiten anschlägt, wird richtig gewertet, wenn eine davon stimmt.

### 5.4 Kopfzeile von Karten und Weak Spots (Variante B mit Leiste 2)

```
[Name → Bild, Zonen ▾]  Eingabe [Tastatur|Gitarre]  (Ziel 5 s) (Auto 1,5 / 4 s)      Name → Bild 7 / 72 frei · Zonen 2 / 60  [⚙]
● Line 6 Helix  ━━━━━━━━━━━━┃━━━━━━━━━━━━━━──────────────────   Gate −42 dB   A₂ ──|─┃── +8 ct
─────────────────────────────────────────────────────────────────────────────────────────────────
```

- **Zeile 1:**
  - Links: das Auswahlfeld der Kartentypen (wie bisher), der Umschalter für die Eingabe (wie bisher) und zwei **Wertanzeigen**:
    - „Ziel X s“: die Zielzeit der aktiven Eingabe. Mit Tastatur stehen die Zielzeiten der gewählten Richtungen da, zum Beispiel „Ziel 3 / 3 s“.
    - „Auto 1,5 / 4 s“: steht da, wenn Auto-Weiter an ist, sonst „Auto aus“.
    - Ein Klick auf eine Wertanzeige öffnet das Einstellungsfenster.
  - Rechts: der Freischalt-Stand (ehemals `[data-progress]`) und ein Knopf mit **Schieberegler-Symbol** („Einstellungen“).
- **Einstellungsfenster (Popover)** am Regler-Knopf, nach dem Muster der Kartentyp-Auswahl: schließt bei Klick außerhalb und mit Esc, `aria-expanded` am Knopf.
  - Abschnitt „Zielzeiten“: Bild → Name, Name → Bild, Gitarre.
  - Abschnitt „Auto-Weiter“ (für die aktive Eingabe): an/aus, nach richtig, nach falsch.
  - Bei Weak Spots zusätzlich „Anzahl“.
  - Alle bisherigen Regeln gelten unverändert: Sperren bei gesenktem Ziel, Gitarren-Faktor, Wertebereiche.
- **Zeile 2, die Pegelleiste.** Nur mit Gitarre, ihr Platz ist immer reserviert. Sie hat keinen Kasten und wird von einer Trennlinie abgeschlossen.
  - **Punkt:** grau, grün nur solange der Pegel über dem Gate liegt.
  - **Gerätename**, gegebenenfalls mit Hinweis auf das Ersatzgerät.
  - **Pegelbalken** über die volle Breite, 6 px, **neutral grau**: der Teil bis zum Gate blass (`--text2` 30 %), der Teil darüber kräftiger (`--text2` 70 %). Keine Akzentfarbe.
  - **Gate-Griff** (§5.1) und „Gate −42 dB“.
  - **Mini-Tuner:**
    - Er zeigt den Notennamen mit Oktave als Tiefziffer (A₂) und eine Skala von ±50 Cent, 96 px breit, mit Mittelstrich.
    - Ein Marker zeigt die Abweichung. Er ist grau und wird nur bei ±5 Cent grün (`--ok`).
    - Daneben steht der Wert („+8 ct“).
    - Ohne Ton (unter dem Gate) ist der Tuner leer, behält aber seinen Platz.
- **Entfällt:** die alte Statuszeile `[data-guitar-status]`, die freistehenden Felder für Zielzeiten und Auto-Weiter in der Leiste sowie `[data-progress]` als eigene Zeile.
- **Layout:** Die Höhe der Kopfzeile ist gleich, ob Gitarre an oder aus ist und ob Ton anliegt. Das Popover liegt über dem Inhalt und verschiebt nichts.

### 5.5 Testseite (Fortschritt › Gitarre)

- Die Pegelbalken pro Kanal bleiben. Auf dem Balken des **gewählten Kanals** liegt derselbe Gate-Griff (§5.1).
- Unter dem Gate zeigt auch die Testseite keinen Ton.
- Der Bericht enthält zusätzlich das Gate („Gate: −42 dB“).

## 6. Tests (was belegt werden muss)

- **`NoteTracker` mit Gate:**
  - Unter dem Gate kommt kein Ton.
  - Steigt das Signal über das Gate, ist das ein Anschlag, auch ohne Sprung von 12 dB.
  - Bleibt der Pegel über dem Gate, ist erst ein Sprung von 12 dB ein Anschlag.
  - `setGate` greift im nächsten Frame.
- **`GuitarAnswers`:**
  - Eine ausklingende Note, die die Oktave wechselt, ist keine Antwort (Fall 1 des Nutzers).
  - Ein Neuanschlag über klingender Saite antwortet.
  - Streifer: Zuerst wird die Nachbarnote stabil, innerhalb von 150 ms dann die richtige. Antwort ist die richtige Note mit der Zeit des Anschlags.
  - Kommt im Fenster nur eine falsche Note, ist sie am Fensterende die Antwort.
  - Bei Zonen gilt die aktualisierte Prüfung nach einem Fund.
- **Kopfzeile:**
  - Die Wertanzeigen zeigen die Werte der aktiven Eingabe.
  - Das Popover öffnet und schließt per Klick außerhalb und Esc, ändert die Werte mit den bisherigen Regeln, und bei Weak Spots gibt es die Anzahl.
  - Die Pegelleiste ist nur mit Gitarre sichtbar, behält aber ihren Platz.
  - Der Gate-Griff lässt sich per Pfeiltaste und per Zeiger bedienen, `settings.input.gateDb` wird gespeichert, und der Wert ist auf −80 … −10 begrenzt.
  - Der Tuner ist bei ±5 Cent grün und sonst grau.
- **Testseite:** Der Gate-Griff liegt auf dem gewählten Kanal, unter dem Gate erscheint kein Ton, und der Bericht enthält das Gate.
- **Store:** `gateDb` hat einen Standardwert und wird normalisiert. Alte Daten ohne `gateDb` ergeben −50.
- **Browser:** Mit der Test-Tondatei bleibt die Höhe der Kopfzeile in allen Zuständen gleich, im hellen und dunklen Design.

## 7. Dem Builder überlassen

- Die Optik von Griff, Popover und Wertanzeigen im Detail, innerhalb der Entwürfe und Tokens.
- Ob „Ziel“ mit Tastatur bei zwei Richtungen „3 / 3 s“ oder nur die Zielzeit des gefragten Typs zeigt.
- Die Texte (de/en).

## 8. Risiken

- **Das Gate zu hoch gesetzt:** Leise Anschläge werden nicht erkannt. Der Balken zeigt, wo der Pegel liegt, und die Testseite hilft beim Einstellen.
- **Neuanschlag desselben Tons über laut klingender Saite**, wenn der Sprung unter 12 dB bleibt und das Gate darunter liegt: Er wird nicht erkannt. Abhilfe ist ein höheres Gate oder Abdämpfen. Das ist eine bekannte Grenze.
- **Das Auswertefenster** begünstigt absichtliches Anschlagen mehrerer Saiten. Das ist vom Nutzer akzeptiert.

## 9. Ergebnis im Einsatz (2026-11-30, Nutzer, Zen, Helix LT)

- Nach der Umsetzung inklusive der Review-Korrekturen (Rückblick von 60 ms, Hysterese von 6 dB und Sperrzeit von 80 ms nach einem Anschlag) gab es **keine einzige Fehlerkennung**.
- Durchklingende Noten und Streifer wurden nicht mehr fälschlich gewertet. Die verbliebenen Fehler waren echte Spielfehler, also eine andere Note als beabsichtigt.
