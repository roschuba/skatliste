"""Importiert die alten Skat-Excel-Dateien (Skat YYYY-MM-DD*.xlsx) in data/altdaten.json.

Aufruf:  python tools/import_excel.py [Ordner mit den Excel-Dateien]

Pro Datum wird die Datei mit den meisten Spielen genommen (Kopien / -2-Varianten).
Abende ohne Spiele werden übersprungen. Zur Kontrolle wird die Euro-Abrechnung
nachgerechnet und mit Zeile 2 der Excel verglichen.
"""
import glob
import json
import os
import re
import sys

import openpyxl

PLAYER_IDS = {"lothar": "Lothar", "klaus": "Klaus", "gerhard": "Gerhard", "rolf": "Rolf"}
FIRST_GAME_ROW = 5
LAST_GAME_ROW = 120
BOCK_COL = 7


def round_half_away(x):
    return int(abs(x) + 0.5) * (1 if x >= 0 else -1)


def player_id(name):
    key = name.strip().lower()
    return key if key in PLAYER_IDS else re.sub(r"[^a-z0-9]", "", key)


def read_evening(path):
    ws = openpyxl.load_workbook(path, data_only=True).worksheets[0]
    # Excel zählt jede Textzelle als Spieler, auch ein reines Leerzeichen (kommt 2022-08-04 vor).
    cols = [c for c in range(2, 7) if isinstance(ws.cell(1, c).value, str)]
    players = [ws.cell(1, c).value.strip() for c in cols]
    missing = [n for n in PLAYER_IDS.values() if n not in players]
    players = [p or (missing.pop(0) if len(missing) == 1 else f"Spieler{i + 1}") for i, p in enumerate(players)]

    rows = []
    for r in range(FIRST_GAME_ROW, LAST_GAME_ROW + 1):
        vals = [ws.cell(r, c).value for c in cols]
        nums = [(i, v) for i, v in enumerate(vals) if isinstance(v, (int, float))]
        rows.append((r, nums, ws.cell(r, BOCK_COL).value))
    last = max((i for i, (_, nums, _) in enumerate(rows) if nums), default=-1)
    rows = rows[: last + 1]

    games, counter, warnings = [], 0, []
    for nr, (r, nums, bock_shown) in enumerate(rows, start=1):
        if len(nums) > 1:
            warnings.append(f"Zeile {r}: mehrere Werte, nehme den ersten")
        soloist_idx, points = (nums[0] if nums else (None, 0))
        consumed = 1 if (soloist_idx is not None and counter > 0) else 0
        expected = counter - consumed
        shown = bock_shown if isinstance(bock_shown, (int, float)) else expected
        bock_add = int(shown - expected)
        games.append({
            "id": f"xlsx-{{date}}-{nr}",
            "nr": nr,
            "mode": "manual",
            "soloist": players[soloist_idx] if soloist_idx is not None else None,
            "points": int(points),
            "bock": counter > 0 and soloist_idx is not None,
            "bockAdd": bock_add,
        })
        counter = max(0, expected + bock_add)

    excel_eur = [ws.cell(2, c).value for c in cols]
    return players, games, excel_eur, warnings


def settle(players, games):
    """Excel-Logik: Zehntel = RUNDEN(Summe/10); Cent_i = n*Z_i - Summe(Z)."""
    sums = {p: 0 for p in players}
    for g in games:
        if g["soloist"]:
            sums[g["soloist"]] += g["points"]
    z = {p: round_half_away(s / 10) for p, s in sums.items()}
    total = sum(z.values())
    return [(len(players) * z[p] - total) / 100 for p in players]


def main():
    folder = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "..", "..")
    out = os.path.join(os.path.dirname(__file__), "..", "data", "altdaten.json")

    by_date = {}
    for f in glob.glob(os.path.join(folder, "Skat *.xlsx")):
        m = re.search(r"Skat (\d{4}-\d{2}-\d{2})", os.path.basename(f))
        if not m:
            continue
        players, games, excel_eur, warnings = read_evening(f)
        by_date.setdefault(m.group(1), []).append((len(games), f, players, games, excel_eur, warnings))

    evenings, mismatches, skipped = [], 0, []
    for date in sorted(by_date):
        variants = sorted(by_date[date], key=lambda t: t[0], reverse=True)
        count, f, players, games, excel_eur, warnings = variants[0]
        if count == 0:
            skipped.append(os.path.basename(f))
            continue
        calc = settle(players, games)
        ok = all(abs((e or 0) - c) < 0.005 for e, c in zip(excel_eur, calc))
        if not ok:
            mismatches += 1
            print(f"ABWEICHUNG {date}: Excel {excel_eur} / berechnet {calc}")
        for w in warnings:
            print(f"Hinweis {date}: {w}")
        for g in games:
            g["id"] = g["id"].replace("{date}", date)
            g["soloist"] = player_id(g["soloist"]) if g["soloist"] else None
        evenings.append({
            "id": f"xlsx-{date}",
            "date": date,
            "players": [player_id(p) for p in players],
            "games": games,
            "note": f"Import aus {os.path.basename(f)}",
            "closed": True,
        })

    ids = {pid for ev in evenings for pid in ev["players"]}
    players = [{"id": pid, "name": PLAYER_IDS.get(pid, pid.capitalize()), "active": True} for pid in sorted(ids)]

    with open(out, "w", encoding="utf-8") as fh:
        json.dump({"version": 1, "players": players, "evenings": evenings}, fh, ensure_ascii=False, indent=1)

    total_games = sum(len(e["games"]) for e in evenings)
    print(f"\n{len(evenings)} Abende, {total_games} Spiele -> {os.path.abspath(out)}")
    print(f"Abrechnung stimmt mit Excel überein: {len(evenings) - mismatches}/{len(evenings)}")
    print(f"Übersprungen (0 Spiele): {len(skipped)}")


if __name__ == "__main__":
    main()
