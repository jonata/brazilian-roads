#!/usr/bin/env python3
"""Plant pictures: takes the purple edge off the cut-out trees and builds the crops from them.

crops.webp (1024 x 1024): a row of sugar cane (top quarter, 12 m x 3 m) and one of coffee (second
quarter, 8 m x 2 m), both repeating sideways, and the tops of a cane field and of a bush (lower
half, two opaque tiles). Needs Pillow and numpy:  python3 scripts/make-crops.py
"""
import os
import numpy as np
from PIL import Image, ImageDraw

DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'world', 'img')
rng = np.random.default_rng(11)


def despill(name):
    """The trees were cut out of a magenta background, and it still shows round every leaf."""
    path = os.path.join(DIR, f'flora_{name}.webp')
    a = np.asarray(Image.open(path).convert('RGBA'), np.float32)
    r, g, b, al = (a[..., i] for i in range(4))
    spill = np.clip(b - g * 0.92, 0, None)
    if (spill[al > 60] > 6).mean() < 0.005:
        return
    k = np.clip(spill / 14, 0, 1)
    out = a.copy()
    out[..., 0] = r * (1 - k) + np.minimum(r, g * 1.02) * k
    out[..., 1] = g * (1 + 0.08 * k)
    out[..., 2] = np.minimum(b, g * 0.72 + 4) * k + b * (1 - k)
    Image.fromarray(np.clip(out, 0, 255).astype('uint8'), 'RGBA').save(path, quality=86, method=6)
    print('despilled', name)


def green_crown(name, foot, color):
    """The crown of a tree whose leaves came out grey; everything below `foot` is trunk."""
    path = os.path.join(DIR, f'flora_{name}.webp')
    a = np.asarray(Image.open(path).convert('RGBA'), np.float32).copy()
    rgb, lum = a[..., :3], (a[..., :3] @ np.array([0.3, 0.59, 0.11], np.float32))[..., None]
    if (rgb[..., 1] - rgb[..., 0])[: int(a.shape[0] * foot)][a[: int(a.shape[0] * foot), :, 3] > 200].mean() > 8:
        return  # done before
    k = np.clip((foot * a.shape[0] - np.arange(a.shape[0])) / 30, 0, 1)[:, None, None] * np.clip((190 - lum) / 60, 0, 1) * 0.75
    a[..., :3] = np.clip(rgb * (1 - k) + np.array(color, np.float32) * lum / 95 * k, 0, 255)
    Image.fromarray(a.astype('uint8'), 'RGBA').save(path, quality=86, method=6)


def plant(name):
    return Image.open(os.path.join(DIR, f'flora_{name}.webp')).convert('RGBA')


def shade(img, color, light=1.0, mix=0.55):
    a = np.asarray(img, np.float32).copy()
    lum = (a[..., :3] @ np.array([0.3, 0.59, 0.11], np.float32))[..., None]
    a[..., :3] = np.clip((a[..., :3] * (1 - mix) + np.array(color, np.float32) * lum / 85 * mix) * light, 0, 255)
    return Image.fromarray(a.astype('uint8'), 'RGBA')


def wrap(dst, src, x, y):
    """Alpha-composites with the picture repeating sideways."""
    for dx in (-dst.width, 0, dst.width):
        if x + dx < dst.width and x + dx + src.width > 0:
            layer = Image.new('RGBA', dst.size)
            layer.paste(src, (x + dx, y))
            dst.alpha_composite(layer)


