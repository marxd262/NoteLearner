# Ton beim Antworten – Design

Stand 2026-12-01. In Karten und Weak Spots erklingt beim Antworten der Ton der Stelle, gerechnet als E-Gitarre mit Verstärker. Das ergänzt die Abfrage um eine Hör-Ebene.

## 1. Absicht

Dieselbe Verknüpfung Stelle ↔ Name soll über möglichst viele Sinne und Wege verankert werden. Das ist dieselbe Begründung wie bei „Text → Name“. Wer eine Stelle wählt, hört sofort, wie sie klingt. Bei einer falschen Wahl hört er den Unterschied zum richtigen Ton.

- **Erfolg heißt:** Jede Antwort in Karten und Weak Spots per Tastatur-Eingabe klingt wie eine gute E-Gitarre, in der richtigen Oktave. Der Ton stört nicht beim Weiterspielen und lässt sich abschalten.

## 2. Ziele, Nicht-Ziele, Anti-Ziele

- **Ziele:** Ton bei Antworten in allen vier Kartentypen, nach den Regeln in §5. Klang wie Variante B des Prototyps. Schalter in den Einstellungen.
- **Nicht-Ziele:**
  - kein Ton im Drill, denn dort läuft das Metronom;
  - keine Klang-Auswahl;
  - kein Hall;
  - keine Lautstärke-Einstellung (das regelt das System);
  - kein Ton bei Gitarren-Eingabe.
- **Anti-Ziele:**
  - kein Ton, den das Mikrofon wieder als Antwort aufnimmt;
  - keine Audio-Dateien im Build;
  - kein spürbares Warten auf den Ton;
  - keine Verzögerung der nächsten Frage.

## 3. Rahmen

- Wie bisher:
  - keine neue Abhängigkeit;
  - `file://` und GitHub Pages;
  - Texte auf Deutsch und Englisch;
  - jede Änderung zuerst mit einem Test, der rot ist.
- **Kein AudioWorklet**, denn es braucht eine eigene Moduldatei und ist über `file://` unzuverlässig. Töne werden in JavaScript vorberechnet und über Web Audio als Puffer abgespielt.
- **Ton erst nach einer Nutzeraktion:** Browser erlauben Ton erst nach einer Aktion. Der Audio-Kontext entsteht beim ersten Ton und wird beim Verlassen der Seite geschlossen, wie das Metronom im Drill.

## 4. Ansätze (verglichen per Prototyp, nach Gehör entschieden)

Im Prototyp hat der Nutzer elf Varianten direkt gegeneinander gehört:
- Einfache Karplus-Strong-Varianten mit geschätzten Werten klangen nach Cembalo, Klavier oder Harfe.
- Veröffentlichte Modelle (Faust/STK Akustik und E-Gitarre, André Michelle) waren besser, aber nicht überzeugend.
- **Gewählt: Variante B.**
  - Ein Saitenmodell, kalibriert auf eine trockene Aufnahme der E-Gitarre des Nutzers.
  - Dazu eine weiche Sättigung und eine Box aus acht Standard-Filtern. Deren Klangkurve ist an die Messung derselben Aufnahme durch Helix Native angepasst, im Mittel 1,4 dB Abweichung zwischen 70 Hz und 8 kHz.
  - Nach Gehör „fast gleich“ wie Variante 9, aber ohne fremde Impulsantwort im Build.
- **Verworfen:**
  - Oszillator-Ton: klingt nach Synthesizer;
  - Gitarren-Samples: das Mehrfache an Dateigröße, Lizenzfragen;
  - nur Saite trocken (Variante 7) oder mit Box (Variante 8): weniger gut;
  - Variante 9 mit gemessener Impulsantwort: klanglich gleichwertig, aber eine Kopie aus einem kommerziellen Amp-/Box-Modell im öffentlichen Repo;
  - frei lizenzierte Box-Impulsantworten: nicht nötig, weil B so nah an 9 liegt.

## 5. Verhalten (entschieden)

- **Name → Position (Klick aufs Griffbrett):**
  - Der Klick spielt sofort die geklickte Stelle, in deren echter Tonhöhe (Saite plus Bund).
  - War sie falsch, folgt nach 0,4 s der Ton der gefragten Stelle. Bei mehreren richtigen Bünden (0 und 12) ist es der tiefere.
