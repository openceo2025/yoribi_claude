# Compose a labelled side-by-side sheet from up to N images (review aid, not product code).
# usage: python compose.py --out sheet.png --title "..." --labels "A ...|B ...|C ..." --width 390 img1 img2 img3
import argparse
import sys
from PIL import Image, ImageDraw, ImageFont

FONT = "C:/Windows/Fonts/BIZ-UDGothicR.ttc"
FONT_B = "C:/Windows/Fonts/BIZ-UDGothicB.ttc"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--title", default="")
    ap.add_argument("--labels", default="")  # separated by "|"
    ap.add_argument("--width", type=int, default=390)
    ap.add_argument("--gap", type=int, default=24)
    ap.add_argument("--bg", default="#efe8da")
    ap.add_argument("--fg", default="#2b2824")
    ap.add_argument("images", nargs="+")
    a = ap.parse_args()
    a.labels = [x for x in a.labels.split("|")] if a.labels else []

    cols = []
    for path in a.images:
        if path == "-":
            cols.append(None)
            continue
        im = Image.open(path).convert("RGB")
        h = round(im.height * a.width / im.width)
        cols.append(im.resize((a.width, h), Image.LANCZOS))

    col_h = max((c.height for c in cols if c is not None), default=a.width)
    title_h = 64 if a.title else 0
    label_h = 44 if a.labels else 0
    pad = a.gap
    W = pad + len(cols) * (a.width + a.gap)
    H = pad + title_h + label_h + col_h + pad
    sheet = Image.new("RGB", (W, H), a.bg)
    d = ImageDraw.Draw(sheet)
    f_title = ImageFont.truetype(FONT_B, 30)
    f_label = ImageFont.truetype(FONT, 22)
    if a.title:
        d.text((pad, pad), a.title, font=f_title, fill=a.fg)
    x = pad
    y0 = pad + title_h
    for i, c in enumerate(cols):
        if i < len(a.labels):
            d.text((x, y0 + 6), a.labels[i], font=f_label, fill=a.fg)
        if c is None:
            d.rectangle([x, y0 + label_h, x + a.width - 1, y0 + label_h + col_h - 1], outline="#b9ae9a")
            d.text((x + 16, y0 + label_h + 16), "(なし)", font=f_label, fill="#8a8072")
        else:
            sheet.paste(c, (x, y0 + label_h))
        x += a.width + a.gap
    sheet.save(a.out, optimize=True)
    print(a.out, sheet.size)
    return 0


if __name__ == "__main__":
    sys.exit(main())
