# Kartentyp „Alle Stellen“ (All of Note) – Design

Stand 2026-12-01. Ein fünfter Kartentyp für Karten und Weak Spots. Gefragt wird ein Ton, und der Nutzer muss alle Stellen dieses Tons auf Bund 0–12 markieren, per Klick oder auf der Gitarre gespielt.

## 1. Absicht

Wie bei „Text → Name“ und dem Ton beim Antworten soll dieselbe Verknüpfung Stelle ↔ Name über weitere Wege abgerufen werden. Hier geht es um den Überblick: Wo liegt dieser Ton überall?

- **Erfolg heißt:** Der Typ ist ankreuzbar wie die anderen. Er hat eigenen Lernstand und eine eigene Fortschrittsanzeige, und ein Ton ist erst dran, wenn alle seine Stellen gelernt sind.

## 2. Ziele, Nicht-Ziele, Anti-Ziele

- **Ziele:**
  - neuer Typ mit 12 Karten, eine je Tonklasse, über Bund 0–12 auf allen Saiten;
  - Klick- und Gitarren-Antwort;
  - eigene Statistik;
  - Fortschrittszeile;
  - Weak Spots.
- **Nicht-Ziele:**
  - keine Bünde über 12;
  - keine eigene Freischaltung oder Ziel-Zeit-Einstellung;
  - keine Teil-Abfrage noch nicht gelernter Stellen (Variante C, abgewählt).
- **Anti-Ziele:**
  - Es wird nichts Neues erfunden, wo die Zonen es schon lösen: gleiche Klick-, Gitarren- und Auswertungslogik.

## 3. Rahmen

- Wie bisher: keine neue Abhängigkeit, `file://` und GitHub Pages, Texte auf Deutsch und Englisch, beide Designs, jede Änderung zuerst mit einem Test, der rot ist.
- Alte Speicherstände laden unverändert. Ein Import mit dem neuen Typ in `cardTypes` ist gültig. Standard-Auswahl unverändert: Position → Name und Name → Position.

## 4. Ansätze

- **Gewählt: eigener Typ, der die Zonen-Logik mitnutzt (Weg 1).** Technisch ist „Alle Stellen“ eine Zone über Bund 0–12, aber ein eigener `CardKind` mit eigenen Karten-IDs, eigener Statistik und eigener Anzeige.
- **Verworfen: nur eine zusätzliche Zone „0–12“.** Das wäre kein eigener Typ, nicht getrennt ankreuzbar, und es würde sich mit der Zonen-Statistik mischen.

## 5. Verhalten (entschieden)

- **Karten:**
  - 12 Stück, ID `<instrument>:allnote:<pc>`.
  - Die Stellen sind alle Saite/Bund-Paare mit Bund 0–12 und dieser Tonklasse, meist 12–14 Stellen. Bund 0 und 12 sind beide dabei.
- **Freischaltung (Variante A, vom Nutzer gewählt, wie Zonen):** Eine Karte ist frei, wenn alle ihre Stellen bei Name → Position freigeschaltet sind. Antworten hier schalten nichts frei.
- **Ziel-Zeit wie bei Zonen:** Name→Position-Ziel × Anzahl der Stellen.
- **Frage:**
  - Groß steht der Tonname, gespelt wie bei Zonen (Vorzeichen zufällig ♯ oder ♭).
  - Darunter steht de „Bund 0–12 · alle Stellen“, en „Frets 0–12 · every place“.
  - Das Griffbrett ist der Zonen-Bereich 0–12, also das ganze angezeigte Griffbrett.
