# Aufräum-Runde und Offline-Fähigkeit – Design

Stand 2026-11-30. Nachdem das Tool öffentlich ist (GitHub Pages), werden die bewusst zurückgestellten Kleinigkeiten aus den Reviews der Gitarren-Phasen abgearbeitet. Die Online-Version wird offline nutzbar und installierbar. Dazu kommt eine Verhaltensänderung: Die Gitarren-Ziel-Zeit sperrt beim Senken wie die Tastatur-Ziel-Zeit.

## 1. Absicht

- **Warum jetzt:** Andere nutzen das Tool. Was bisher „für mich reicht“ war, soll für fremde Nutzer, Tastatur- und Screenreader-Nutzer sowie Leute ohne Netz funktionieren.
- **Erfolg heißt:**
  - Kein bekannter Randfall verliert Daten oder führt in einen falschen Zustand.
  - Richtig und Falsch sind ohne Farbe unterscheidbar.
  - Die Online-Version lädt ohne Netz.
  - Die Gitarren-Ziel-Zeit verhält sich wie die Tastatur-Ziel-Zeit.

## 2. Ziele, Nicht-Ziele, Anti-Ziele

- **Ziele:** die Punkte A, B, C und E aus §4, die Gitarren-Ziel-Zeit (§5) und die Offline-Fähigkeit (§6).
- **Nicht-Ziele:**
  - **D – Erkennung:**
    - die Hysterese beim Notenwechsel;
    - der Zeitpunkt beim Nachbarsaiten-Check.

    Der Helix-Test lief fehlerfrei, eine Änderung wäre Risiko ohne Anlass.
  - Kein Offline für die lokale `file://`-Datei: Browser erlauben dort keinen Service Worker, und die Datei ist ohnehin lokal.
  - Keine Push-Benachrichtigungen, kein Hintergrund-Sync, keine App-Store-Verpackung.
- **Anti-Ziele:**
  - Kein Umbau, der funktionierendes Verhalten ändert, außer §5.
  - Keine neue Abhängigkeit.
  - Kein Update-Mechanismus, der jemanden auf einer alten Version festhält, während er online ist.

## 3. Rahmen

- Wie bisher:
  - keine Abhängigkeiten zur Laufzeit;
  - der Ein-Datei-Build über `file://` muss weiter funktionieren;
  - alle Texte auf Deutsch und Englisch in `i18n.ts`;
  - Design-Tokens aus `styles.css`, beide Designs.
- Jede Korrektur bekommt zuerst einen Test, der rot ist, dann grün wird.
- Die Suite läuft auch auf dem GitHub-Runner, der etwa dreimal langsamer ist.

## 4. Die Punkte

### A. Barrierefreiheit

1. **Schlag-Punkte nicht nur über Farbe** (`drill.ts` `renderDots`, `styles.css` `.beats span[data-result]`):
   - richtig: gefüllter Punkt mit kleinem Häkchen;
   - falsch: gefüllter Punkt mit kleinem Kreuz;
   - nicht gespielt: der leere Ring wie bisher.

   Die Formen kommen aus derselben Icon-Familie (`icons.ts`). Bei 12 px Punktgröße muss das Zeichen erkennbar bleiben, notfalls wächst der Punkt auf 14 px. Die einzelnen Punkte bleiben für Screenreader stumm, denn der Zähler daneben ist schon `aria-live`.
2. **Chips und Popover in Karten/Weak Spots** (`session.ts`):
   - Typen-Auswahl, Ziel-Chip, Auto-Chip und Einstellungen bekommen korrekte `aria-expanded`, `aria-controls` und `aria-haspopup`. Für Popover mit Feldern gilt `"dialog"` statt `"true"`.
   - Die Chips `[data-chip-target]` und `[data-chip-auto]` sagen, was sie öffnen.
3. **Fokus in Popovern:** Beim Bearbeiten eines Felds in einem offenen Popover bleibt der Fokus im Popover. Das Weg-Fokussieren nach `change` gibt es, damit Tasten wieder als Antworten zählen. Es greift erst, wenn das Popover schließt.

   Ob das nach `session.ts:419` nur noch die Typen-Auswahl betrifft, prüft der Umsetzer zuerst per Test.
4. **Pegel und Filter für Screenreader:**
   - Die Pegelleiste bekommt `role="meter"` mit Wert und Beschriftung. Sie wird gedrosselt aktualisiert, nicht jedes Frame.
   - Die Filter-Flags auf der Testseite haben Klartext statt nur `title`.
5. **„Filter noch an“ sichtbar:** Der Hinweis steht als Text in der Statuszeile der Testseite, nicht nur als Tooltip.

### B. Randfälle im Ablauf

