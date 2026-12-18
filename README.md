# Skatliste – Web-App (PWA) für den Skatabend

Ersetzt die Excel-Tabellen `Skat YYYY-MM-DD.xlsx`: Spieler wählen, Spiele per Rechner eintragen,
Bock wird automatisch gezählt, Abrechnung in Euro, alle Abende in einer Datenbank auf dem iPhone.

## Ordner

| Datei / Ordner | Zweck |
|---|---|
| `index.html`, `css/`, `js/` | Die App (kein Build nötig, reines HTML/CSS/JS) |
| `js/skat.js` | Rechenkern: Spielwert, Bock-Zähler, Abrechnung (ohne UI) |
| `js/db.js` | IndexedDB-Datenbank (Spieler, Abende, Einstellungen) |
| `js/app.js` | Oberfläche |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline-Fähigkeit + Homescreen-Installation |
| `data/altdaten.json` | Alle alten Excel-Abende (96 Abende, 1.704 Spiele), in der App unter ⚙️ → „Alte Excel-Abende laden“ |
| `tools/import_excel.py` | Erzeugt `data/altdaten.json` aus den Excel-Dateien und prüft die Abrechnung gegen Excel |
| `tools/make_icons.py` | Erzeugt die Icons |
| `tools/make_qr.py` | Erzeugt `icons/qr.svg` (QR-Code mit App-Link, in der App unter ⚙️ → „App weitergeben“) |
| `tools/requirements.txt` | Python-Abhängigkeiten nur für die Skripte (`pip install -r tools/requirements.txt`) |
| `docs/STAND.md` | Projektstand, Entscheidungen, Architektur – Einstieg für die Weiterentwicklung |

## Regeln, wie sie umgesetzt sind

- 1 Punkt = 0,1 Cent. Jeder zahlt jedem Mitspieler dessen Zehntel (gerundet wie in der Excel) – bei 4 Spielern zahlt auch der aussetzende Geber.
- Linker Spieler in der Sitzordnung ist erster Geber, dann reihum. Bei 4 Spielern kann der Geber nicht Alleinspieler sein.
- Spielwert = Grundwert × (Spitzen + 1 + Hand + Schneider + angesagt + Schwarz + angesagt + Ouvert); Null 23/35/46/59.
- Verlorenes Spiel zählt doppelt, Kontra ×2, Re ×2, Bock ×2.
- Bockrunde (= Spieleranzahl Spiele) wird ausgelöst durch: einfacher Spielwert ≥ 100, 60 Augen, verlorenes Kontra (ein Gegenspieler hat Kontra gegeben und der Alleinspieler verliert) – oder manuell. Mehrere Auslöser addieren sich. Eingepasste Spiele verbrauchen keinen Bock.
- Alle Regeln sind unter ⚙️ Einstellungen umschaltbar.

## Lokal testen (PC)

```
cd SkatApp
python -m http.server 8000
```
Dann im Browser `http://localhost:8000` öffnen. Vom iPhone im selben WLAN: `http://<IP-des-PCs>:8000`
(ohne HTTPS funktioniert die App, aber nicht der Offline-Modus).

## Auf dem iPhone installieren (GitHub Pages, kostenlos, HTTPS)

1. Neues GitHub-Repository anlegen (z. B. `skatliste`, darf privat sein, Pages ist trotzdem öffentlich erreichbar).
2. Den Inhalt dieses Ordners `SkatApp` in das Repository pushen.
3. Repository → Settings → Pages → Source „Deploy from a branch“, Branch `main`, Ordner `/ (root)`.
4. Nach ca. 1 Minute ist die App unter `https://<benutzer>.github.io/skatliste/` erreichbar.
5. Auf dem iPhone in Safari öffnen → Teilen-Symbol → **„Zum Home-Bildschirm“**. Fertig – die App läuft dann offline und im Vollbild.
6. In der App ⚙️ → „Alte Excel-Abende laden“, um die Historie zu übernehmen.

Für Mitspieler: in der App ⚙️ → **„App weitergeben“** zeigt einen QR-Code und den Link zum Teilen.
Jeder hat seine eigene lokale Datenbank;
der Abrechner teilt das Ergebnis über den „Teilen“-Button. Die Abrechnung zeigt, wer wie viel auf den Tisch legt
und wer wie viel davon nimmt – Einzelzahlungen zwischen Spielern gibt es nicht.

## Datensicherung

Die Daten liegen nur auf dem Gerät (IndexedDB). Unter ⚙️ → „Sicherung exportieren“ wird eine JSON-Datei erzeugt,
die sich in iCloud/OneDrive ablegen und auf jedem Gerät wieder importieren lässt.

## Altdaten neu erzeugen

```
pip install openpyxl
python tools/import_excel.py "S:\OneDrive_privat\OneDrive\Dokumente\Skat"
```
