# Kartentyp „Text → Name“ – Design

Stand 2026-12-01. Ein vierter Kartentyp für Karten und Weak Spots: Die Frage ist ein Text („Saite 3 · Bund 5“), die Antwort der Tonname.

## 1. Absicht

Dieselbe Verknüpfung Stelle ↔ Name soll über möglichst viele verschiedene Wege abgerufen werden, damit sie im Gedächtnis mehrfach verankert ist (Abruf über verschiedene Wege). Position → Name zeigt die Stelle als Punkt auf dem Griffbrett. „Text → Name“ nennt sie nur mit Worten. Der Weg im Kopf geht dann von Text über den Ort zum Namen.

- **Erfolg heißt:** Text → Name ist ein ankreuzbarer Typ wie die anderen. Er hat einen eigenen Lernstand und zeigt, ob dieser Weg schon trägt, unabhängig von Position → Name.

## 2. Ziele, Nicht-Ziele, Anti-Ziele

- **Ziele:**
  - Neuer Typ in der Typen-Auswahl von Karten und Weak Spots.
  - Eigene Statistik je Stelle.
  - Eigene Heatmap auf der Fortschrittsseite.
  - Auftauchen in Weak Spots.
- **Nicht-Ziele:**
  - Keine eigene Freischalt-Reihenfolge.
  - Keine eigene Ziel-Zeit-Einstellung.
  - Keine Gitarren-Antwort.
  - Keine weiteren Text-Varianten wie „Name → Text“ oder Bundnamen in Worten (später möglich).
- **Anti-Ziele:**
  - Kein versteckter Hinweis auf dem Griffbrett während der Frage. Sonst wäre es wieder Position → Name.
  - Antworten in diesem Modus verändern weder den Lernstand noch die Freischaltung von Position → Name.

## 3. Rahmen

- Wie bisher:
  - keine neue Abhängigkeit;
  - `file://` und GitHub Pages;
  - alle Texte auf Deutsch und Englisch;
  - beide Designs, Design-Tokens;
  - jede Änderung zuerst mit einem Test, der rot ist.
- **Saiten-Zählung wie in der ganzen App:** Saite 1 ist die hohe e-Saite, Saite 6 die tiefe E-Saite (`stringNumber`).
- **Gespeicherte Daten:** Ein älterer Stand ohne den neuen Typ lädt unverändert. Ein neuer Stand mit dem Typ in `cardTypes` muss beim Import gültig sein.

## 4. Ansätze

- **Gewählt: eigener Kartentyp nach dem Muster der Zonen.**
  - Eigene Karten-IDs je Stelle.
  - Die Freischaltung wird von Position → Name abgeleitet, so wie Zonen von Name → Position abgeleitet werden (`unlockedZoneIds`).
  - Beantwortet wird über denselben Weg wie Position → Name.
- **Verworfen: Position → Name nur anders anzeigen.** Das ergibt gemeinsamen Lernstand (Variante B), den der Nutzer abgewählt hat: Ein schwacher Weg fiele nicht auf, und langsameres Lesen zöge den Stand von Position → Name herunter.
- **Verworfen: allgemeines Konzept „Abrufweg“ für alle Typen.** Das wäre ein Umbau ohne Not für einen neuen Typ. Das Zonen-Muster trägt.

## 5. Verhalten (entschieden)

- **Lernstand (Variante A, vom Nutzer gewählt):**
  - Jede Stelle hat eine eigene Karte, ID `<instrument>:text2name:<saite>:<bund>`, mit eigener Statistik.
  - Freigeschaltet ist genau, was bei Position → Name freigeschaltet ist.
  - Antworten hier schalten nichts frei und sperren nichts.
