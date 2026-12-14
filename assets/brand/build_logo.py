"""Generates the Drink & Drive? brand mark as SVG: a pint with a golf ball teed up on the foam
and a driver crossed behind the glass, in a sticker style (lime outer outline, black ink lines).

    python3 assets/brand/build_logo.py   → assets/brand/*.svg
Then render PNGs with assets/brand/render.swift (see assets/brand/README.md).
"""
import pathlib

LIME = '#C6FF3D'
INK = '#07080A'
SHADOW = '#3F5A0C'
OUT = pathlib.Path(__file__).parent

# ── shapes (512 × 512 artboard) ─────────────────────────────────────────────
SHAFT = 'M126 86 L382 396'
GRIP = 'M96 50 L170 140'
# Driver head seen face-on: hosel at the heel (top-left), big rounded toe, grooved face.
HEAD = ('M366 392 L392 384 C420 374 468 376 490 398 C508 416 506 452 484 466 '
        'C470 474 430 476 398 472 C374 470 358 456 358 432 C358 416 360 402 366 392 Z')
FACE = ('M378 410 C398 398 450 396 476 410 C488 418 488 446 476 454 '
        'C454 462 412 462 390 456 C376 452 372 422 378 410 Z')
GROOVES = [(392, 420, 470), (390, 432, 474), (392, 444, 470)]
GLASS = ('M164 200 L348 200 L326 438 Q324 460 302 460 L210 460 Q188 460 186 438 Z')
BEER = ('M172 222 L340 222 L320 432 Q318 448 302 448 L210 448 Q194 448 192 432 Z')
FOAM = ('M150 214 C134 186 160 158 190 170 C194 140 236 130 256 154 '
        'C276 130 320 138 324 168 C352 158 380 184 362 214 '
        'C366 226 356 236 346 236 L346 252 C346 270 322 270 322 252 L322 238 '
        'L216 238 L216 266 C216 286 190 286 190 266 L190 238 L168 238 C154 238 146 226 150 214 Z')
BALL = (256, 112, 42)
DIMPLES = [(238, 96), (256, 90), (274, 96), (230, 114), (248, 110), (266, 110), (284, 114),
           (238, 130), (256, 128), (274, 130)]
BUBBLES = [(214, 300, 5), (236, 360, 4), (290, 330, 6), (302, 400, 4), (226, 410, 3), (276, 270, 3)]
# motion streaks: the ball is about to get smashed
STREAKS = ['M318 76 L372 52', 'M324 104 L392 96', 'M318 132 L370 142']
SPARKS = [(410, 170, 16), (104, 300, 12), (420, 268, 9)]


def spark(cx, cy, r, fill):
    k = r * 0.28
    return (f'<path d="M{cx} {cy - r} Q{cx + k} {cy - k} {cx + r} {cy} Q{cx + k} {cy + k} {cx} {cy + r} '
            f'Q{cx - k} {cy + k} {cx - r} {cy} Q{cx - k} {cy - k} {cx} {cy - r} Z" fill="{fill}"/>')


def silhouette(color):
    o = f'fill="{color}" stroke="{color}" stroke-width="34" stroke-linejoin="round" stroke-linecap="round"'
    parts = [
        f'<path d="{SHAFT}" stroke="{color}" stroke-width="50" stroke-linecap="round" fill="none"/>',
        f'<path d="{GRIP}" stroke="{color}" stroke-width="68" stroke-linecap="round" fill="none"/>',
    ]
    parts += [f'<path d="{d}" {o}/>' for d in (HEAD, GLASS, FOAM)]
    cx, cy, r = BALL
    parts.append(f'<circle cx="{cx}" cy="{cy}" r="{r + 17}" fill="{color}"/>')
    return ''.join(parts)


