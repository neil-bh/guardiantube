#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
"""Draws the GuardianTube Settings icon: a teal shield with a white check, transparent background.
Supersampled 4x and reduced with LANCZOS, so the edges are smooth. Usage: tools/make-icon.py [OUT.png] [SIZE]
Prints the data: address on stdout when OUT is '-' (paste it into ICON in clients/tizen/menu.js)."""
import base64, io, sys
from PIL import Image, ImageChops, ImageDraw, ImageFilter

out = sys.argv[1] if len(sys.argv) > 1 else 'dist/icon.png'
size = int(sys.argv[2]) if len(sys.argv) > 2 else 128
S = 4
W = size * S

def pt(x, y):  # coordinates in a 0..100 box
    return (x * W / 100, y * W / 100)

def bez(p0, p1, p2, p3, n=40):
    pts = []
    for i in range(n + 1):
        t = i / n
        a = (1 - t) ** 3; b = 3 * (1 - t) ** 2 * t; c = 3 * (1 - t) * t * t; d = t ** 3
        pts.append((a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]))
    return pts

# shield outline: flat-topped with a soft crown, curving to a point at the bottom
outline = [(50, 6), (86, 18)]
outline += bez((86, 18), (86, 52), (78, 76), (50, 94))[1:]
outline += bez((50, 94), (22, 76), (14, 52), (14, 18))[1:]
outline += [(50, 6)]
shield = [pt(*p) for p in outline]

mask = Image.new('L', (W, W), 0)
ImageDraw.Draw(mask).polygon(shield, fill=255)

# vertical gradient teal -> green
grad = Image.new('RGBA', (W, W))
top, bot = (38, 198, 168), (16, 140, 104)
gd = ImageDraw.Draw(grad)
for y in range(W):
    t = y / (W - 1)
    gd.line([(0, y), (W, y)], fill=tuple(int(top[i] + (bot[i] - top[i]) * t) for i in range(3)) + (255,))
img = Image.new('RGBA', (W, W), (0, 0, 0, 0))
img.paste(grad, (0, 0), mask)

# a lighter inner edge for depth
inner = Image.new('L', (W, W), 0)
ImageDraw.Draw(inner).polygon(shield, fill=255)
shrunk = inner.filter(ImageFilter.MinFilter(int(W * 0.09) | 1))
band = ImageChops.subtract(inner, shrunk)
edge = Image.new("RGBA", (W, W), (255, 255, 255, 0))
edge.putalpha(band.point(lambda v: 70 if v else 0))
img = Image.alpha_composite(img, edge)

# white check mark, round ends
d = ImageDraw.Draw(img)
wd = int(W * 0.095)
a, b, c = pt(33, 50), pt(45, 63), pt(68, 36)
d.line([a, b, c], fill=(255, 255, 255, 255), width=wd, joint='curve')
r = wd / 2
for p in (a, c):
    d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=(255, 255, 255, 255))

img = img.resize((size, size), Image.LANCZOS)
buf = io.BytesIO()
img.save(buf, 'PNG', optimize=True)
if out == '-':
    print('data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode())
else:
    open(out, 'wb').write(buf.getvalue())
    print(out, size, len(buf.getvalue()), 'bytes')
