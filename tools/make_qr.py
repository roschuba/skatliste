"""Erzeugt icons/qr.svg mit dem Link zur App (zum Weitergeben an Mitspieler).

Aufruf: python tools/make_qr.py [URL]
"""
import os
import sys

import segno

URL = sys.argv[1] if len(sys.argv) > 1 else "https://roschuba.github.io/skatliste/"
OUT = os.path.join(os.path.dirname(__file__), "..", "icons", "qr.svg")

qr = segno.make(URL, error="m")
qr.save(OUT, kind="svg", scale=8, border=2, dark="#111111", light=None, xmldecl=False, svgclass=None, lineclass=None)
print(f"QR-Code für {URL} -> {os.path.abspath(OUT)}")