1. **Space, während das Mikrofon noch öffnet (Drill):** Der Start wartet, bis das Mikrofon offen ist, und die Runde wird dann bewertet. Das ist dasselbe Verhalten wie in Karten, das den Tastendruck vormerkt. Scheitert das Öffnen, startet die Runde unbewertet und sagt das.
2. **← → kurz vor einem Schlag:** Das späte Ergebnis eines Schlags der alten Note darf nicht in die Runde der neuen Note fallen. Ergebnisse für Schläge vor dem Wechsel zählen nicht zur neuen Note.
3. **Zähler bleibt stehen:** Nach dem Wechsel zur Tastatur oder dem Abstecken des Geräts während eines Laufs verschwindet der Zähler (`stopJudging` → `renderCount`).
4. **Notennamen-Schalter in Schritt 1:**
   - Gestoppt mit Metronom zeichnet er das Griffbrett sofort neu.
   - Im Folge-Modus startet er den laufenden Durchgang nicht neu.
5. **Statushinweis im Folge-Modus:** Er nennt keine Space-Funktion, die es dort nicht gibt, sondern ← → zum Wechseln.
6. **Typen-Auswahl und Einstellungen gleichzeitig offen:** Öffnet sich eins, schließt sich das andere.
7. **Testseite nach Stop:**
   - Die Pegelleiste fällt auf null statt auf dem letzten Wert stehenzubleiben.
   - Die Statuszeile zeigt „Gestoppt“ und wie man neu startet, statt leer zu bleiben.
8. **Kopfzeile unter ~870 px:** Sie bricht sinnvoll um, statt seitlich zu scrollen. Prüfen bei 800 und 375 px Breite in beiden Designs.
9. **Gerätewechsel während der Erlaubnis-Abfrage:** Wählt jemand ein anderes Gerät, während der Browser noch nach der Erlaubnis fragt, gewinnt die letzte Wahl.
10. **Auto-Weiter umschalten nach einer Korrektur:** Das startet den Timer nicht neu, wenn er schon läuft.
11. **Typ ankreuzen im Gitarren-Modus:** Wird ein Typ angekreuzt, während der Name→Position-Ersatz angezeigt wird, ändert das nur die gewählten Typen. Name→Position wird dabei nicht still zur Tastatur-Wahl hinzugefügt.
12. **Geräte mit vielen Kanälen:** Bei bis zu 32 Kanälen bleiben die Pegelbalken lesbar, mindestens 8 px. Bei sehr vielen Kanälen bricht die Reihe um.

### C. Daten

1. **Korrektur während eines laufenden Speichervorgangs** (`db.ts`): Der Stand „zuletzt geschrieben“ (`savedLast`) wird beim Start des Schreibens festgehalten, nicht nach dessen Ende. Eine Korrektur, die während des Schreibens passiert, wird beim nächsten Speichern sicher nachgetragen. Test: Speichern starten, korrigieren, bevor die Transaktion endet, erneut speichern, neu laden – die Korrektur ist da.

### E. Code-Hygiene (ohne sichtbare Wirkung)

1. **`MIN_CLARITY`** (`pitch.ts`): Der Wert kann nie verwerfen, weil `YIN_THRESHOLD` bereits strenger ist. Er entfällt, das Verhalten bleibt gleich.
2. **Statuszeile jedes Frame:** Die Statuszeile auf der Testseite wird nur bei Änderung geschrieben.
3. **Doc-Kommentar:** Der Kommentar steht an `GuitarAnswers` statt über `WARMUP_MS`.
4. **Geteiltes Gate:** Ein Test belegt, dass Karten und Testseite dasselbe Gate aus den Einstellungen nutzen.

## 5. Gitarren-Ziel-Zeit sperrt wie die Tastatur

- **Heute:**
  - Gitarren-Antworten zählen nur für Name → Position. Ihre Zeit wird mit dem Faktor Tastatur-Ziel ÷ Gitarren-Ziel umgerechnet (`setGuitarScale`, `effectiveMs`).
  - Wird die Tastatur-Ziel-Zeit gesenkt, sperrt `session.ts` per `lockOnTargetDrop` die Positionen, die beim neuen Wert nicht mehr sitzen. Diese merkt sich die Seite.
  - Wird die Zeit wieder angehoben, kommen sie zurück, sofern sie beim neuen Wert sitzen.
  - Die Gitarren-Ziel-Zeit ändert nur den Faktor und sperrt nichts.
- **Neu:** Das Ändern der Gitarren-Ziel-Zeit läuft durch dieselbe Logik, und zwar für Name → Position:
  - **Senken:** Erst den neuen Faktor setzen, dann sperren, was bei der Name→Position-Ziel-Zeit nicht mehr sitzt.
  - **Anheben:** Gesperrtes zurückgeben, was beim neuen Faktor wieder sitzt.

  Die Startmenge bleibt wie bei der Tastatur immer frei. Zonen folgen automatisch, weil sie an Name → Position hängen.
