#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Builds pool/shots.mjs: the TV frame (the owner's image, screen area cut out) and three real TV screenshots as WebP,
base64 inside a JS module the Worker serves itself. Usage: tools/pool-build-shots.py FRAME.png SHOT1 SHOT2 SHOT3

The headless TV run is signed out, so YouTube shows its "Sign in with Google" page behind the GuardianTube menu. That is
not where a parent sees the menu. So each capture is re-composed: only the menu panel (the app's own pixels) is kept and
set on BACKDROP, an original, generic drawing of a YouTube-style home screen (dark page, left rail, a row of chips, a grid
of neutral thumbnails). It uses no logo, no real channel and no image from anyone else; it is drawn here, in code.
Set NO_BACKDROP=1 to keep the raw capture as it is."""
import base64, io, os, sys
from PIL import Image, ImageDraw, ImageFilter

W, H, SS = 960, 540, 2                       # the capture size, and the supersampling used to draw the backdrop smoothly
PANEL = (600, 18, 942, 522, 16)               # the GuardianTube menu panel inside a 960 x 540 capture: x0 y0 x1 y1 radius

def home_backdrop():
    """A generic, original home screen: dark page, left rail of icons, chips, and a grid of neutral thumbnails."""
    im = Image.new('RGB', (W * SS, H * SS), (15, 15, 15))
    d = ImageDraw.Draw(im)
    k = lambda v: int(v * SS)
    def rr(x0, y0, x1, y1, r, fill): d.rounded_rectangle([k(x0), k(y0), k(x1), k(y1)], radius=k(r), fill=fill)
    # left rail: four icons, the first one picked out
    rr(10, 96, 62, 148, 12, (40, 40, 40))
    for i in range(4):
        cy = 122 + i * 66
        c = (240, 240, 240) if i == 0 else (150, 150, 150)
        if i == 0:   d.polygon([(k(26), k(cy + 8)), (k(36), k(cy - 8)), (k(46), k(cy + 8))], fill=c); d.rectangle([k(29), k(cy + 3), k(43), k(cy + 10)], fill=c)
        elif i == 1: rr(28, cy - 10, 44, cy + 10, 5, c)
        elif i == 2: rr(25, cy - 8, 47, cy + 8, 4, c); rr(29, cy - 12, 43, cy - 9, 1, c)
        else:        d.ellipse([k(26), k(cy - 10), k(46), k(cy + 10)], outline=c, width=k(3))
    # top bar: a search pill and a round avatar
    rr(250, 18, 540, 54, 18, (36, 36, 36)); d.ellipse([k(262), k(30), k(278), k(46)], outline=(160, 160, 160), width=k(3))
    rr(296, 31, 400, 41, 5, (70, 70, 70))
    d.ellipse([k(560), k(20), k(592), k(52)], fill=(58, 58, 58))
    # chips
    x = 92
    for i, w in enumerate((46, 70, 62, 84, 58, 76, 66)):
        rr(x, 70, x + w, 98, 9, (240, 240, 240) if i == 0 else (42, 42, 42)); rr(x + 10, 81, x + w - 10, 87, 3, (60, 60, 60) if i == 0 else (92, 92, 92)); x += w + 10
    # a grid of thumbnails in muted, neutral colours
    tints = [(46, 62, 84), (84, 60, 52), (44, 76, 70), (78, 70, 44), (66, 52, 84), (52, 72, 56), (82, 54, 64), (50, 64, 78), (72, 72, 72), (60, 80, 88), (86, 66, 48), (54, 54, 78)]
    n = 0
    for row in range(2):
        for col in range(4):
            x0, y0 = 92 + col * 212, 118 + row * 208
            t = tints[n % len(tints)]; n += 1
            rr(x0, y0, x0 + 196, y0 + 110, 10, t)
            rr(x0 + 150, y0 + 92, x0 + 188, y0 + 104, 4, (24, 24, 24))
            d.polygon([(k(x0 + 88), k(y0 + 40)), (k(x0 + 88), k(y0 + 70)), (k(x0 + 112), k(y0 + 55))], fill=tuple(min(255, c + 60) for c in t))
            d.ellipse([k(x0), k(y0 + 120), k(x0 + 30), k(y0 + 150)], fill=(72, 72, 72))
            rr(x0 + 40, y0 + 122, x0 + 190, y0 + 132, 4, (210, 210, 210)); rr(x0 + 40, y0 + 140, x0 + 130, y0 + 148, 4, (110, 110, 110))
    im = im.resize((W, H), Image.LANCZOS)
    # the TV dims everything behind a menu a little
    return Image.blend(im, Image.new('RGB', (W, H), (0, 0, 0)), 0.28)

def on_backdrop(shot):
    """The capture's menu panel (rounded corners, nothing of the sign-in page) on the generic home screen."""
    if os.environ.get('NO_BACKDROP'): return shot
    x0, y0, x1, y1, r = PANEL
    mask = Image.new('L', (W * SS, H * SS), 0)
    ImageDraw.Draw(mask).rounded_rectangle([x0 * SS, y0 * SS, x1 * SS - 1, y1 * SS - 1], radius=r * SS, fill=255)
    mask = mask.resize((W, H), Image.LANCZOS)
    out = home_backdrop()
    out.paste(shot, (0, 0), mask)
    return out
frame_path, *shots = sys.argv[1:]
KEEP = frame_path == 'keep'     # 'keep': reuse the frame already in pool/shots.mjs, replace only the screens
if KEEP:
    import re
    frame_png = base64.b64decode(re.search(r"'tv-frame.png': \['image/png', '([^']+)'", open('pool/shots.mjs').read()).group(1))
    f = Image.open(io.BytesIO(frame_png))
else:
    f = Image.open(frame_path).convert('RGBA')
if not KEEP: f = f.crop((68, 398, 1932, 1601))               # trim the empty margin: 1864 x 1203
SX0, SY0, SX1, SY1 = 27, 26, 1842, 1044          # the glass, inset 2px so a black rim stays
px = f.load()
if not KEEP:
    for y in range(SY0, SY1):
        for x in range(SX0, SX1):
            px[x, y] = (0, 0, 0, 0)
    f = f.resize((1000, round(1000 * f.height / f.width)), Image.LANCZOS)
    buf = io.BytesIO(); f.quantize(64, method=Image.FASTOCTREE).save(buf, 'PNG', optimize=True)
    frame_png = buf.getvalue()
out = {'tv-frame.png': ('image/png', frame_png)}
for i, name in enumerate(['tv-settings', 'tv-sharing', 'tv-words']):
    im = on_backdrop(Image.open(shots[i]).convert('RGB').resize((960, 540), Image.LANCZOS))
    b = io.BytesIO(); im.save(b, 'WEBP', quality=72, method=6)
    out[name + '.webp'] = ('image/webp', b.getvalue())
js = '// SPDX-License-Identifier: AGPL-3.0-only\n// Generated by tools/pool-build-shots.py. Do not edit. Screenshots of the GuardianTube menu panel on a TV, on a drawn generic home screen, and a TV frame.\n'
js += 'export const SHOTS = {\n' + ',\n'.join("  '%s': ['%s', '%s']" % (k, t, base64.b64encode(d).decode()) for k, (t, d) in out.items()) + '\n};\n'
open('pool/shots.mjs', 'w').write(js)
for k, (t, d) in out.items(): print(k, len(d), 'bytes')
print('frame', f.size, 'screen box %', SX0/1864*100, SY0/1203*100, (SX1-SX0)/1864*100, (SY1-SY0)/1203*100)