def cane():
    row = Image.new('RGBA', (1024, 256))
    d = ImageDraw.Draw(row)
    for _ in range(330):  # stalks
        x, w = int(rng.integers(1024)), int(rng.integers(3, 6))
        v = rng.random()
        d.line([(x, 256), (x + int(rng.integers(-8, 9)), int(rng.integers(70, 130)))], fill=(int(70 + 60 * v), int(84 + 50 * v), int(34 + 20 * v), 255), width=w)
    leaves = plant('bamboo').crop((40, 20, 440, 300))
    for i in range(46):
        s = 0.42 + rng.random() * 0.25
        p = leaves.resize((int(leaves.width * s * 0.8), int(leaves.height * s * 1.25)))
        if rng.random() < 0.5: p = p.transpose(Image.FLIP_LEFT_RIGHT)
        p = p.rotate(float(rng.uniform(-14, 14)), expand=True)
        p = shade(p, (118, 150, 52), 0.8 + 0.5 * i / 46)
        wrap(row, p, int(rng.integers(1024)), int(rng.integers(8, 70)))
    d = ImageDraw.Draw(row)
    for _ in range(260):  # long arching blades over the top
        x, y = rng.uniform(0, 1024), rng.uniform(40, 170)
        side, ln, v = (1 if rng.random() < 0.5 else -1), rng.uniform(35, 90), rng.uniform(0.75, 1.3)
        pts = [(x + side * ln * t * 0.6, y - ln * (t * 1.25 - t * t * 0.95)) for t in np.linspace(0, 1, 9)]
        c = (int(min(255, 112 * v)), int(min(255, 138 * v)), int(52 * v), 255)
        for (x0, y0), (x1, y1), t in zip(pts, pts[1:], np.linspace(1, 0.2, 8)):
            for dx in (-1024, 0, 1024): d.line([(x0 + dx, max(1, y0)), (x1 + dx, max(1, y1))], fill=c, width=max(1, int(2.6 * t)))
    return row


def coffee():
    row = Image.new('RGBA', (1024, 256))
    bush = plant('mango').crop((60, 40, 450, 300))  # a crown of glossy leaves
    for i in range(40):
        s = 0.4 + rng.random() * 0.25
        p = shade(bush.resize((int(bush.width * s), int(bush.height * s))), (56, 88, 40), 0.8 + 0.5 * i / 40, 0.6)
        if rng.random() < 0.5: p = p.transpose(Image.FLIP_LEFT_RIGHT)
        top = 26 + int((1 - i / 40) * 40 + rng.random() * 50) if i < 26 else 256 - p.height + int(rng.integers(0, 20))
        wrap(row, p, int(rng.integers(1024)), top)
    a = np.asarray(row).copy()
    d = ImageDraw.Draw(row)
    for _ in range(520):  # ripe cherries
        x, y = int(rng.integers(1024)), int(rng.integers(70, 235))
        if a[y, x, 3] > 200:
            c = [(178, 34, 24), (205, 62, 30), (150, 150, 50)][int(rng.integers(3))]
            d.ellipse([x - 1, y - 1, x + 1, y + 1], fill=(*c, 255))
    return row


def tops(name, box, color, light, n):
    t = Image.new('RGBA', (512, 512), (*[int(c * 0.35) for c in color], 255))
    src = plant(name).crop(box)
    for i in range(n):
        s = 0.35 + rng.random() * 0.3
        p = shade(src.resize((int(src.width * s), int(src.height * s))), color, light * (0.7 + 0.5 * i / n), 0.65).rotate(float(rng.uniform(0, 360)), expand=True)
        x, y = int(rng.integers(512)), int(rng.integers(512))
        for dy in (-512, 0, 512):
            if -p.height < y + dy < 512: wrap(t, p, x, y + dy) if y + dy >= 0 else wrap(t, p.crop((0, -(y + dy), p.width, p.height)), x, 0)
    return t


def main():
    for k in ('mango', 'bamboo', 'euca', 'cerrado', 'shrub', 'amazon', 'caatinga', 'mandacaru', 'xiquexique', 'ipe'): despill(k)
    green_crown('euca', 0.5, (84, 112, 58)); green_crown('cerrado', 0.52, (98, 112, 44))
    out = Image.new('RGBA', (1024, 1024))
    out.paste(cane(), (0, 0)); out.paste(coffee(), (0, 256))
    out.paste(tops('bamboo', (80, 60, 400, 260), (118, 150, 52), 1.0, 90), (0, 512))
    out.paste(tops('mango', (120, 60, 400, 260), (52, 92, 38), 0.95, 90), (512, 512))
    out.save(os.path.join(DIR, 'crops.webp'), quality=86, method=6)


main()
