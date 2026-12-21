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
| `version.json` | Aktuelle, online abrufbare App-Version für die Updateprüfung |
| `data/altdaten.json` | Private historische Excel-Abende; nicht auf den Webspace hochladen |
| `tools/import_excel.py` | Erzeugt `data/altdaten.json` aus den Excel-Dateien und prüft die Abrechnung gegen Excel |
| `tools/make_icons.py` | Erzeugt die Icons |
| `tools/make_qr.py` | Erzeugt `icons/qr.svg` (QR-Code mit App-Link, in der App unter ⚙️ → „App weitergeben“) |
| `tools/build_webspace.py` | Erstellt ein Upload-ZIP nur mit den benötigten App-Dateien |
| `tools/upload_webspace.py` | Lädt dieselben App-Dateien per SFTP hoch |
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

## Umzug auf den Webspace

1. In der **bisher verwendeten** App auf dem bisherigen Gerät unter ⚙️ → „Sicherung exportieren“
   eine JSON-Datei erstellen und sicher aufbewahren. Darin stehen Spieler, Einstellungen und
   alle aktuell gespeicherten Abende. Die alte App und ihre Daten vorerst nicht löschen.
2. Beim Webhoster `skat.roschuba.de` auf das Webverzeichnis `/skat` zeigen lassen und HTTPS
   mit einem gültigen Zertifikat aktivieren.
3. Ein Paket nur mit den benötigten Dateien erstellen (im Projektordner):

   ```sh
   python3 tools/build_webspace.py
   ```

4. Das ZIP auf dem eigenen Gerät oder beim Hoster entpacken und **seinen Inhalt** per SFTP
   oder Dateimanager nach `/skat` hochladen. `index.html`, `sw.js` und die Verzeichnisse
   `css`, `js` und `icons` müssen unmittelbar in `/skat` liegen. Kein `data/`, `tools/`,
   `docs/`, `.git/`, keine Sicherungen und nicht das gesamte Repository hochladen.
   Falls `/skat` schon Dateien enthält, prüfen, dass dort keine alten Altdaten oder
   Sicherungsdateien öffentlich liegen; diese nicht benötigten Dateien beim Hoster entfernen.
5. `https://skat.roschuba.de/` öffnen. Die App muss ohne Spieler und Abende starten.
   Prüfen, dass `https://skat.roschuba.de/data/altdaten.json` keine historischen Daten
   ausliefert. Bei einem Fehler die Veröffentlichung korrigieren, bevor die Adresse geteilt wird.
6. Auf dem iPhone in Safari die neue Adresse öffnen → Teilen → **„Zum Home-Bildschirm“**.
   Die neu installierte App öffnen und unter ⚙️ → „Sicherung importieren“ die Datei aus
   Schritt 1 auswählen. Spieler, Einstellungen und Anzahl der Abende mit der alten App
   vergleichen und einen Abend prüfen. Anschließend eine neue Sicherung exportieren.
7. Erst nach erfolgreicher Prüfung GitHub Pages im Repository unter Settings → Pages
   abschalten. Die alte Installation und die Sicherung zunächst behalten.

### Spätere Änderungen per VS-Code-Task hochladen

- Die Zugangsdaten stehen lokal in `~/.config/skatliste/ionos-upload.ini`, außerhalb des
  Repositorys. Die Datei enthält das Passwort im Klartext und muss privat bleiben
  (`chmod 600 ~/.config/skatliste/ionos-upload.ini`). Werte ohne Anführungszeichen eintragen.
- Voraussetzung: `python3`, `curl` mit SFTP-Unterstützung und ein verifizierter SSH-Hostschlüssel
  des Servers in `~/.ssh/known_hosts`. Bei der ersten Verbindung den vom Server angezeigten
  Fingerabdruck unabhängig anhand der Angaben des Providers prüfen, bevor er akzeptiert wird;
  ein geänderter oder unbekannter Schlüssel darf nicht ungeprüft akzeptiert werden.
  Dazu kann im eigenen Terminal `sftp -P PORT BENUTZER@HOST` verwendet werden, mit den
  Werten aus der Konfiguration. Nach erfolgreicher Anmeldung die Verbindung mit `exit` beenden.
