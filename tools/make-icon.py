#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
"""Draws the GuardianTube icons from the website's mark (the shield with a check in site/src, tools/build-site) and the
brand colours in clients/tizen/brand.js. Supersampled 4x and reduced with LANCZOS, so the edges are smooth.
Usage: tools/make-icon.py [OUT.png] [SIZE] [KIND]
  KIND settings (default): a light teal shield with a dark check on a transparent background, for the dark Settings page.
       OUT '-' prints the data: address instead (paste it into ICON in clients/tizen/menu.js).
  KIND launcher: SIZE x SIZE, a white shield with a play triangle on a teal gradient (the app's square icon).
  KIND wide: 1920x1080 (SIZE ignored), the same square tile centred on the dark brand screen (the 16:9 icon the Samsung shows).
tools/make-icon.py --all writes clients/tizen/assets/icon.png (1024) and icon_16b9.png, which tools/build-standalone packs."""
import base64, io, json, os, subprocess, sys
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
BRAND = json.loads(subprocess.check_output(
    ['node', '-p', "JSON.stringify(require('./clients/tizen/brand.js').BRAND)"], cwd=os.path.join(HERE, '..')))
S = 4

def rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))

def bez(p0, p1, p2, p3, n=48):
    pts = []
    for i in range(n + 1):
        t = i / n
        a = (1 - t) ** 3; b = 3 * (1 - t) ** 2 * t; c = 3 * (1 - t) * t * t; d = t ** 3
        pts.append((a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]))
    return pts

# The site favicon's shield, in its own 32 x 32 box: M16 2 4 6.5v8.6c0 7.2 5 12.6 12 14.9 7-2.3 12-7.7 12-14.9V6.5z
SHIELD = [(16, 2), (4, 6.5), (4, 15.1)] + bez((4, 15.1), (4, 22.3), (9, 27.7), (16, 30))[1:] \
    + bez((16, 30), (23, 27.7), (28, 22.3), (28, 15.1))[1:] + [(28, 6.5)]
CHECK = [(10.5, 16), (14.5, 20), (21.5, 12)]  # stroke 3, round ends

def mark(img, left, top, size, shield, check):
    """Draws the shield into img with its 32-unit box at (left, top), `size` pixels wide."""
    k = size / 32.0
    d = ImageDraw.Draw(img)
    d.polygon([(left + x * k, top + y * k) for x, y in SHIELD], fill=shield)
    pts = [(left + x * k, top + y * k) for x, y in CHECK]
    w = int(round(3 * k))
    d.line(pts, fill=check, width=w, joint='curve')
    r = w / 2.0
    for p in (pts[0], pts[-1]):
        d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=check)

def settings(size):
    W = size * S
    img = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    pad = W * 0.06
    mark(img, pad, pad, W - 2 * pad, rgb(BRAND['accentLight']) + (255,), rgb(BRAND['onAccent']) + (255,))
    return img.resize((size, size), Image.LANCZOS)

def tile(W):
    """The square app tile at W x W (already supersampled): a teal gradient, a pale-rimmed white shield, a teal play triangle."""
    top, bot = rgb(BRAND['accentLight']), rgb(BRAND['accentStrong'])
    grad = Image.new('RGBA', (1, W))
    for y in range(W):
        t = y / (W - 1.0)
        c = tuple(int(top[i] * (1 - t) + bot[i] * t) for i in range(3)) + (255,)
        grad.putpixel((0, y), c)
    img = grad.resize((W, W))
    box = W * 0.66
    left = top_ = (W - box) / 2
    k = box / 32.0
    d = ImageDraw.Draw(img)
    cx = cy = 16.0
    def shield(scale, dy, fill):
        pts = [(left + (cx + (x - cx) * scale) * k, top_ + (cy + dy + (y - cy) * scale) * k) for x, y in SHIELD]
        d.polygon(pts, fill=fill)
    shield(1.0, 0, rgb(BRAND['onAccent']) + (255,))      # a dark rim, for contrast on the pale teal
    shield(0.92, 0, (255, 255, 255, 255))
    shield(0.80, 0.2, rgb(BRAND['accent']) + (255,))      # the teal field
    tri = [(12.2, 9.6), (12.2, 22.0), (22.6, 15.8)]       # the play triangle, centred in the field
    d.polygon([(left + x * k, top_ + y * k) for x, y in tri], fill=(255, 255, 255, 255))
    return img

def rounded(img, radius):
    m = Image.new('L', img.size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, img.size[0] - 1, img.size[1] - 1], radius=radius, fill=255)
    out = Image.new('RGBA', img.size, (0, 0, 0, 0)); out.paste(img, (0, 0), m)
    return out

def launcher(size):
    return tile(size * S).resize((size, size), Image.LANCZOS)

def wide():
    """The 16:9 icon the Samsung shows: a SQUARE tile (the same art) centred on the dark brand screen, so it reads as square."""
    w, h = 1920 * 2, 1080 * 2
    img = Image.new('RGBA', (w, h), rgb(BRAND['bg']) + (255,))
    side = int(h * 0.88)
    t = rounded(tile(side), side // 5)
    img.paste(t, ((w - side) // 2, (h - side) // 2), t)
    return img.resize((1920, 1080), Image.LANCZOS)

def save(img, path):
    buf = io.BytesIO(); img.save(buf, 'PNG', optimize=True)
    open(path, 'wb').write(buf.getvalue())
    print(path, img.size[0], img.size[1], len(buf.getvalue()), 'bytes')

if sys.argv[1:2] == ['--all']:
    base = os.path.join(HERE, '..', 'clients', 'tizen', 'assets')
    os.makedirs(base, exist_ok=True)
    save(launcher(1024), os.path.join(base, 'icon.png'))
    save(wide(), os.path.join(base, 'icon_16b9.png'))
    sys.exit(0)

out = sys.argv[1] if len(sys.argv) > 1 else 'dist/icon.png'
size = int(sys.argv[2]) if len(sys.argv) > 2 else 128
kind = sys.argv[3] if len(sys.argv) > 3 else 'settings'
img = wide() if kind == 'wide' else launcher(size) if kind == 'launcher' else settings(size)
if out == '-':
    buf = io.BytesIO(); img.save(buf, 'PNG', optimize=True)
    print('data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode())
else:
    save(img, out)
