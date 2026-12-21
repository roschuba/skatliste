# Skatliste – Projektstand und Übergabe

Stand: 21.12.2026 · Version v0.2.1 · Ziel: https://skat.roschuba.de/

Diese Datei dient der Übergabe zwischen Entwicklungsumgebungen (Windows-PC → VM ubuntu-dev)
und als Gedächtnis für die Weiterarbeit mit Copilot. Für Bedienung und Deployment siehe [README.md](../README.md).

## Ausgangslage

Rolf (@roschuba) hat seit 2013 jeden Skatabend in einer eigenen Excel-Datei `Skat YYYY-MM-DD.xlsx` erfasst
(123 Dateien in `OneDrive\Dokumente\Skat\`). Die App ersetzt diese Excel-Tabellen. Mitspieler: Lothar, Klaus, Gerhard, Rolf.

Excel-Logik, die exakt nachgebaut wurde (`js/skat.js` → `computeEvening`):
- Spalte je Spieler, Zeile 2 = Euro, Zeile 3 = Anzahl Spiele, Zeile 4 = Punktsumme, ab Zeile 5 die Spiele.
- Linker Spieler = erster Geber, dann reihum (`Geber = Spieler[(Nr-1) mod n]`). Bei 4 Spielern setzt der Geber aus.
- Euro: `Zehntel_i = RUNDEN(Summe_i / 10)`, `Cent_i = n · Zehntel_i − Σ Zehntel` (1 Punkt = 0,1 Cent; jeder zahlt jedem Mitspieler dessen Zehntel, auch der aussetzende Geber).
- Bock-Spalte war ein manueller Countdown (4,3,2,1 bzw. 7,6,5,… bei Überlagerung).
- Validierung: `tools/import_excel.py` rechnet alle Abende nach – 92 von 96 stimmen auf den Cent; die 4 Abweichungen sind Fehler in den Excel-Dateien selbst (nicht neu berechnet, `#REF!`, defekte Matrixzeile).

## Entscheidungen des Nutzers

| Thema | Entscheidung |
|---|---|
| Technologie | PWA (HTML/CSS/JS ohne Build, IndexedDB), Hosting auf eigenem Webspace, Installation via „Zum Home-Bildschirm“ |
| Punkteingabe | Rechner (Spielart, Spitzen, Hand/Schneider/Schwarz/Ouvert, Kontra/Re, Gewonnen/Verloren); importierte Spiele haben `mode: 'manual'` mit festem Endwert |
| Verlorenes Spiel | zählt doppelt (×−2), abschaltbar |
| Bock | Bockspiel = Punkte ×2. Bockrunde = Spieleranzahl Spiele (einstellbar). Auslöser: einfacher Spielwert ≥ 100, 60 Augen, **verlorenes Kontra = Alleinspieler verliert ein Spiel, gegen das ein Gegenspieler Kontra gegeben hat** (nicht umgekehrt!). Mehrere Auslöser addieren sich, manuelles Auslösen möglich, eingepasste Spiele verbrauchen keinen Bock. |
| Abrechnung | **Keine** Paarzahlungen („wer zahlt wem“). Stattdessen: Verlierer legen ihren Betrag auf den Tisch, Gewinner nehmen ihren Anteil. Anzeige: „Auf den Tisch legen“ / „Vom Tisch nehmen“. |
| Altdaten | Historische Excel-Abende liegen weiterhin in `data/altdaten.json`, dürfen aber nicht veröffentlicht werden. Der eigene Club übernimmt seine Daten per Sicherungsimport. |
| Weitergabe | ⚙️ → „App weitergeben“: QR-Code (`icons/qr.svg`) + Link + Teilen-Button |

## Architektur

```
index.html              App-Shell, lädt js/app.js als ES-Modul
js/skat.js              Rechenkern ohne UI (Spielwert, Bock-Zähler, Abrechnung, Formatierung)
js/db.js                IndexedDB-Wrapper: Stores players, evenings, settings
js/app.js               UI: Hash-Router (#/ #/new #/evening/:id #/stats #/settings), Views, Sheets, Aktionen
css/style.css           Mobile-first, Dark Mode, iOS safe-area
sw.js                   Service Worker (Cache first + Netz-Update) – VERSION bei jeder Änderung hochzählen!
manifest.webmanifest    PWA-Manifest
version.json            Online-Versionsinformation für die Updateprüfung
icons/                  App-Icons (generiert), qr.svg
data/altdaten.json      Historische Daten, nicht auf den Webspace hochladen
tools/import_excel.py   Excel → altdaten.json (braucht openpyxl + Zugriff auf die Excel-Dateien)
tools/make_icons.py     Icons ohne Abhängigkeiten erzeugen
tools/make_qr.py        QR-Code erzeugen (braucht segno)
tools/build_webspace.py Upload-ZIP mit App-Dateien ohne Altdaten erstellen
tools/upload_webspace.py dieselbe Freigabeliste per SFTP hochladen
```

Datenmodell (IndexedDB, alles Berechnete wird live gerechnet, nie gespeichert):
```
players:  { id, name, active }
evenings: { id, date 'YYYY-MM-DD', players [ids in Sitzreihenfolge], games [...], note, closed, created, updated }
game:     { id, mode 'calc'|'manual', soloist id|null (null = eingepasst), type kreuz|pik|herz|karo|grand|null,
            spitzen (±n, negativ = ohne), hand, schneider, schneiderAngesagt, schwarz, schwarzAngesagt, ouvert,
            kontra, re, won, augen|null, bockAdd (manuell ausgelöste Bockspiele), points (nur manual), note }
settings: { key, value }  – Schlüssel siehe DEFAULT_SETTINGS in skat.js
```

UI-Muster in `app.js`: `render()` baut die ganze Seite aus Template-Strings neu; Klicks laufen über `data-action`
an die `actions`-Tabelle; Sheets (Bottom-Sheets) über `state.sheet = { kind, ... }`.

## Arbeitsweise / Qualitätssicherung

- Lokal testen: `python3 -m http.server 8000` im Projektordner, Browser im Mobil-Viewport (390×844).
- Für jede Veröffentlichung die Version in `js/app.js`, `sw.js` und `version.json` identisch erhöhen; `version.json` zuletzt hochladen.
- Referenzabend zum Gegenprüfen: `#/evening/xlsx-2026-10-06` muss ergeben Lothar −0,26 € · Klaus −1,34 € · Rolf 0,50 € · Gerhard 1,10 €, Bock-Countdown 4 → 7,6,5,4,3,2,1 → 4 → 3,2,1.
- Deployment auf den Webspace: VS-Code-Task „Skatliste: Auf Webspace hochladen“ oder ZIP
  gemäß README; nur Dateien aus der Freigabeliste in `tools/build_webspace.py` veröffentlichen.
- Commits mit Trailer `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>`.

## Bekannte Lücken / Ideen für später

- Kein Bearbeiten der Sitzordnung nach Abendstart (Spieler nachträglich hinzufügen/entfernen).
- Undo für versehentlich gelöschte Spiele/Abende fehlt (nur confirm-Dialog).
- Statistik ist einfach gehalten (Gesamt, pro Jahr, höchstes Spiel); Ideen: Spielart-Verteilung, Siegquote je Spielart, Verlauf-Diagramm.
- Mehrgeräte-Sync gibt es nicht – jedes iPhone hat seine eigene Datenbank; Austausch nur per JSON-Export/-Import.
- Ramsch, Schieberamsch, Spitzen-Plausibilität (z. B. „mit 4“ bei Grand max.) werden nicht geprüft; Nullspiele haben keine Augen-Eingabe.
- Einfacher-Spielwert-Schwelle für Bock ist auf ≥ 100 gesetzt (vom Nutzer so genannt); prüfen, ob am Tisch 96 oder 120 gemeint ist.
- `tools/import_excel.py` erwartet die Excel-Dateien lokal; auf der VM nur nötig, wenn `altdaten.json` neu erzeugt werden soll.

## Umgebung

- Entwicklung bisher auf Windows (`S:\OneDrive_privat\OneDrive\Dokumente\Skat\SkatApp`), Python 3.12 unter `C:\Users\rolfs\AppData\Local\Programs\Python\Python312`.
- Ziel: Weiterentwicklung auf VM `ubuntu-dev` via VS Code Remote-SSH, Clone nach `~/skatliste`. Die OneDrive-Kopie wird danach gelöscht (Git + OneDrive-Sync vertragen sich nicht).
- Python-Abhängigkeiten nur für `tools/`: `pip install openpyxl segno`.