- **Ziel-Zeit:** die von Position → Name (`targetMs.pos2name`). Ändert sie sich, gilt das für beide. Das Sperren beim Senken betrifft weiterhin nur die Freischaltung von Position → Name, und Text → Name folgt dieser.
- **Frage:**
  - Groß im Frage-Bereich steht nur der Text, Saite und Bund in zufälliger Reihenfolge, je Frage neu gewürfelt:
    - de: „Saite 3 · Bund 5“ oder „Bund 5 · Saite 3“
    - en: „String 3 · fret 5“ oder „Fret 5 · string 3“
  - **Bund 0** heißt „leere Saite 3“ (en „open string 3“), in einer Form ohne Reihenfolge.
  - Das Griffbrett ist während der Frage leer: keine Markierung, keine hervorgehobene Saite.
- **Antwort:** wie bei Position → Name:
  - Buchstaben auf der Tastatur, Vorzeichen-Eingabe und die Namensknöpfe;
  - richtig ist die Tonklasse der Stelle;
  - Zeitmessung, Auto-Weiter und Pausieren wie bei Position → Name.
- **Nach der Antwort:** wie bei Position → Name. Das Griffbrett zeigt die gefragte Stelle und alle Stellen desselben Tons. Die Ergebniszeile nennt Text und Ton. Die Brücke Text → Ort → Name entsteht genau hier.
- **Gitarre:** Wie Position → Name ist der Typ mit Gitarren-Eingabe ausgegraut, mit Hinweis „nur Tastatur“. Die Tastatur-Wahl bleibt gespeichert. Hat jemand mit Gitarre nur tastatur-only Typen gewählt, greift wie heute der Ersatz Name → Position.
- **Weak Spots:** Text → Name ist dort ein normaler Typ. Die Auswahl der schwächsten Karten berücksichtigt ihn, wenn er angekreuzt ist.
- **Typen-Auswahl:**
  - Reihenfolge Position → Name, Text → Name, Name → Position, Zone.
  - Zählung freier Karten wie bei den anderen: Bei Text → Name ist sie gleich der von Position → Name.
  - Neu installierte Stände haben den Typ nicht vorausgewählt (Standard bleibt Position → Name und Name → Position).
- **Fortschrittsseite:**
  - Eine dritte Heatmap „Text → Name“, gleich aufgebaut wie die von Position → Name: ein Punkt je Stelle, Farbe nach Sicherheit, gesperrt grau.
  - Der Popup-Text nennt den Typ.
- **Startseite:**
  - Die Stand-Tabs bleiben bei Position → Name und Name → Position, denn Text → Name hat keine eigene Freischaltung.
  - Wo die Startseite gewählte Typen zählt oder auflistet, zählt Text → Name mit.
- **Daten-Seite, Export/Import:** Die Karten laufen über dieselbe Speicherung wie alle anderen, es braucht keine Sonderbehandlung. Ein Import mit dem neuen Typ ist gültig.

## 6. Dem Umsetzer überlassen

- Wo die Textform der Frage erzeugt wird (eine kleine Funktion mit übergebenem Zufall, testbar).
- Die genaue Darstellung des Textes im Frage-Bereich, innerhalb der bestehenden Typografie-Tokens.
- Wie die Karten-Seite intern unterscheidet. Naheliegend: Text → Name wie Position → Name behandeln, nur Frage-Darstellung und Griffbrett weichen ab.

## 7. Risiken

- **Viele Stellen prüfen heute `dir === "pos2name"`** (Namensknöpfe, Tastatur-Antwort, Auswertung, Griffbrett-Marken). Wird eine vergessen, fehlen im neuen Modus etwa die Namensknöpfe. Gegenmittel: je Verhalten ein UI-Test für den neuen Typ (Knöpfe, Tastatur, Feedback, Gitarre ausgegraut).
- **Der Typ `Direction`** (`pos2name | name2pos`) wird für Ziel-Zeiten und Freischaltung genutzt. Text → Name darf dort nicht als dritte Richtung auftauchen. Sonst entstünden leere Freischalt-Listen oder fehlende Ziel-Zeiten.