- Die gemerkte Menge „durch Senken gesperrt“ ist für Tastatur- und Gitarren-Ziel dieselbe, je Richtung. Eine Position, die durch Senken der Gitarren-Zeit gesperrt wurde, kommt auch durch Anheben der Tastatur-Zeit zurück, wenn sie dann sitzt, und umgekehrt.
- Die Sperr- und Rückgabe-Logik wird aus dem Tastatur-Handler in eine Funktion herausgezogen, die beide Felder nutzen.

## 6. Offline-Fähigkeit (nur Online-Version)

### Ansätze

- **Gewählt: selbst geschriebener Service Worker plus Web-App-Manifest** als Zusatzdateien neben `index.html` (über Vites `public/`-Ordner, unverändert kopiert). Das sind wenige Zeilen, keine Abhängigkeit, und es passt zum Ein-Datei-Build.
- **Verworfen: `vite-plugin-pwa` (Workbox).** Das ist eine große Abhängigkeit für eine einzige 170-KB-Datei und passt schlecht zu `vite-plugin-singlefile`.
- **Verworfen: nur ein Manifest.** Damit wäre die Seite installierbar, aber nicht offline nutzbar. Das Ziel wäre verfehlt.

### Verhalten

- **Update-Strategie (entschieden): zuerst das Netz.** Mit Netz lädt immer die neueste Version und legt sie im Cache ab. Ohne Netz kommt die zuletzt geladene Version aus dem Cache. Es gibt keinen Hinweis „neue Version verfügbar“ und keine Version, die online hängen bleibt.
- **Was in den Cache kommt:** `index.html` (enthält alles), das Manifest und die Icons. Sonst lädt die App nichts.
- **Registrierung:**
  - nur wenn die Seite über `https:` läuft (oder `http://localhost` zum Testen) und nicht im Dev-Server;
  - über `file://` passiert nichts, auch kein Fehler in der Konsole;
  - eine fehlgeschlagene Registrierung bleibt still, denn die App läuft auch ohne.
- **Pfade relativ:** `./sw.js`, Scope `./`, damit es unter `/NoteLearner/` läuft. Der Lernstand (IndexedDB) wird vom Service Worker nicht berührt.
- **Manifest:**
  - Name `NoteLearner`, `start_url` und `scope` `./`, `display: standalone`;
  - Hintergrund- und Theme-Farbe aus den Tokens (dunkel `--bg`);
  - Icons 192 und 512 px als PNG, gerendert aus `logo/notelearner-mark.svg`, dazu ein maskierbares Icon mit Rand. Die PNGs werden einmal erzeugt und eingecheckt, nicht bei jedem Build. Das Erzeugungs-Skript liegt im Repo.
- **Testbarkeit:** Die Logik des Service Workers (Anfrage → Netz, bei Fehler → Cache, Erfolg → Cache aktualisieren) steht in einer reinen Funktion mit übergebenem `fetch` und Cache. Sie wird mit Vitest getestet. Die Registrierungs-Bedingung (`https`, `localhost`, `file`, Dev) ist ebenfalls eine testbare Funktion.
- **Prüfung im Browser:** Den Build über `vite preview` laden, mit Playwright offline schalten und neu laden: Die App startet, der Lernstand ist da. Zusätzlich das Manifest-Installierbarkeits-Panel in Edge prüfen.

## 7. Dem Umsetzer überlassen

- Exakte Formen und Größen der Häkchen- und Kreuz-Punkte innerhalb der Tokens.
- Wie die Kopfzeile unter 870 px umbricht, solange nichts seitlich scrollt und die Bedienelemente erreichbar bleiben.
- Die Reihenfolge der Punkte, sofern jeder Punkt einzeln getestet und grün ist.
- Wo die herausgezogene Sperr-Funktion liegt (`core/unlock.ts` liegt nahe).
- Der Name des Cache und wie alte Caches beim Aktivieren aufgeräumt werden.

## 8. Risiken

- **Service-Worker-Fallen:** Ein fehlerhafter Worker kann eine kaputte Version festhalten. Gegenmittel:
  - zuerst das Netz;
  - der Worker übernimmt sofort (`skipWaiting`/`clients.claim`);
  - er cached nur eigene Dateien.

  Notfalls hilft ein Deploy mit einem Worker, der sich selbst abmeldet.
- **Kopfzeilen-Umbruch** kann andere Seiten verschieben. Deshalb Browser-Prüfung auf Karten, Weak Spots und Testseite in beiden Designs.
- **Die Sperr-Änderung** greift in den Lernstand ein. Sie sperrt nur nach Absicht (Senken). Die Startmenge bleibt immer frei, und Anheben gibt zurück.
