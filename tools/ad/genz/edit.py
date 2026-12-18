# Cuts the Gen Z ad (9:16, 1080x1920, 30 fps) on plan.py's beat grid from the stills (st/) and clips (clips/),
# with punch-ins, flashes, RGB-split glitches, shake and kinetic type, and pipes the frames to ffmpeg.
#   python3 -I edit.py out.mp4 [music.wav]       (FROM=beat TO=beat for a part, SHEET=1 for a contact sheet)
import os, sys, json, glob, subprocess, math
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from plan import BEAT, TOTAL
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
W, H, FPS = 1080, 1920, 30
BLACK, IVORY, GOLD, LIME, INK = (12, 11, 9), (239, 231, 214), (214, 178, 108), (214, 255, 62), (22, 20, 17)
FONT = '/usr/share/fonts/opentype/inter/InterDisplay-Black.otf'
FONT_I = '/usr/share/fonts/opentype/inter/InterDisplay-BlackItalic.otf'
FONT_M = '/usr/share/fonts/opentype/inter/Inter-Bold.otf'
for f in (FONT, FONT_I, FONT_M):
    if not os.path.exists(f): sys.exit('missing font ' + f)

# ------------------------------------------------------------------ assets
_cache = {}
def still(name):
    if ('s', name) not in _cache: _cache[('s', name)] = Image.open(f'{HERE}/st/{name}.png').convert('RGBA')
    return _cache[('s', name)]
class Clip:
    def __init__(self, name):
        self.files = sorted(glob.glob(f'{HERE}/clips/{name}/*.jpg'))
        d = json.load(open(f'{HERE}/clips/{name}/times.json')); self.t = np.array(d['times']); self.marks = dict(d['marks'])
    def at(self, sec):
        i = int(np.clip(np.searchsorted(self.t, sec, 'right') - 1, 0, len(self.files) - 1))
        k = ('c', self.files[i])
        if k not in _cache:
            if len(_cache) > 220: [_cache.pop(x) for x in [x for x in _cache if x[0] == 'c'][:60]]
            _cache[k] = Image.open(self.files[i]).convert('RGB')
        return _cache[k]
CLIPS = {}
def clip(n):
    if n not in CLIPS: CLIPS[n] = Clip(n)
    return CLIPS[n]
CREST = Image.open(f'{ROOT}/src/assets/brand/crest.webp').convert('RGBA')
BTN = json.load(open(f'{ROOT}/src/assets/suits/buttons.json'))

_fonts = {}
def font(size, f=FONT):
    if (size, f) not in _fonts: _fonts[(size, f)] = ImageFont.truetype(f, size)
    return _fonts[(size, f)]
def text(s, size, fill=IVORY, f=FONT, stroke=0, stroke_fill=None, track=0):
    """Text as an RGBA image, cached. fill None = outline only."""
    k = ('t', s, size, fill, f, stroke, stroke_fill, track)
    if k in _cache: return _cache[k]
    fn = font(size, f); pad = stroke + 8
    widths = [fn.getlength(c) + track for c in s]; w = int(sum(widths) - track) + 2 * pad
    asc, desc = fn.getmetrics(); h = asc + desc + 2 * pad
    im = Image.new('RGBA', (max(w, 1), h), (0, 0, 0, 0)); d = ImageDraw.Draw(im); x = pad
    for c, cw in zip(s, widths):
        if fill is None: d.text((x, pad), c, font=fn, fill=(0, 0, 0, 0), stroke_width=stroke, stroke_fill=stroke_fill)
        else: d.text((x, pad), c, font=fn, fill=fill, stroke_width=stroke, stroke_fill=stroke_fill or fill)
        x += cw
    if fill is None:  # punch the inside out, leaving the stroke
        inner = Image.new('L', im.size, 0); ImageDraw.Draw(inner)
        m = Image.new('L', im.size, 0); dm = ImageDraw.Draw(m); x = pad
        for c, cw in zip(s, widths): dm.text((x, pad), c, font=fn, fill=255); x += cw
        a = np.array(im.split()[3]).astype(int) - (np.array(m).astype(int) > 128) * 255
        im.putalpha(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)))
    _cache[k] = im; return im
def fit_text(s, maxw, size, **kw):
    im = text(s, size, **kw)
    while im.width > maxw and size > 20: size = int(size * 0.92); im = text(s, size, **kw)
    return im