def mark(outline=True, mono=None):
    """The mark's SVG body. `mono` = single colour silhouette (Android monochrome icon)."""
    s = []
    ink = mono or INK
    if outline and not mono:
        # Hard drop shadow, then the sticker outline: every shape fattened, drawn underneath.
        s.append(f'<g transform="translate(10 12)">{silhouette(SHADOW)}</g>')
        s.append(silhouette(LIME))
    # driver (behind the glass)
    s.append(f'<path d="{SHAFT}" stroke="{ink}" stroke-width="22" stroke-linecap="round" fill="none"/>')
    s.append(f'<path d="{SHAFT}" stroke="{mono or "#E9EDF2"}" stroke-width="8" stroke-linecap="round" fill="none"/>')
    s.append(f'<path d="{GRIP}" stroke="{ink}" stroke-width="40" stroke-linecap="round" fill="none"/>')
    if not mono:
        for t in (0.25, 0.5, 0.75):  # grip wraps
            x, y = 96 + 74 * t, 50 + 90 * t
            s.append(f'<path d="M{x - 13:.1f} {y + 10:.1f} L{x + 13:.1f} {y - 10:.1f}" stroke="{LIME}" stroke-width="6" stroke-linecap="round"/>')
    s.append(f'<path d="{HEAD}" fill="{mono or "#15181D"}" stroke="{ink}" stroke-width="10" stroke-linejoin="round"/>')
    if not mono:
        s.append(f'<path d="{FACE}" fill="#C3CAD4" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>')
        for x1, y, x2 in GROOVES:
            s.append(f'<path d="M{x1} {y} L{x2} {y}" stroke="#7D8794" stroke-width="4" stroke-linecap="round"/>')
        s.append(f'<path d="M398 386 C430 376 466 380 486 396" stroke="{LIME}" stroke-width="7" stroke-linecap="round" fill="none"/>')
    # glass + beer
    s.append(f'<path d="{GLASS}" fill="{mono or "#2A2F36"}" stroke="{ink}" stroke-width="12" stroke-linejoin="round"/>')
    if not mono:
        s.append(f'<path d="{BEER}" fill="url(#beer)"/>')
        for x, y, r in BUBBLES:
            s.append(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#FFE7A3" opacity="0.85"/>')
        s.append('<path d="M200 250 L212 420" stroke="#FFFFFF" stroke-width="12" stroke-linecap="round" opacity="0.35"/>')
        s.append(f'<path d="{GLASS}" fill="none" stroke="{INK}" stroke-width="12" stroke-linejoin="round"/>')
    # foam
    s.append(f'<path d="{FOAM}" fill="{mono or "#FFFFFF"}" stroke="{ink}" stroke-width="12" stroke-linejoin="round"/>')
    if not mono:
        s.append('<path d="M180 196 C186 184 200 180 210 184" stroke="#D5DBE3" stroke-width="7" stroke-linecap="round" fill="none"/>')
        s.append('<path d="M286 172 C296 164 310 166 316 176" stroke="#D5DBE3" stroke-width="7" stroke-linecap="round" fill="none"/>')
    # ball
    cx, cy, r = BALL
    s.append(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{mono or "#FFFFFF"}" stroke="{ink}" stroke-width="12"/>')
    if not mono:
        for x, y in DIMPLES:
            s.append(f'<circle cx="{x}" cy="{y}" r="4.6" fill="#C9D0DA"/>')
        s.append(f'<path d="M232 92 C238 82 248 78 256 78" stroke="#FFFFFF" stroke-width="6" stroke-linecap="round" fill="none"/>')
    # energy
    if outline and not mono:
        for d in STREAKS:
            s.append(f'<path d="{d}" stroke="{INK}" stroke-width="26" stroke-linecap="round"/>')
            s.append(f'<path d="{d}" stroke="{LIME}" stroke-width="12" stroke-linecap="round"/>')
        for x, y, r in SPARKS:
            s.append(spark(x, y, r + 7, INK))
            s.append(spark(x, y, r, LIME))
    return '\n  '.join(s)


DEFS = '''<defs>
    <linearGradient id="beer" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFD25A"/>
      <stop offset="1" stop-color="#FF8A1F"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.46" r="0.6">
      <stop offset="0" stop-color="#C6FF3D" stop-opacity="0.34"/>
      <stop offset="0.55" stop-color="#C6FF3D" stop-opacity="0.07"/>
      <stop offset="1" stop-color="#C6FF3D" stop-opacity="0"/>
    </radialGradient>
  </defs>'''


def svg(body, size=512, view='0 0 512 512'):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="{view}">\n  '
            f'{DEFS}\n  {body}\n</svg>\n')


def scaled(body, scale, dy=0):
    off = 256 * (1 - scale)
    return f'<g transform="translate({off:.1f} {off + dy:.1f}) scale({scale})">\n  {body}\n  </g>'


# Transparent mark (in-app logo, splash)
(OUT / 'mark.svg').write_text(svg(scaled(mark(), 0.9, 0)))
# App icon: ink background + lime glow + mark
icon_bg = f'<rect width="512" height="512" fill="{INK}"/><rect width="512" height="512" fill="url(#glow)"/>'
(OUT / 'icon.svg').write_text(svg(icon_bg + scaled(mark(), 0.82, 2)))
# Android adaptive icon: foreground inside the 66% safe zone, solid background, mono silhouette
(OUT / 'android-foreground.svg').write_text(svg(scaled(mark(), 0.6, 6)))
(OUT / 'android-background.svg').write_text(svg(icon_bg))
(OUT / 'android-monochrome.svg').write_text(svg(scaled(mark(outline=False, mono='#FFFFFF'), 0.62, 6)))
print('wrote', sorted(p.name for p in OUT.glob('*.svg')))
