"""Lädt nur die freigegebenen App-Dateien per SFTP auf den Webspace."""

import configparser
import os
import subprocess
import sys
from pathlib import Path, PurePosixPath
from urllib.parse import quote

from build_webspace import FILES, ROOT

CONFIG = Path.home() / ".config/skatliste/ionos-upload.ini"


def load_config(path):
    if path.stat().st_mode & 0o077:
        raise ValueError(f"Zugriffsrechte zu weit: chmod 600 {path}")
    config = configparser.ConfigParser(interpolation=None)
    try:
        with path.open(encoding="utf-8") as file:
            config.read_file(file)
        section = config["upload"]
        protocol = section["protocol"]
        host = section["host"]
        port = section.getint("port")
        username = section["username"]
        password = section["password"]
        remote = section["remote_directory"]
    except (configparser.Error, KeyError) as error:
        raise ValueError("Upload-Konfiguration ist unvollständig oder ungültig") from error
    if protocol.lower() != "sftp":
        raise ValueError("Nur SFTP wird unterstützt")
    if not host or any(c in host for c in "/:@?# \t\r\n") or not 1 <= port <= 65535:
        raise ValueError("SFTP-Host oder Port ist ungültig")
    if not username or ":" in username or not password or any(
        c in username + password for c in "\r\n"
    ):
        raise ValueError("SFTP-Benutzername oder Passwort ist ungültig")
    remote_path = PurePosixPath(remote)
    if not remote or remote_path in (PurePosixPath("/"), PurePosixPath(".")) or ".." in remote_path.parts:
        raise ValueError("Upload-Verzeichnis muss angegeben sein und darf nicht /, . oder .. sein")
    return host, port, username, password, remote


def upload(path=CONFIG):
    host, port, username, password, remote = load_config(path)
    files = [name for name in FILES if name not in ("sw.js", "version.json")] + ["sw.js", "version.json"]
    for name in files:
        if not (ROOT / name).is_file():
            raise FileNotFoundError(f"App-Datei fehlt: {name}")

    credentials = (username + ":" + password).replace("\\", "\\\\").replace('"', '\\"')
    curl_config = f'user = "{credentials}"\n'
    remote_prefix = "" if remote.startswith("/") else "~/"
    for name in files:
        remote_file = str(PurePosixPath(remote) / name).lstrip("/")
        url = f"sftp://{host}:{port}/{remote_prefix}{quote(remote_file, safe='/')}"
        print(f"Lade {name} hoch …", flush=True)
        subprocess.run(
            [
                "curl", "-q", "--fail", "--show-error", "--silent",
                "--ftp-create-dirs", "--connect-timeout", "20", "--max-time", "120",
                "--config", "-", "--upload-file", os.fspath(ROOT / name), url,
            ],
            input=curl_config,
            text=True,
            check=True,
        )
    print("Upload abgeschlossen.")


if __name__ == "__main__":
    try:
        upload()
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        print(f"Upload fehlgeschlagen: {error}", file=sys.stderr)
        sys.exit(1)
