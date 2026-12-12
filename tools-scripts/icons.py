import sys
from PIL import Image, ImageDraw, ImageFont
out = sys.argv[1]
BG = (6, 21, 15); ACC = (57, 230, 160)
def mark(size, pad, bg=True):
    im = Image.new('RGBA', (size, size), BG + (255,) if bg else (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    s = size - 2 * pad
    # rounded square ring + bolt-like "S A" mark
    d.rounded_rectangle([pad, pad, pad + s, pad + s], radius=int(s * 0.22), outline=ACC, width=max(4, s // 18))
    f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', int(s * 0.42))
    t = 'SA'
    bb = d.textbbox((0, 0), t, font=f)
    d.text((size / 2 - (bb[2] - bb[0]) / 2 - bb[0], size / 2 - (bb[3] - bb[1]) / 2 - bb[1]), t, font=f, fill=ACC)
    return im
mark(1024, 120).save(f'{out}/icon.png')
mark(1024, 300, bg=False).save(f'{out}/adaptive-icon.png')
sp = Image.new('RGBA', (1284, 2778), BG + (255,)); m = mark(600, 60); sp.paste(m, (342, 1089), m); sp.save(f'{out}/splash.png')
mark(196, 20).save(f'{out}/favicon.png')
print('ok')
