"""Erstellt ein Upload-Paket ohne historische Daten und Sicherungen."""

import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parent.parent
FILES = [
    "index.html",
    "manifest.webmanifest",
    "sw.js",
    "version.json",
    "css/style.css",
    "js/app.js",
    "js/db.js",
    "js/skat.js",
    "icons/icon-192.png",
    "icons/icon-512.png",
    "icons/apple-touch-icon.png",
    "icons/qr.svg",
]

def main():
    output = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "skatliste-webspace.zip"
    with ZipFile(output, "w", ZIP_DEFLATED) as archive:
        for name in FILES:
            archive.write(ROOT / name, name)
    print(f"Upload-Paket erstellt: {output}")


if __name__ == "__main__":
    main()