- **Zonen:** Jeder Klick spielt die geklickte Stelle. Es gibt keinen „richtigen Ton danach“, weil mehrere Stellen richtig sind.
- **Position → Name und Text → Name:** Nach der Antwort, per Knopf oder Tastatur, erklingt der Ton der gefragten Stelle, richtig oder falsch.
- **Bei Gitarren-Eingabe nie:** Das Mikrofon würde den Ton aufnehmen. Gilt auch für Korrektur-Klicks nach einer Gitarren-Antwort.
- **Schalter:** „Ton beim Antworten“ (en „Sound on answers“) im Einstellungs-Popover von Karten und Weak Spots, gespeichert in den Einstellungen, standardmäßig an.
- **Wann der Ton endet (Wunsch des Nutzers: nichts klingt in die nächste Note hinein):**
  - **Neue Frage:** Sobald die nächste Frage erscheint, egal ob per Auto-Weiter, Space oder Klick, wird der laufende Ton in 30 ms ausgeblendet. Ein harter Schnitt würde knacken. Ein noch geplanter „richtiger Ton danach“ (0,4 s) wird gestrichen.
  - **Pause, Ende, Seite verlassen:** Dasselbe gilt beim Pausieren, Beenden, Verlassen der Seite und beim Abschalten des Schalters.
  - **Neuer Ton:** Es klingt immer nur ein Ton. Ein neuer Ton blendet den vorigen in 30 ms aus, zum Beispiel beim richtigen Ton nach einem Fehlklick oder beim nächsten Klick in einer Zone. So bleiben falsch und richtig klar unterscheidbar.
  - **Sonst** klingt der Ton natürlich aus, maximal 2,2 s.

## 6. Klang (entschieden: Variante B, Werte gemessen)

Alle Zahlen stammen aus den Messungen und müssen so übernommen werden.

- **Saitenmodell:** erweitertes Karplus-Strong (Jaffe & Smith) in einer Schleife:
  - **Tonhöhe:** `f = 440·2^((midi−69)/12)`, `midi = offene Saite + Bund`, offene Saiten `[40, 45, 50, 55, 59, 64]`.
  - **Schleifenverzögerung** = `sr/f`. Sie besteht aus einer ganzzahligen Verzögerung `N`, einem Allpass erster Ordnung für den Rest `d` und der Phasenverzögerung des Schleifenfilters bei `f`. `d` liegt in `[0,418, 1,418)`, Koeffizient `η = (1−d)/(1+d)`. Gefordert ist eine Stimmung auf ±3 Cent an allen 78 Stellen; gemessen im Prototyp ±0,1 Cent.
  - **Schleifenfilter:** einpolig, `y = g(1+a)·x − a·y[−1]`.
    - `g` und `a` werden je Ton so gelöst, dass die Abklingrate der Obertöne 1–10 (gewichtet 1/k) der gemessenen Kurve `D(F)` folgt, mit F in kHz und D in dB/s:
      - umwickelte Saiten (E, A, D): `D(F) = −5,60 − 1,63·F − 5,11·F²`
      - blanke Saiten (G, B, e): `D(F) = −5,53 − 7,52·F + 0,17·F²`
    - Abklingen je Durchlauf = `D(F)/f` dB, höchstens −0,002 dB.
    - Suchbereich `a ∈ [−0,7, 0]`, Schrittweite 0,005. `g` folgt aus dem Grundton.
  - **Anregung:** eine Periode, additiv aus dem gemessenen Startspektrum: `A_k = sin(πk·βp)·sin(πk·βu)·k^−1,7`, `k` bis `0,45·sr/f`.
    - Anschlag `βp = 0,230` und Tonabnehmer `βu = 0,175`, beide als Anteil der leeren Saite vom Steg, auf die gegriffene Länge umgerechnet: `β·2^(Bund/12)`, höchstens 0,5.
    - Dazu 2 % Rauschen als Plektrum-Spur.
  - **Ausgabe:**
    - Gleichanteil-Filter `y = 0,999·(y[−1] + x − x[−1])`;
    - normiert auf Spitze 0,8;
    - Länge 2,2 s;
    - lineares Ausblenden über die letzten 0,1 s.
