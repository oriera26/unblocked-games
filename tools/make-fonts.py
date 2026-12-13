#!/usr/bin/env python3
"""
make-fonts.py · les fonts de la web, en WOFF2.

Les fonts de SF Pro Display venien en OTF (CFF), que és un format
 pensat per imprimir: 292–328 KB per fitxer. Al navegador, en canvi,
 només cal WOFF2, que és el mateix dibuix comprimit amb Brotli: entre
 quatre i cinc vegades més petit, amb el dibuix idèntic.

Els OTF originals es queden al repositori (sónen la font per
tornar-ho a fer); els WOFF2 són els que fa servir la web. El lloc
publicat només puja els WOFF2 (vegeu `tools/make-remote-list.mjs`).

Ús:
    pip install fonttools brotli
    python tools/make-fonts.py
"""

import glob
import os
import sys

from fontTools.ttLib import TTFont

DIR = "assets/fonts"

# La consola de Windows no sap escriure la fletxa ni altres signes.
try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:  # pragma: no cover
    pass


def convert(src: str) -> tuple[str, int, int]:
    """Converteix un OTF en WOFF2 i hi escriu al costat.

    Retorna (ruta, mida original, mida nova).
    """
    dst = os.path.splitext(src)[0] + ".woff2"

    font = TTFont(src)
    # `font.flavor = "woff2"` fa que la.fontTools ho escrigui
    # comprimit amb Brotli en comptes de CFF.
    font.flavor = "woff2"
    font.save(dst)

    before = os.path.getsize(src)
    after = os.path.getsize(dst)
    font.close()
    return dst, before, after


def main() -> int:
    if not os.path.isdir(DIR):
        print(f"no hi ha la carpeta {DIR}", file=sys.stderr)
        return 1

    fonts = sorted(set(glob.glob(os.path.join(DIR, "*.OTF")) + glob.glob(os.path.join(DIR, "*.otf"))))
    if not fonts:
        print("no hi ha cap OTF", file=sys.stderr)
        return 1

    total_before = total_after = 0
    for src in fonts:
        dst, before, after = convert(src)
        total_before += before
        total_after += after
        print(
            f"  {os.path.basename(dst):38s} "
            f"{before / 1024:7.1f} KB → {after / 1024:6.1f} KB "
            f"({after / before * 100:.0f}%)"
        )

    print(
        f"\n[fonts] {len(fonts)} fitxers · "
        f"{total_before / 1024:.1f} KB → {total_after / 1024:.1f} KB "
        f"({total_after / total_before * 100:.0f}%)"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
