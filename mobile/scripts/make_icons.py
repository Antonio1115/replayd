"""Draws the app's icons and splash image (mobile/assets/). Run from the repo root:

    python mobile/scripts/make_icons.py

The mark is a white vinyl record on the brand's violet-to-pink gradient, like the login screen. Everything
is drawn at 4x and scaled down for smooth edges. Needs Pillow (`pip install pillow`).
"""

from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

ASSETS = Path(__file__).resolve().parent.parent / "assets"
VIOLET = (109, 59, 232)  # #6D3BE8, theme primary
PINK = (222, 58, 153)  # #DE3A99, theme brand2
SS = 4  # supersampling factor


def gradient(size: int) -> Image.Image:
    """Diagonal violet (top left) to pink (bottom right)."""
    small = 256
    img = Image.new("RGB", (small, small))
    px = img.load()
    for y in range(small):
        for x in range(small):
            t = (x + y) / (2 * (small - 1))
            px[x, y] = tuple(round(a + (b - a) * t) for a, b in zip(VIOLET, PINK))
    return img.resize((size, size), Image.BICUBIC)


def record_mask(size: int, diameter: float) -> Image.Image:
    """White where the record is: a disc with faint groove rings, a label ring and a spindle hole."""
    big = size * SS
    m = Image.new("L", (big, big), 0)
    d = ImageDraw.Draw(m)
    c = big / 2
    r = diameter * SS / 2

    def circle(radius: float, fill: int) -> None:
        d.ellipse((c - radius, c - radius, c + radius, c + radius), fill=fill)

    circle(r, 255)
    # Grooves: thin rings where the background shows through a little.
    for k in range(4):
        rr = r * (0.88 - k * 0.09)
        d.ellipse((c - rr, c - rr, c + rr, c + rr), outline=150, width=max(1, round(r * 0.018)))
    circle(r * 0.36, 0)  # the label shows the background color
    circle(r * 0.27, 255)  # white ring inside the label
    circle(r * 0.20, 0)
    circle(r * 0.075, 255)  # spindle
    # A highlight arc reads as "shiny vinyl"
    hr = r * 0.70
    d.arc((c - hr, c - hr, c + hr, c + hr), start=200, end=250, fill=0, width=max(2, round(r * 0.04)))
    return m.resize((size, size), Image.LANCZOS)


def on_transparent(mask: Image.Image, color=(255, 255, 255)) -> Image.Image:
    out = Image.new("RGBA", mask.size, color + (0,))
    out.putalpha(mask)
    return out


def round_mask(size: int) -> Image.Image:
    big = Image.new("L", (size * SS, size * SS), 0)
    ImageDraw.Draw(big).ellipse((0, 0, size * SS - 1, size * SS - 1), fill=255)
    return big.resize((size, size), Image.LANCZOS)


def main() -> None:
    size = 1024

    # iOS / store icon: opaque square (iOS rounds the corners itself), record filling ~70%.
    icon = gradient(size).convert("RGBA")
    icon.alpha_composite(on_transparent(record_mask(size, size * 0.70)))
    icon.convert("RGB").save(ASSETS / "icon.png", optimize=True)

    # Android adaptive icon: the launcher masks to a circle/squircle and only the middle ~66% is always
    # visible, so the record sits well inside that safe zone.
    gradient(size).save(ASSETS / "android-icon-background.png", optimize=True)
    on_transparent(record_mask(size, size * 0.56)).save(ASSETS / "android-icon-foreground.png", optimize=True)
    on_transparent(record_mask(size, size * 0.56)).save(ASSETS / "android-icon-monochrome.png", optimize=True)

    # Splash: the round gradient badge with the record, on a transparent background (the splash screen
    # color comes from app.json, light or dark).
    badge = gradient(size).convert("RGBA")
    badge.alpha_composite(on_transparent(record_mask(size, size * 0.62)))
    badge.putalpha(ImageChops.multiply(badge.getchannel("A"), round_mask(size)))
    badge.save(ASSETS / "splash-icon.png", optimize=True)

    # Web favicon
    badge.resize((48, 48), Image.LANCZOS).save(ASSETS / "favicon.png", optimize=True)
    print("Wrote", ", ".join(p.name for p in sorted(ASSETS.glob("*.png"))))


if __name__ == "__main__":
    main()