- **Antwort:**
  - **Per Klick, wie Zonen:** Ein Treffer wird grün markiert, ein Fehlklick rot. Eine Wiederholung auf eine schon markierte Stelle wird ignoriert. Die Karte ist fertig, wenn alle Stellen gefunden sind, richtig nur ohne Fehlklick.
  - **Mit Gitarre Saite für Saite (Variante A, vom Nutzer gewählt):**
    - **Warum:** Die Erkennung hört nur die Tonhöhe, nicht die Saite. Auf Bund 0–12 liegt dieselbe Tonhöhe auf bis zu drei Saiten, etwa E₄ auf e0, B5 und G9. Die Zonen-Logik in beliebiger Reihenfolge kann das nicht eindeutig werten; ein zweites gleiches E₄ würde dort sogar ignoriert, und die Karte wäre nie fertig.
    - **Reihenfolge:** Die Saiten kommen nacheinander dran, tiefe E- bis hohe e-Saite. Die aktuelle Saite ist auf dem Griffbrett hervorgehoben, wie bei Name → Position.
    - **Auf der aktuellen Saite:** Die Stellen sind in beliebiger Reihenfolge zu spielen. Ihre Tonhöhen unterscheiden sich, etwa Bund 0 und 12 um eine Oktave, die Zuordnung ist also eindeutig. Sind alle gefunden, geht es zur nächsten Saite.
    - **Wertung eines gespielten Tons:**
      - Eine noch offene Stelle der aktuellen Saite wird grün.
      - Der richtige Tonname an anderer Stelle, etwa die Oktave auf einer anderen Saite oder schon gefunden, wird ignoriert, wie bei Zonen.
      - Ein falscher Ton ist ein Fehler: rot auf der aktuellen Saite, wenn er dort zwischen Bund 0 und 12 liegt, sonst ein Fehler ohne Stelle.
    - Die Karte ist fertig nach der letzten Saite. Richtig ist sie nur ohne Fehler.
    - Kein Ausgrauen: Der Typ ist gitarrentauglich.
- **Ton beim Antworten:** Wie bei Zonen spielt jeder registrierte Klick seine Stelle, nur bei Tastatur-Eingabe.
- **Nach der Antwort:**
  - Alle Stellen werden gezeigt, Fehlklicks rot.
  - Die Übersicht darunter ist die Name→Position-Tafel, wie bei Zonen.
- **Typen-Auswahl:**
  - Reihenfolge: Position → Name, Text → Name, Name → Position, Zone, Alle Stellen.
  - Name: de „Alle Stellen“, en „All of Note“.
  - Zählung freier Karten „(x/12)“.
- **Weak Spots:** Der Typ ist dort ein normaler Typ. Der Chip auf der Startseite zeigt „C · 0–12“.
- **Fortschrittsseite:**
  - Unter der Zonen-Tabelle steht eine Zeile „Alle Stellen · x / 12 frei“ mit 12 Feldern, eins je Ton (C bis B), gefärbt wie Zonen-Zellen: gesperrt, ungesehen, oder Sicherheit.
  - Das Popup zeigt Ton, „Bund 0–12“, Typname und Verlauf, wie bei Zonen.

## 6. Dem Umsetzer überlassen

- Wie die Zonen-Logik geteilt wird. Naheliegend ist eine Hilfsfunktion „flächige Karte“ (`zone` oder `allnote`), statt jede `dir === "zone"`-Stelle zu verdoppeln.
- Ob `ZoneCard` erweitert wird (`dir: "zone" | "allnote"`) oder ein eigener Kartentyp mit gleichen Feldern (`pc`, `from`, `to`, `positions`) entsteht.

## 7. Risiken

- **Etwa 15 Stellen** im Code unterscheiden heute `dir === "zone"`: Session, Fortschritt, Heatmap, Startseite, Freischaltung, Ziel-Zeit. Wird eine vergessen, fehlen etwa die Gitarren-Antwort oder die Fortschrittszeile.
  - Gegenmittel: eine gemeinsame Prüfung für „flächige Karte“.
  - Dazu je Verhalten ein Test für den neuen Typ: Klick, Fehlklick, fertig, Gitarre, Freischaltung, Fortschrittszeile, Chip.
- **Gitarre:**
  - Die Saite-für-Saite-Logik ist neu, nicht von den Zonen geerbt. Tests:
    - gleiche Tonhöhe auf zwei Saiten zählt je Saite einmal;
    - eine Stelle auf einer späteren Saite wird ignoriert;
    - ein falscher Ton ist ein Fehler;
    - die Hervorhebung wandert mit.
  - Wer eine Stelle der aktuellen Saite auf einer anderen Saite mit gleicher Tonhöhe spielt, bekommt sie trotzdem gutgeschrieben. Die Erkennung kann das nicht unterscheiden.
- **Lange Karte:** 12–14 Stellen dauern. Die Ziel-Zeit skaliert mit der Anzahl, wie bei Zonen, darum ist das eingeplant.
