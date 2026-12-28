#!/usr/bin/env python3
"""Builds more house fronts and clean side walls out of the four photographed facades.

The doors, windows and plaster come from src/world/img/facade_{house,bar,mercadinho}.webp; the wall
is relaid from the parts of the photo that show nothing but wall and painted another colour.
Writes facade_<name>.webp (1024x512) and side_<name>.webp (512x256) next to them.
Needs Pillow and numpy:  python3 scripts/make-facades.py
"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'world', 'img')
rng = np.random.default_rng(5)


def load(name):
    return np.asarray(Image.open(os.path.join(DIR, f'facade_{name}.webp')).convert('RGB').resize((1024, 512)), np.float32) / 255


HOUSE, BAR, SHOP = load('house'), load('bar'), load('mercadinho')


def quilt(src, strips, width):
    """A wall `width` px wide from full-height strips of `src`, cross-faded into each other."""
    out, x, last, fade = np.zeros((512, width, 3), np.float32), 0, -1, 26
    while x < width:
        k = int(rng.integers(len(strips)))
        if k == last:
            k = (k + 1) % len(strips)
        last = k
        a, b = strips[k]
        s = src[:, a:b]
        if rng.random() < 0.5:
            s = s[:, ::-1]
        n = min(s.shape[1], width - x)
        w = np.ones(n, np.float32)
        if x:
            f = min(fade, n)
            w[:f] = np.linspace(0, 1, f)
        w = w[None, :, None]
        out[:, x:x + n] = out[:, x:x + n] * (1 - w) + s[:, :n] * w
        x += max(1, n - fade) if x + n < width else n
    return out


def plaster(color, width=1024):
    """The cream plaster, its stains and its mould, painted `color`."""
    wall = quilt(HOUSE, [(326, 424), (600, 700), (4, 100), (926, 1020)], width)
    ref = np.median(wall[60:300].reshape(-1, 3), axis=0)
    c = np.array([int(color[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255
    ratio = wall / ref
    # where the paint has gone (mould, bare render) the photo keeps its own colour
    sat = wall.max(2) - wall.min(2)
    bare = np.clip((0.16 - sat) / 0.1, 0, 1)[..., None] * np.clip((np.arange(512) - 300) / 120, 0, 1)[:, None, None]
    return np.clip(ratio * c * (1 - bare) + wall * bare, 0, 1)


def recolor(img, blue=None, white=None):
    """Repaints the blue woodwork and / or the white one of a cut-out."""
    out = img.copy()
    hexrgb = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255
    lum = img @ np.array([0.3, 0.59, 0.11], np.float32)
    if blue:
        k = np.clip((img[..., 2] - img[..., 0] - 0.06) / 0.14, 0, 1)[..., None]
        out = out * (1 - k) + np.clip(hexrgb(blue) * (lum / 0.33)[..., None], 0, 1) * k
    if white:
        k = (np.clip((lum - 0.42) / 0.2, 0, 1) * np.clip((0.22 - (img.max(2) - img.min(2))) / 0.1, 0, 1))[..., None]
        out = out * (1 - k) + np.clip(hexrgb(white) * (lum / 0.82)[..., None], 0, 1) * k
    return out


def paste(wall, piece, x, y, w=None, h=None):
    w, h = w or piece.shape[1], h or piece.shape[0]
    p = np.asarray(Image.fromarray((piece * 255).astype('uint8')).resize((w, h), Image.LANCZOS), np.float32) / 255
    # the reveal throws a soft shadow on the wall around it
    m = Image.new('L', (wall.shape[1], wall.shape[0]), 0)
    ImageDraw.Draw(m).rectangle([x - 2, y - 1, x + w + 3, y + h + 5], fill=120)
    shade = np.asarray(m.filter(ImageFilter.GaussianBlur(5)), np.float32)[..., None] / 255
    wall *= 1 - shade * 0.6
    wall[y:y + h, x:x + w] = p
    return [round(v, 4) for v in (x / wall.shape[1], y / wall.shape[0], (x + w) / wall.shape[1], (y + h) / wall.shape[0])]


def lettering(wall, text, cy, size, color, width=0.8):
    """Painted straight on the wall, worn with it."""
    font = next(f for f in ('/usr/share/fonts/truetype/dejavu/DejaVuSansCondensed-Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf') if os.path.exists(f))
    f = ImageFont.truetype(font, size)
    m = Image.new('L', (wall.shape[1], wall.shape[0]), 0)
    d = ImageDraw.Draw(m)
    w = d.textlength(text, font=f)
    if w > wall.shape[1] * width:
        f = ImageFont.truetype(font, int(size * wall.shape[1] * width / w)); w = d.textlength(text, font=f)
    d.text(((wall.shape[1] - w) / 2, cy), text, font=f, fill=255, anchor='lm')
    lum = wall.mean(2)
    k = np.asarray(m.filter(ImageFilter.GaussianBlur(0.8)), np.float32) / 255
    wear = np.clip(0.93 + (lum - np.median(lum)) * 2 + (rng.random(lum.shape) - 0.5) * 0.12, 0.35, 1)
    c = np.array([int(color[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255
    k = (k * wear)[..., None]
    wall[:] = wall * (1 - k) + c * (0.7 + 0.35 * lum[..., None]) * k


def band(wall, y0, color, k=0.8):
    """A painted dado along the foot of the wall."""
    c = np.array([int(color[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255
    lum = wall[y0:].mean(2, keepdims=True)
    wall[y0:] = wall[y0:] * (1 - k) + c * np.clip(lum / 0.75, 0, 1.15) * k


WINDOW = HOUSE[129:340, 106:321]          # shuttered, with its iron bars
DOOR = HOUSE[130:490, 430:595]
GRID = BAR[188:343, 746:888]              # the brick bar's little steel window
ROLL = BAR[186:503, 410:608]              # roll-up door
SHOPDOOR = SHOP[166:470, 200:452]         # both leaves open on the shelves


def save(name, wall, side):
    Image.fromarray((np.clip(wall, 0, 1) * 255).astype('uint8')).save(os.path.join(DIR, f'facade_{name}.webp'), quality=84, method=6)
    save_side(name, side)


def save_side(name, side):
    Image.fromarray((np.clip(side, 0, 1) * 255).astype('uint8')).resize((512, 256), Image.LANCZOS).save(os.path.join(DIR, f'side_{name}.webp'), quality=82, method=6)


def main():
    cuts = {}
    # clean sides for the photographed fronts
    s = plaster('#efdfa9'); paste(s, WINDOW, 410, 140); save_side('house', s)
    save_side('borracharia', plaster('#e6e5df'))
    save_side('mercadinho', plaster('#7fc4b2'))
    save_side('bar', quilt(BAR, [(12, 380)], 1024))

    w = plaster('#d98f7c'); band(w, 400, '#8f4a3c')
    door = paste(w, recolor(DOOR, white='#5b3a26'), 120, 130)
    win = paste(w, recolor(WINDOW, blue='#2f6b45'), 440, 136), paste(w, recolor(WINDOW, blue='#2f6b45'), 740, 136)
    s = plaster('#d98f7c'); band(s, 400, '#8f4a3c'); paste(s, recolor(WINDOW, blue='#2f6b45'), 560, 136); save('rosa', w, s)
    cuts['rosa'] = [door] + list(win)

    w = plaster('#9db9cf')
    cuts['azul'] = [paste(w, recolor(ROLL, blue=None), 86, 172, 330, 318), paste(w, recolor(DOOR, white='#e8e8e4'), 500, 130), paste(w, GRID, 770, 176, 170, 184)]
    s = plaster('#9db9cf'); paste(s, GRID, 250, 170); save('azul', w, s)

    w = plaster('#ece7d8'); band(w, 420, '#2f5f9a')
    cuts['capela'] = [paste(w, recolor(DOOR, white='#2f5f9a'), 412, 142, 200, 348)]
    lettering(w, 'CAPELA SÃO CRISTÓVÃO', 92, 44, '#2f5f9a', 0.62)
    lettering(w, 'ROGAI PELOS AMORTECEDORES', 124, 22, '#6b6557', 0.5)
    s = plaster('#ece7d8'); band(s, 420, '#2f5f9a')
    for x in (150, 560): paste(s, recolor(WINDOW, blue='#2f5f9a'), x, 130)
    save('capela', w, s)

    w = plaster('#e9b93f'); band(w, 380, '#2f7a43')
    lettering(w, 'PAMONHA  •  CURAU', 62, 84, '#1f6a35', 0.86)
    lettering(w, 'CALDO DE CANA GELADO', 128, 40, '#b3261e', 0.6)
    cuts['pamonha'] = [paste(w, SHOPDOOR, 110, 178), paste(w, SHOPDOOR[:, ::-1], 620, 178)]
    s = plaster('#e9b93f'); band(s, 380, '#2f7a43'); save('pamonha', w, s)
    for k, v in cuts.items(): print(k, v)


main()