# ------------------------------------------------------------------ drawing
def ease_out(x): x = min(max(x, 0), 1); return 1 - (1 - x) ** 3
def ease_io(x): x = min(max(x, 0), 1); return x * x * (3 - 2 * x)
def bg(color): return Image.new('RGB', (W, H), color)
def gradient(c1, c2):
    k = ('g', c1, c2)
    if k not in _cache:
        y = np.linspace(0, 1, H)[:, None, None]; a = np.array(c1)[None, None] * (1 - y) + np.array(c2)[None, None] * y
        _cache[k] = Image.fromarray(np.repeat(a, W, 1).astype(np.uint8))
    return _cache[k].copy()
def put(canvas, im, cx, cy, scale=1.0, alpha=1.0, rot=0):
    if scale != 1: im = im.resize((max(1, int(im.width * scale)), max(1, int(im.height * scale))), Image.BILINEAR)
    if rot: im = im.rotate(rot, Image.BILINEAR, expand=True)
    if alpha < 1: a = im.split()[3].point(lambda v: int(v * alpha)); im = im.copy(); im.putalpha(a)
    canvas.paste(im, (int(cx - im.width / 2), int(cy - im.height / 2)), im)
def man(canvas, name, px=512, py=768, z=1.2, ox=0, oy=0, dim=1.0):
    """Lays a still on the canvas: picture point (px, py) at the frame's centre (+ox, oy), z output px per picture px."""
    im = still(name)
    m = im.transform((W, H), Image.AFFINE, (1 / z, 0, px - (W / 2 + ox) / z, 0, 1 / z, py - (H / 2 + oy) / z), resample=Image.BILINEAR, fillcolor=(0, 0, 0, 0))
    if dim < 1: m = Image.merge('RGBA', [*(c.point(lambda v: int(v * dim)) for c in m.split()[:3]), m.split()[3]])
    canvas.paste(m, (0, 0), m)
def frame_of(canvas, img, box, z, cx=W / 2, cy=H / 2):
    """Lays a crop (box) of a clip frame, scaled z, centred at (cx, cy)."""
    c = img.crop(box); c = c.resize((int(c.width * z), int(c.height * z)), Image.BILINEAR)
    canvas.paste(c, (int(cx - c.width / 2), int(cy - c.height / 2)))
def rrect_mask(w, h, r):
    k = ('rr', w, h, r)
    if k not in _cache:
        m = Image.new('L', (w * 2, h * 2), 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, w * 2 - 1, h * 2 - 1), r * 2, fill=255)
        _cache[k] = m.resize((w, h), Image.LANCZOS)
    return _cache[k]

# kinetic type
def slam(canvas, s, t, cx, cy, size, fill=IVORY, f=FONT, maxw=W - 80, stroke=0, stroke_fill=None, dur=0.12, track=0, rot=0):
    """Word slams in: scaled down from 1.35 and faded in over dur seconds."""
    if t < 0: return
    im = fit_text(s, maxw, size, fill=fill, f=f, stroke=stroke, stroke_fill=stroke_fill, track=track)
    k = ease_out(t / dur); put(canvas, im, cx, cy, 1.35 - 0.35 * k, min(1, k * 1.5), rot)