- In VS Code **Terminal → Task ausführen → „Skatliste: Auf Webspace hochladen“** wählen.
  Alternativ im Projektordner `python3 tools/upload_webspace.py` ausführen.
- Die Task überschreibt nur die App-Dateien aus der Freigabeliste in `tools/build_webspace.py`
  und entfernt keine anderen Dateien auf dem Server. Sie lädt den Service Worker und danach
  `version.json` zuletzt hoch.
  Bei einem Fehler kann ein Teil der Dateien bereits aktualisiert sein; nach Behebung erneut
  ausführen und die Website prüfen. Neue öffentliche App-Dateien müssen auch in die Freigabeliste.
- `remote_directory` ist der Pfad aus Sicht des SFTP-Zugangs: `/skat` ist absolut, `skat`
  relativ zum Startverzeichnis. Der beim Hoster angezeigte Domain-Zielpfad kann davon abweichen.

Die neue Adresse hat einen eigenen lokalen Speicher. Safari und eine Home-Bildschirm-App
können ebenfalls getrennte Speicher verwenden: Die Sicherung in der Installation importieren,
die anschließend tatsächlich genutzt wird. Die Daten werden nicht automatisch synchronisiert.
Der Import ergänzt Spieler und Abende; Abende mit gleicher ID werden überschrieben,
vorhandene Spieler mit gleicher ID bleiben erhalten und enthaltene Einstellungen werden
übernommen. Deshalb die Sicherung am besten in die frisch installierte, leere App importieren.

**Datenschutz:** Die bisherige historische Datei bleibt im Repository und ist bzw. war über
GitHub Pages öffentlich erreichbar. Sie wird für die neue App nicht benötigt und darf nicht
auf den Webspace. Das Abschalten von Pages löscht weder die Git-Historie noch vorhandene Kopien;
bei öffentlichem Repository bleiben dort veröffentlichte Daten zugänglich.

Für Mitspieler: in der App ⚙️ → **„App weitergeben“** zeigt einen QR-Code und den Link zum Teilen.
Jeder hat seine eigene lokale Datenbank;
der Abrechner teilt das Ergebnis über den „Teilen“-Button. Die Abrechnung zeigt, wer wie viel auf den Tisch legt
und wer wie viel davon nimmt – Einzelzahlungen zwischen Spielern gibt es nicht.

## App aktualisieren

Unter ⚙️ Einstellungen zeigt die App ihre installierte Version. „Auf Update prüfen“ fragt
online die Version auf dem Server ab. Falls eine neuere Version verfügbar ist, installiert
„Update … installieren“ sie und öffnet die App neu. Die lokalen Spielerdaten und Abende
bleiben erhalten. Ohne Internetverbindung ist keine Updateprüfung möglich.

Für eine neue Veröffentlichung die Versionsnummer in `js/app.js`, `sw.js` und `version.json`
identisch erhöhen und alle App-Dateien hochladen. `version.json` muss zuletzt veröffentlicht
werden, damit die App kein noch unvollständiges Update ankündigt. Der Webserver muss sie
über HTTPS erreichbar machen; die App fragt sie ohne Cache ab.

## Datensicherung

Die Daten liegen nur auf dem Gerät (IndexedDB). Unter ⚙️ → „Sicherung exportieren“ wird eine JSON-Datei erzeugt.
Sie muss regelmäßig sicher aufbewahrt werden, da beim Geräteverlust oder Löschen von Browserdaten
auch die lokalen Daten verloren gehen können. Die Datei enthält persönliche Daten und gehört nicht
auf den öffentlich zugänglichen Webspace.

## Altdaten neu erzeugen

```
pip install openpyxl
python tools/import_excel.py "S:\OneDrive_privat\OneDrive\Dokumente\Skat"
```
