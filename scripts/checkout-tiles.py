#!/usr/bin/env python3
"""
Dev only: rebuilds the metal tiles Stripe shows in the checkout's order summary,
as public/brand/checkout-tile-{pro,max}.gif, 144x144. Upload them to the Stripe
products by hand afterwards. Run it from the repo root:

    python3 scripts/checkout-tiles.py [folder for the working files]

Needs Pillow and the repo's Playwright browsers. checkout-tiles.mjs captures the metal.
"""
import glob
import os
import shutil
import subprocess
import sys
import tempfile

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

MAX_BYTES = 150_000
PANEL = "#0a0a0a"  # BRANDING.background_color in lib/stripe/checkout.ts
OFFICIAL_MARK = "public/web-app-manifest-512x512.png"

SIZE = 144
RIM = 3.5
# Full bleed (PAY0, 13 Dec 2026): Stripe crops the product image itself, so the tile fills the whole square and its rim
# runs to the edge; a rounded tile inside the square left its corners showing. Stripe's crop is 4px of 42px on a
# desktop (13.7 of 144) and 6px of 160px on a phone (5.4 of 144): 10 keeps the rim even within about 1.5px on both.
RADIUS = 10
MARK = 131
SUPERSAMPLE = 8

LOOP_MS = 5600
CROSSFADE = 24  # source frames blended so the last frame runs into the first
# (frames, palette size), best first: the first that fits MAX_BYTES wins.
ENCODINGS = [(56, 96), (56, 64), (42, 96), (42, 64), (42, 48), (28, 64)]


def rounded(inset, radius):
    big = SIZE * SUPERSAMPLE
    mask = Image.new("L", (big, big), 0)
    corner = inset * SUPERSAMPLE
    ImageDraw.Draw(mask).rounded_rectangle((corner, corner, big - corner - 1, big - corner - 1), radius * SUPERSAMPLE, fill=255)
    return mask.resize((SIZE, SIZE), Image.LANCZOS)


def slabs_mask():
    """The mark's three slabs, from the official raster and never redrawn: the white inside its rounded square."""
    mark = Image.open(OFFICIAL_MARK).convert("RGBA").resize((MARK, MARK), Image.LANCZOS)
    slabs = ImageChops.multiply(mark.convert("L").point(lambda v: min(255, v * 2 if v < 128 else 255)), mark.getchannel("A"))
    mask = Image.new("L", (SIZE, SIZE), 0)
    mask.paste(slabs, ((SIZE - MARK) // 2, (SIZE - MARK) // 2))
    return mask


def metal_frames(work, mode, count):
    raw = [Image.open(path).convert("RGB").filter(ImageFilter.GaussianBlur(5)).resize((SIZE, SIZE), Image.BICUBIC) for path in sorted(glob.glob(f"{work}/frames-{mode}/*.png"))]
    length = len(raw) - CROSSFADE
    seamless = [Image.blend(raw[length + i], raw[i], i / CROSSFADE) if i < CROSSFADE else raw[i] for i in range(length)]
    return [seamless[i * length // count] for i in range(count)]


def colour_passing_through(metal, saturation, value):
    _, s, v = metal.convert("HSV").split()
    s = s.point(lambda x: 0 if x < saturation else min(255, (x - saturation) * 3))
    v = v.point(lambda x: 0 if x < value else min(255, (x - value) * 4))
    return ImageChops.multiply(s, v).filter(ImageFilter.GaussianBlur(1))


def pro_rim(metal):
    return Image.blend(metal, Image.new("RGB", metal.size, "white"), 0.12)


def pro_slabs(metal):
    base = ImageOps.colorize(metal.convert("L"), black="#1c1e22", white="#8f98a3", mid="#3b3f46")
    return Image.composite(metal, base, colour_passing_through(metal, 90, 140))


def max_rim(metal):
    lifted = Image.blend(metal, Image.new("RGB", metal.size, "#aab0ba"), 0.18)
    return ImageChops.lighter(lifted, Image.new("RGB", metal.size, "#4a4e56"))


def max_slabs(metal):
    base = ImageOps.colorize(metal.convert("L"), black="#9aa1ab", white="#ffffff", mid="#d9dde2")
    return Image.composite(metal, base, colour_passing_through(metal, 110, 150))


PLANS = {
    "pro": {"mode": "light", "tile": "#f4f5f7", "rim": pro_rim, "slabs": pro_slabs},
    "max": {"mode": "dark", "tile": "#141518", "rim": max_rim, "slabs": max_slabs},
}


def rgb(colour):
    return [int(colour[i : i + 2], 16) for i in (1, 3, 5)]


def build(work, plan, spec):
    outer = Image.new("L", (SIZE, SIZE), 255)
    inner = rounded(RIM, RADIUS - RIM)
    ring = ImageChops.subtract(outer, inner)
    slabs = slabs_mask()
    # Written by palette index below, because the nearest-colour lookup is not exact and the corners must match the panel.
    corners = outer.point(lambda v: 255 if v == 0 else 0)
    face = ImageChops.multiply(inner.point(lambda v: 255 if v == 255 else 0), slabs.point(lambda v: 255 if v == 0 else 0))

    out = f"public/brand/checkout-tile-{plan}.gif"
    for count, colours in ENCODINGS:
        tiles = []
        for metal in metal_frames(work, spec["mode"], count):
            tile = Image.new("RGB", (SIZE, SIZE), PANEL)
            tile.paste(Image.new("RGB", (SIZE, SIZE), spec["tile"]), mask=outer)
            tile.paste(spec["rim"](metal), mask=ring)
            tile.paste(spec["slabs"](metal), mask=slabs)
            tiles.append(tile)

        sample = Image.new("RGB", (SIZE * 8, SIZE * 7))
        for i, tile in enumerate(tiles):
            sample.paste(tile, ((i % 8) * SIZE, (i // 8) * SIZE))
        metal_palette = sample.quantize(colors=colours - 2, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
        palette = metal_palette.getpalette()[: (colours - 2) * 3]
        palette += [0] * ((colours - 2) * 3 - len(palette)) + rgb(PANEL) + rgb(spec["tile"])
        lookup = Image.new("P", (1, 1))
        lookup.putpalette(palette)

        frames = []
        for tile in tiles:
            frame = tile.quantize(palette=lookup, dither=Image.Dither.NONE)
            frame.paste(colours - 2, mask=corners)
            frame.paste(colours - 1, mask=face)
            frames.append(frame)
        # optimize: pixels that did not change between frames become transparent, which is most of the saving.
        frames[0].save(out, save_all=True, append_images=frames[1:], duration=LOOP_MS // count, loop=0, optimize=True, disposal=1)
        written = os.path.getsize(out)
        if written <= MAX_BYTES:
            print(out, frames[0].size, count, "frames", colours, "colours", written // 1000, "KB")
            return
    raise SystemExit(f"{out} is {written} bytes, over the {MAX_BYTES} limit.")


def main():
    work = sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp()
    subprocess.run(["node", "scripts/checkout-tiles.mjs", work], check=True)
    for plan, spec in PLANS.items():
        build(work, plan, spec)
    if len(sys.argv) == 1:
        shutil.rmtree(work)


if __name__ == "__main__":
    main()