def tag(canvas, s, t, cx, cy, size=46, fg=BLACK, bgc=LIME, f=FONT, pad=(26, 12)):
    """A label in a filled box, sliding up."""
    if t < 0: return
    im = text(s, size, fill=fg, f=f); w, h = im.width + pad[0] * 2 - 16, im.height + pad[1] * 2 - 16
    box = Image.new('RGBA', (w, h), bgc + (255,)); box.paste(im, ((w - im.width) // 2, (h - im.height) // 2), im)
    k = ease_out(t / 0.14); put(canvas, box, cx, cy + 40 * (1 - k), 1, min(1, k * 1.4))
def outline(canvas, s, cx, cy, size, color=GOLD, stroke=4, alpha=1.0, maxw=W * 1.6):
    put(canvas, fit_text(s, maxw, size, fill=None, stroke=stroke, stroke_fill=color), cx, cy, 1, alpha)

# ------------------------------------------------------------------ the cut: shots on the beat grid
SHOTS = []  # (b0, b1, fn(canvas, t, tb, b) , fx dict)
def shot(b0, b1, **fx):
    def deco(fn): SHOTS.append((b0, b1, fn, fx)); return fn
    return deco

# 1. INTRO (0-8): black, words on the beat, then the hero in the dark
@shot(0, 2)
def _(c, t, tb, b):
    c.paste(bg(BLACK)); slam(c, 'MADE TO', t, W / 2, H / 2 - 120, 190, fill=LIME, dur=0.18); slam(c, 'MEASURE.', t - BEAT, W / 2, H / 2 + 100, 190, fill=LIME, dur=0.18)
WORDS = [('your', 2), ('cloth.', 2.5), ('your', 3), ('cut.', 3.5)]
@shot(2, 6)
def _(c, t, tb, b):
    c.paste(bg(BLACK))
    for i, (w, bb) in enumerate(WORDS):
        slam(c, w.upper(), (b - bb) * BEAT, W / 2, 620 + i * 210, 170 if w != 'cut.' else 230, fill=IVORY if w != 'cut.' else LIME, f=FONT_I if w == 'cut.' else FONT)
    if b >= 5: slam(c, 'DESIGNED ON YOUR PHONE.', (b - 5) * BEAT, W / 2, 1500, 64, fill=GOLD, f=FONT_M, track=6)
@shot(6, 8)
def _(c, t, tb, b):
    c.paste(gradient((10, 9, 8), (30, 26, 20))); z = 1.18 + 0.1 * tb / 2
    outline(c, 'MAISON', W / 2, 620, 250, GOLD, 3, 0.5 * ease_io(tb / 1.5)); outline(c, 'HARDMAN', W / 2, 860, 250, GOLD, 3, 0.5 * ease_io(tb / 1.5))
    man(c, 'hero', z=z, oy=60, dim=0.15 + 0.35 * ease_io(tb / 2))
    if b >= 7.5: c.paste(bg(BLACK))

# 2. CLOTH (8-24): one cloth a beat, then the patterns up close
PLAINS = [('navy', 'NAVY WOOL', IVORY), ('charcoal', 'CHARCOAL', LIME), ('brown', 'CHOCOLATE', IVORY), ('tan', 'TAN', BLACK),
          ('olive', 'OLIVE', IVORY), ('forest', 'FOREST GREEN', LIME), ('burgundy', 'BURGUNDY', IVORY), ('ivory', 'IVORY', BLACK)]
BGS = {IVORY: (24, 22, 19), LIME: (14, 14, 12), BLACK: (232, 224, 205)}
for i, (fab, label, col) in enumerate(PLAINS):
    @shot(8 + i, 9 + i, punch=0.1, glitch=True, flash=(i == 0))
    def _(c, t, tb, b, fab=fab, label=label, col=col, i=i):
        c.paste(gradient(BGS[col], tuple(int(v * 0.6) for v in BGS[col])) if col != BLACK else gradient((236, 228, 210), (205, 194, 170)))
        oc = GOLD if col != BLACK else (150, 120, 70)
        outline(c, '18', W / 2, 700, 900, oc, 6, 0.9)
        man(c, 'f_' + fab, z=1.2, oy=40)
        slam(c, '18 CLOTHS', 0.5 if i else t, W / 2, 230, 120, fill=LIME if col != BLACK else BLACK)
        tag(c, label, t, W / 2, 1700, 52, fg=BLACK if col != BLACK else IVORY, bgc=LIME if col != BLACK else BLACK)
PATTERNS = [('grey-pin', 'PINSTRIPE'), ('navy-pin', 'NAVY PIN'), ('navy-chalk', 'CHALK STRIPE'), ('navy-check', 'WINDOWPANE'),
            ('glen', 'PRINCE OF WALES'), ('herringbone', 'HERRINGBONE')]
for i, (fab, label) in enumerate(PATTERNS):
    @shot(16 + i, 17 + i, punch=0.12, glitch=True)
    def _(c, t, tb, b, fab=fab, label=label, i=i):
        c.paste(bg(BLACK)); man(c, 'f_' + fab, px=470 + 30 * (i % 2), py=640, z=2.9 + 0.25 * tb)
        slam(c, label, t, W / 2, 300, 140, fill=LIME if i % 2 else IVORY, f=FONT_I)
        tag(c, 'TRUE-TO-LIFE WEAVE', t - 0.1, W / 2, 1720, 40, fg=BLACK, bgc=GOLD)
STUT = ['midnight', 'black', 'grey', 'charcoal', 'navy-chalk', 'glen', 'midnight', 'black']
for i, fab in enumerate(STUT):  # half-beat stutter into the cut
    @shot(22 + i * 0.25, 22.25 + i * 0.25, punch=0.06, glitch=(i % 2 == 0))
    def _(c, t, tb, b, fab=fab, i=i):
        c.paste(bg(LIME if i % 2 else BLACK)); man(c, 'f_' + fab, z=1.2 + 0.05 * i, oy=40)
        slam(c, 'PLAINS. STRIPES. CHECKS.', 1, W / 2, 230, 74, fill=BLACK if i % 2 else LIME)

# 3. THE CUT (24-32): the tailoring moment, then a jacket a beat
@shot(24, 26, flash=True, glitch=True)
def _(c, t, tb, b):
    cl = clip('tailor'); s = cl.marks['go'] - 0.15 + t * 1.25
    c.paste(bg(BLACK)); frame_of(c, cl.at(s), (14, 76, 999, 1907), 1.115, cy=H / 2 + 40)
    slam(c, 'CHOOSE YOUR CUT', t, W / 2, 200, 120, fill=BLACK)
    slam(c, 'TAILORED BEFORE YOUR EYES', t - 0.4, W / 2, 1760, 54, fill=BLACK, f=FONT_M)
JACKETS = [('j_s1', '1 BUTTON'), ('j_s2p', 'PEAK LAPEL'), ('j_s3', '3 BUTTONS'), ('j_d4', 'DOUBLE-BREASTED'), ('j_d6', '6 BUTTONS · WIDE PEAK')]
for i, (st, label) in enumerate(JACKETS):
    @shot(26 + i * 1.2, 27.2 + i * 1.2, punch=0.1, glitch=True)
    def _(c, t, tb, b, st=st, label=label, i=i):
        c.paste(gradient((236, 228, 210), (200, 188, 162)))
        outline(c, '30', W / 2, 640, 980, (160, 128, 74), 6, 0.85)
        man(c, st, px=512, py=560, z=1.75, oy=80)
        slam(c, '30 JACKETS', 0.5, W / 2, 200, 120, fill=BLACK)
        tag(c, label, t, W / 2, 1730, 50)

# 4. BUTTONS (32-40): extreme close-ups, one finish a beat
FIN = [('match', 'TONAL'), ('horn', 'DARK HORN'), ('lighthorn', 'LIGHT HORN'), ('black', 'BLACK'), ('pearl', 'MOTHER OF PEARL'), ('gold', 'GOLD'), ('silver', 'SILVER')]
bx = BTN['double_6_peak_standard']
for i, (fin, label) in enumerate(FIN):
    @shot(32 + i, 33 + i, punch=0.14, glitch=True, shake=(fin == 'gold'))
    def _(c, t, tb, b, fin=fin, label=label, i=i):
        c.paste(bg(BLACK)); x, y, r = bx[2 + (i % 4)]
        man(c, 'b_' + fin, px=x + 30 * (1 if i % 2 else -1), py=y - 20, z=5.2 + 0.4 * tb)
        slam(c, 'THE BUTTONS', 0.5 if i else t, W / 2, 230, 130, fill=IVORY)
        if fin == 'gold': slam(c, 'GOLD, NATURALLY.', t, W / 2, 1640, 110, fill=GOLD, f=FONT_I)
        else: tag(c, label, t, W / 2, 1700, 56, bgc=LIME)
@shot(39, 40, punch=0.08, flash=True)
def _(c, t, tb, b):
    c.paste(gradient((18, 22, 38), (4, 5, 10))); outline(c, 'GOLD', W / 2, 760, 420, GOLD, 5, 0.9)
    man(c, 'b_gold', z=1.25 + 0.06 * tb, oy=50); slam(c, '7 FINISHES', t, W / 2, 200, 120, fill=GOLD)

# 5. SHIRT AND TIE (40-48): two at a time, split screen, on the beat
COMBOS = ['t_sky_navy', 't_pink_burgundy', 't_white_gold', 't_lavender_plum', 't_mint_green', 't_butter_brown', 't_ecru_rust', 't_blue_royal']
for i in range(8):
    @shot(40 + i, 41 + i, punch=0.08, glitch=(i % 2 == 0))
    def _(c, t, tb, b, i=i):
        c.paste(bg(BLACK))
        for k, cy in enumerate((H * 0.25, H * 0.75)):
            nm = COMBOS[(i + k * 4) % 8] if True else None
            tile = Image.new('RGB', (W, H // 2), (230, 222, 204) if (i + k) % 2 == 0 else (32, 30, 27))
            sub = Image.new('RGB', (W, H)); sub.paste(tile.resize((W, H)))
            man(sub, nm, px=512 + (40 if k else -40) * (1 if i % 2 else -1), py=330, z=2.6 + 0.15 * tb)
            c.paste(sub.crop((0, H // 4, W, H * 3 // 4)), (0, int(cy - H // 4)))
        c.paste(Image.new('RGB', (W, 10), LIME), (0, H // 2 - 5))
        slam(c, '13 SHIRTS', 0.5 if i else t, W / 2, 130, 100, fill=LIME)
        slam(c, '× 16 SILK TIES', 0.5 if i else t - 0.2, W / 2, 1800, 84, fill=LIME)
        if i >= 6: tag(c, '208 COMBINATIONS', (b - 46) * BEAT, W / 2, H / 2, 64, fg=BLACK, bgc=GOLD)

# 6. TURN (48-56): the real turn, then the three vents
@shot(48, 54, flash=True)
def _(c, t, tb, b):
    cl = clip('turn'); s = 0.15 + t * 1.05
    c.paste(bg(BLACK)); frame_of(c, cl.at(s), (14, 76, 999, 1907), 1.115, cy=H / 2 + 40)
    slam(c, 'SEE EVERY ANGLE', t, W / 2, 210, 120, fill=BLACK)
    slam(c, 'FRONT AND BACK, LIVE', t - 0.6, W / 2, 1770, 60, fill=BLACK, f=FONT_M)
VENTS = [('v_none', 'NO VENT'), ('v_centre', 'CENTRE VENT'), ('v_side', 'SIDE VENTS')]
for i, (st, label) in enumerate(VENTS):
    @shot(54 + i * 2 / 3, 54 + (i + 1) * 2 / 3, punch=0.1, glitch=True)
    def _(c, t, tb, b, st=st, label=label, i=i):
        c.paste(bg([IVORY, LIME, GOLD][i])); man(c, st, py=860, z=1.9, oy=40)
        slam(c, label, t, W / 2, 220, 130, fill=BLACK)

# 7. TROUSERS (56-64): jacket off, the details up close
TRS = [('tr_slim', 512, 980, 1.35, 'SLIM FIT'), ('tr_pleat', 512, 900, 2.6, 'PLEATS'), ('tr_cuff', 512, 1390, 3.0, 'CUFFS'),
       ('tr_adj', 512, 860, 3.2, 'SIDE ADJUSTERS'), ('tr_adjback', 512, 860, 3.2, 'NO BELT NEEDED'), ('tr_flap', 512, 960, 2.6, 'FLAP POCKETS')]
for i, (st, px, py, z, label) in enumerate(TRS):
    span = 8 / 6
    @shot(56 + i * span, 56 + (i + 1) * span, punch=0.1, glitch=True, flash=(i == 0), shake=(i == 0))
    def _(c, t, tb, b, st=st, px=px, py=py, z=z, label=label, i=i):
        c.paste(gradient((30, 29, 26), (8, 8, 7)) if i % 2 else gradient((236, 228, 210), (205, 194, 170)))
        man(c, st, px=px, py=py, z=z + 0.12 * tb, oy=60)
        slam(c, 'TROUSERS', 0.5 if i else t, W / 2, 200, 150, fill=LIME if i % 2 else BLACK)
        tag(c, label, t, W / 2, 1730, 58)

# 8. WAISTCOAT (64-72)
VS = [('w_s5', 'SINGLE-BREASTED'), ('w_s4n', 'WITH LAPELS'), ('w_d6', 'DOUBLE-BREASTED'), ('w_own', 'ITS OWN CLOTH'), ('w_back', 'SATIN BACK'), ('w_on', 'JACKET ON')]
for i, (st, label) in enumerate(VS):
    span = 8 / 6
    @shot(64 + i * span, 64 + (i + 1) * span, punch=0.1, glitch=True)
    def _(c, t, tb, b, st=st, label=label, i=i):
        c.paste(bg((96, 24, 36)) if st in ('w_own', 'w_on') else bg(BLACK))
        outline(c, '3-PIECE', W / 2, 760, 330, GOLD, 4, 0.8)
        man(c, st, px=512, py=600, z=1.8 + 0.1 * tb, oy=80)
        slam(c, 'MAKE IT THREE-PIECE', 0.5 if i else t, W / 2, 190, 110, fill=GOLD, f=FONT_I)
        tag(c, label, t, W / 2, 1730, 56)

# 9. MIX (72-76): jacket and trousers in different cloths, three side by side
MIX = ['x_navygrey', 'x_brownivory', 'x_blackpin']
@shot(72, 76, flash=True, punch=0.06)
def _(c, t, tb, b):
    c.paste(gradient((236, 228, 210), (198, 186, 160)))
    for i, st in enumerate(MIX):
        k = ease_out((b - 72 - i * 0.5) * BEAT / 0.25)
        if k > 0: man(c, st, z=0.88, ox=(i - 1) * 340, oy=120 + 300 * (1 - k))
    slam(c, 'MIX THE CLOTHS', t, W / 2, 230, 120, fill=BLACK)
    slam(c, 'TWO CLOTHS, ONE SUIT', t - 0.3, W / 2, 360, 72, fill=(140, 110, 60), f=FONT_I)

# 10. MODELS (76-84): one a beat, then all six
MODELS = ['m_original', 'm_model_b', 'm_model_c', 'm_model_d', 'm_model_e', 'm_model_f']
for i, st in enumerate(MODELS):
    @shot(76 + i, 77 + i, punch=0.1, glitch=True)
    def _(c, t, tb, b, st=st, i=i):
        c.paste(bg([LIME, BLACK, GOLD, IVORY, LIME, BLACK][i]))
        man(c, st, px=512, py=520, z=1.9, oy=60)
        dark = i in (1, 5)
        slam(c, 'MODEL %d' % (i + 1), t, W / 2, 210, 140, fill=IVORY if dark else BLACK)
@shot(82, 84, flash=True)
def _(c, t, tb, b):
    c.paste(bg(BLACK))
    for i, st in enumerate(MODELS):
        k = ease_out((b - 82 - i * 0.15) * BEAT / 0.2)
        if k <= 0: continue
        cell = Image.new('RGB', (W, H), [(230, 222, 204), (40, 37, 32)][(i + i // 3) % 2]); man(cell, st, z=0.62)
        cw = W // 3; ch = H // 2 - 120
        cell = cell.crop((W // 2 - cw // 2, H // 2 - ch // 2, W // 2 + cw // 2, H // 2 + ch // 2))
        c.paste(cell, ((i % 3) * cw, 120 + (i // 3) * ch + int(60 * (1 - k))))
    slam(c, 'SEE IT ON SOMEONE', t, W / 2, 60, 70, fill=LIME)
    slam(c, 'LIKE YOU', t - 0.15, W / 2, H - 60, 90, fill=LIME, f=FONT_I)

# 11. THE GARMENT (84-96): loupe, linings, the back
@shot(84, 96, flash=True)
def _(c, t, tb, b):
    cl = clip('garment'); m = cl.marks
    # time map: loupe at 1.25x, linings at 2.6x, the back at 1.6x
    seg = [(0, m['loupe']), (4 * BEAT, m['lining']), (8.6 * BEAT, m['back']), (12 * BEAT, m['end'])]
    for (a0, s0), (a1, s1) in zip(seg, seg[1:]):
        if t <= a1: s = s0 + (t - a0) / (a1 - a0) * (s1 - s0); break
    else: s = m['end']
    img = cl.at(s); c.paste(gradient((16, 15, 13), (6, 6, 5)))
    frame_of(c, img, (32, 100, 1047, 900), 1.06, cy=860)          # the pieces
    frame_of(c, img, (20, 1815, 1060, 1905), 1.0, cy=1360)       # its cloth / lining bar, with the taps
    if t < 4 * BEAT:
        slam(c, 'THE GARMENT VIEW', t, W / 2, 200, 104, fill=LIME); slam(c, 'EVERY DETAIL, UP CLOSE', t - 0.5, W / 2, 1560, 62, fill=IVORY, f=FONT_M)
    elif t < 8.6 * BEAT:
        slam(c, 'PICK YOUR LINING', t - 4 * BEAT, W / 2, 200, 110, fill=GOLD, f=FONT_I); slam(c, 'SEVEN LINING COLOURS', t - 4 * BEAT - 0.3, W / 2, 1560, 58, fill=IVORY, f=FONT_M)
    else:
        slam(c, 'AND FROM BEHIND', t - 8.6 * BEAT, W / 2, 200, 110, fill=LIME); slam(c, 'VENTS + BACK POCKETS', t - 8.6 * BEAT - 0.3, W / 2, 1560, 58, fill=IVORY, f=FONT_M)

# 12. THE PHONE (96-108): the real app in a hand-sized frame, price live
@shot(96, 108, flash=True, punch=0.04)
def _(c, t, tb, b):
    cl = clip('phone'); m = cl.marks
    seg = [(0, m['fabric']), (2.5 * BEAT, m['jacket']), (5.5 * BEAT, m['styling']), (8 * BEAT, m['trousers']), (9.5 * BEAT, m['review']), (12 * BEAT, m['end'])]
    for (a0, s0), (a1, s1) in zip(seg, seg[1:]):
        if t <= a1: s = s0 + (t - a0) / (a1 - a0) * (s1 - s0); break
    else: s = m['end']
    c.paste(gradient((214, 255, 62), (150, 200, 30)))
    outline(c, 'ON YOUR', W / 2, 520, 250, BLACK, 4, 0.18); outline(c, 'PHONE', W / 2, 760, 300, BLACK, 4, 0.18)
    outline(c, 'ON YOUR', W / 2, 1300, 250, BLACK, 4, 0.18); outline(c, 'PHONE', W / 2, 1540, 300, BLACK, 4, 0.18)
    img = cl.at(s); pw, ph = 700, 1244; scr = img.resize((pw, ph), Image.BILINEAR)
    bez = 22; px, py = (W - pw) // 2, 330 + int(14 * math.sin(t * 2.2))
    body = Image.new('RGBA', (pw + bez * 2, ph + bez * 2), (14, 14, 14, 255)); body.putalpha(rrect_mask(pw + bez * 2, ph + bez * 2, 92))
    sh = Image.new('RGBA', body.size, (0, 0, 0, 120)); sh.putalpha(rrect_mask(*body.size, 92).point(lambda v: v // 3))
    c.paste(sh.filter(ImageFilter.GaussianBlur(4)), (px - bez + 18, py - bez + 30), sh)
    c.paste(body, (px - bez, py - bez), body); c.paste(scr, (px, py), rrect_mask(pw, ph, 72))
    island = Image.new('RGBA', (180, 44), (0, 0, 0, 255)); island.putalpha(rrect_mask(180, 44, 22)); c.paste(island, (W // 2 - 90, py + 18), island)
    slam(c, 'ALL FROM YOUR PHONE', t, W / 2, 170, 96, fill=BLACK)
    slam(c, 'THE PRICE UPDATES AS YOU CHOOSE', t - 0.4, W / 2, 1720, 58, fill=BLACK, f=FONT_M)

# 13. OUTRO (108-124): three hits, then the house
HITS = [(108, 'DESIGNED'), (109.5, 'BY'), (111, 'YOU.')]
@shot(108, 112, flash=True, shake=True)
def _(c, t, tb, b):
    c.paste(bg(BLACK)); k = [h for h in HITS if b >= h[0]]
    stills = ['hero', 'hero2', 'f_burgundy']; man(c, stills[len(k) - 1], z=1.22 + 0.03 * ((b - k[-1][0]) / 1.5), oy=60, dim=0.55)
    for i, (hb, w) in enumerate(k): slam(c, w, (b - hb) * BEAT, W / 2, 640 + i * 260, 230 if w != 'YOU.' else 300, fill=IVORY if w != 'YOU.' else LIME, f=FONT_I if w == 'YOU.' else FONT)
@shot(112, 124)
def _(c, t, tb, b):
    c.paste(gradient((22, 19, 14), (4, 4, 3)))
    man(c, 'end', z=1.0 + 0.02 * t, oy=180, dim=0.33)
    k = ease_out(t / 0.6); cr = CREST.resize((int(CREST.width * 330 / CREST.height), 330), Image.LANCZOS)
    put(c, cr, W / 2, 560, 0.85 + 0.15 * k, k)
    slam(c, 'MAISON HARDMAN', t - 0.3, W / 2, 830, 84, fill=GOLD, track=14)
    slam(c, 'DESIGN YOURS.', t - 0.8, W / 2, 1040, 140, fill=IVORY, f=FONT_I)
    if t > 1.5: tag(c, 'FROM $349', t - 1.5, W / 2, 1260, 70, fg=BLACK, bgc=LIME)
    if t > 2.2: slam(c, 'MADE TO MEASURE · LINK IN BIO', t - 2.2, W / 2, 1720, 44, fill=(200, 188, 160), f=FONT_M, track=3)

# ------------------------------------------------------------------ effects and render
rng = np.random.default_rng(3); GRAIN = [rng.normal(0, 7, (H // 2, W // 2, 1)).astype(np.float32) for _ in range(6)]
def render(fi):
    sec = fi / FPS; b = sec / BEAT
    cur = [s for s in SHOTS if s[0] <= b < s[1]]
    if not cur: return Image.new('RGB', (W, H), BLACK)
    b0, b1, fn, fx = cur[-1]; t = sec - b0 * BEAT; tb = b - b0
    c = Image.new('RGB', (W, H), BLACK); fn(c, t, tb, b)
    a = np.asarray(c).astype(np.float32)
    # punch-in on the cut, and a slow push
    p = fx.get('punch', 0) * math.exp(-t / 0.11)
    if p > 0.002:
        z = 1 + p; im = Image.fromarray(a.astype(np.uint8)).resize((int(W * z), int(H * z)), Image.BILINEAR)
        x0, y0 = (im.width - W) // 2, (im.height - H) // 2; a = np.asarray(im.crop((x0, y0, x0 + W, y0 + H))).astype(np.float32)
    # shake on the hits
    if fx.get('shake'):
        hits = [0] + ([1.5, 3] if b0 == 108 else [])
        for hb in hits:
            dt = (b - b0 - hb) * BEAT
            if 0 <= dt < 0.35:
                amp = 26 * math.exp(-dt / 0.08); a = np.roll(a, (int(amp * math.sin(dt * 90)), int(amp * math.cos(dt * 70))), (0, 1))
    # RGB split on the cut
    if fx.get('glitch') and t < 0.1:
        d = int(18 * (1 - t / 0.1)) + 2
        a[..., 0] = np.roll(a[..., 0], d, 1); a[..., 2] = np.roll(a[..., 2], -d, 1)
        if t < 0.04:  # a sliced band
            y = int((fi * 7919) % (H - 200)); a[y:y + 120] = np.roll(a[y:y + 120], 60, 1)
    # flash on drops
    if fx.get('flash') and t < 0.18:
        f = (1 - t / 0.18) ** 2; a = a * (1 - f) + 255 * f
    g = GRAIN[fi % 6]; a = a + np.repeat(np.repeat(g, 2, 0), 2, 1)
    # vignette
    if 'vig' not in _cache:
        yy, xx = np.mgrid[0:H, 0:W]; r = np.sqrt(((xx - W / 2) / W) ** 2 + ((yy - H / 2) / H) ** 2)
        _cache['vig'] = (1 - 0.35 * np.clip((r - 0.35) / 0.4, 0, 1) ** 2)[..., None].astype(np.float32)
    a = a * _cache['vig']
    return np.clip(a, 0, 255).astype(np.uint8)

if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else f'{HERE}/genz.mp4'; music = sys.argv[2] if len(sys.argv) > 2 else None
    f0 = int(float(os.environ.get('FROM', 0)) * BEAT * FPS); f1 = int(float(os.environ.get('TO', TOTAL)) * BEAT * FPS) + (FPS if 'TO' not in os.environ else 0)
    if os.environ.get('SHEET'):  # contact sheet: one frame from each half-beat
        frames = list(range(f0, f1, max(1, int(BEAT * FPS / 2)))); cols = 12; rows = (len(frames) + cols - 1) // cols
        sh = Image.new('RGB', (cols * 135, rows * 240))
        for k, fi in enumerate(frames): sh.paste(Image.fromarray(np.asarray(render(fi))).resize((135, 240)), ((k % cols) * 135, (k // cols) * 240))
        sh.save(out); print('sheet', out, len(frames)); sys.exit()
    cmd = ['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-']
    if music: cmd += ['-ss', str(f0 / FPS), '-i', music, '-c:a', 'aac', '-b:a', '256k', '-shortest']
    cmd += ['-c:v', 'libx264', '-preset', 'slow', '-crf', '25', '-maxrate', '14M', '-bufsize', '28M', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out]
    pr = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for fi in range(f0, f1):
        pr.stdin.write(np.ascontiguousarray(render(fi)).tobytes())
        if fi % 150 == 0: print('frame', fi, '/', f1, flush=True)
    pr.stdin.close(); pr.wait(); print(out)