- **Verstärker und Box:**
  - **Pegel:** Der Ton wird auf den Pegel der trockenen Aufnahme gebracht: Spitze `dryPeak = 0,221`, also `× 0,221/0,8`.
  - **Sättigung:** weich, `tanh(6·x)/6`.
  - **Box:** acht Filter in Reihe, Biquads nach dem RBJ-Kochbuch, dieselben Formeln wie Web Audios `BiquadFilterNode`, Frequenzen in Hz, also für jede Abtastrate gültig:
    - Hochpass 95,0 Hz, Q 0,707
    - Tiefpass 2267 Hz, Q 0,707
    - Glocke 98,9 Hz, Q 0,958, +16,81 dB
    - Glocke 253,2 Hz, Q 2,297, +2,47 dB
    - Glocke 503,9 Hz, Q 2,871, −2,98 dB
    - Glocke 2556 Hz, Q 0,493, +18,17 dB
    - Glocke 3555 Hz, Q 0,882, +11,04 dB
    - Glocke 7245 Hz, Q 0,493, −27,82 dB
  - **Ausgang:** Verstärkung `1,8 · 10^(−0,224/20)`. Die Spitzen liegen dann bei etwa 0,6–0,9; geprüft wurden drei Stellen.
- **Abtastrate:** Es gibt keine Bindung an 44,1 kHz. Saite und Filter rechnen in der Rate des Audio-Kontexts.
- **Vorberechnung:**
  - Jeder Ton wird beim ersten Spielen komplett in JavaScript berechnet: Saite, Sättigung, Filter. Danach wird er als fertiger Puffer zwischengespeichert, höchstens 78.
  - Ziel: Der erste Ton kommt ohne hörbare Verzögerung, unter 50 ms. Die Saite plus acht Biquads über 2,2 s ist im Prototyp ein Bruchteil davon.

## 7. Testbarkeit

- Die Klangerzeugung samt Sättigung und Filtern ist eine reine Funktion, etwa `renderNote(string, fret, sampleRate): Float32Array`, ohne Web Audio:
  - **Stimmung:** Die vorhandene YIN-Tonerkennung (`src/audio/pitch.ts`) misst alle 78 Stellen. Toleranz ±3 Cent; die Präzision von YIN ist der Grund für die Toleranz.
  - **Tonabnehmer-Fingerabdruck** auf leeren Saiten: Der 4. Oberton ist schwächer als der 3.
  - **Abklingen:** Der Pegel bei 1,5 s liegt deutlich unter dem bei 0,1 s.
  - **Pegel:** Die Spitze liegt im erwarteten Bereich.
- Das Abspielen geht über eine übergebene Abhängigkeit mit `play(string, fret)` und `stop()`. Die Karten-Tests prüfen:
  - wann gespielt wird;
  - die Reihenfolge falsch → richtig nach 0,4 s;
  - nichts bei Gitarre;
  - nichts bei abgeschaltetem Schalter;
  - dass beim Erscheinen der nächsten Frage, bei Pause und beim Verlassen `stop()` gerufen und ein geplanter Ton gestrichen wird.

## 8. Dem Umsetzer überlassen

- Dateinamen und Aufteilung, naheliegend `src/audio/guitar-voice.ts` (Synthese, Sättigung, Filter) und ein kleiner Player in `src/ui/`.
- Der genaue Platz des Schalters im Popover.

## 9. Risiken

- **Herkunft der Klangwerte:**
  - Saite, Anschlag und Tonabnehmer sind aus der eigenen Gitarre des Nutzers gemessen.
  - Die acht Box-Filter sind an eine Messung durch Helix Native angepasst. Im Build stehen nur diese wenigen Kurvenwerte, keine Impulsantwort und keine Aufnahme. Der Nutzer hat diesen Weg bewusst statt der gemessenen Impulsantwort gewählt.
- **Rechenzeit beim ersten Ton:** gering, siehe §6. Der Umsetzer misst sie im Browser.
- **Mikrofon-Rückkopplung:** ausgeschlossen, weil bei Gitarren-Eingabe nie gespielt wird.
- **Lautstärke-Sprünge:** Die Verstärkung von 1,8 ist im Prototyp über drei Stellen geprüft. Der Umsetzer prüft im Browser über alle Saiten.
