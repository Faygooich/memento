"""Плакатный шрифт заголовков: берёт узкий гротеск (OFL), фиксирует жирность и укорачивает «О».

Округлая буква в узком гротеске состоит из прямых боков и двух дуг. Верхняя половина точек
просто сдвигается вниз: бока становятся короче, а толщина штриха не меняется.
Запуск: python scripts/art/font.py <исходный.ttf> <жирность> <выход.woff2>
"""
import sys

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

FAMILY = "MeMento Poster"
KEEP = 0.62  # какая доля высоты остаётся у «О»


def shorten(font: TTFont, char: str, keep: float, raised: bool) -> None:
    glyphs = font["glyf"]
    name = font.getBestCmap()[ord(char)]
    glyph = glyphs[name]
    if glyph.isComposite():
        raise SystemExit(f"{char}: составной глиф {name}")
    points = glyph.coordinates
    ys = [y for _, y in points]
    low, high = min(ys), max(ys)
    middle, cut = (low + high) / 2, round((high - low) * (1 - keep))
    for i, (x, y) in enumerate(points):
        points[i] = (x, y - cut if y > middle else y)
        if raised:
            points[i] = (x, points[i][1] + cut)
    glyph.recalcBounds(glyphs)


def main(source: str, weight: str, target: str) -> None:
    font = instantiateVariableFont(TTFont(source), {"wght": float(weight)}, static=True)
    cmap = font.getBestCmap()
    done = set()
    # «О» висит под верхней линией, как на афишах; строчная «о» остаётся на строке.
    for char, keep, raised in [("О", KEEP, True), ("O", KEEP, True), ("о", 0.76, False), ("o", 0.76, False)]:
        glyph = font["glyf"][cmap[ord(char)]]
        while glyph.isComposite():  # кириллическая «О» часто ссылается на латинскую
            base = glyph.components[0].glyphName
            char, glyph = next(chr(c) for c, n in cmap.items() if n == base), font["glyf"][base]
        if cmap[ord(char)] not in done:
            shorten(font, char, keep, raised)
            done.add(cmap[ord(char)])
    for record in font["name"].names:
        if record.nameID in (1, 3, 4, 6, 16):
            record.string = FAMILY.replace(" ", "") if record.nameID == 6 else FAMILY
    options = subset.Options(flavor="woff2", layout_features=["kern", "liga", "mark", "mkmk", "ccmp"])
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=[*range(0x20, 0x17F), *range(0x400, 0x460), 0x490, 0x491, *range(0x2010, 0x2027), 0x2116, 0xA0, 0x20BD])
    subsetter.subset(font)
    font.flavor = "woff2"
    font.save(target)


main(*sys.argv[1:])
