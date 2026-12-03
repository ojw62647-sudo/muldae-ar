"""물때 AR 아이콘 생성 — icon.svg 와 같은 구성(노을·수평선·물결)을 PIL 로 그린다."""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

S = 1024

def lerp_gradient(stops):
    h = S
    out = np.zeros((h, 3), dtype=np.float32)
    for i in range(h):
        t = i / (h - 1)
        for j in range(len(stops) - 1):
            a, b = stops[j], stops[j + 1]
            if a[0] <= t <= b[0]:
                u = (t - a[0]) / max(1e-6, b[0] - a[0])
                out[i] = np.array(a[1], dtype=np.float32) * (1 - u) + np.array(b[1], dtype=np.float32) * u
                break
    return out

bg_cols = lerp_gradient([(0.0, (7, 27, 48)), (0.55, (12, 52, 84)), (1.0, (17, 75, 109))])
bg = np.zeros((S, S, 4), dtype=np.uint8)
bg[:, :, :3] = bg_cols[:, None, :].astype(np.uint8)
bg[:, :, 3] = 255
img = Image.fromarray(bg, 'RGBA')

# 태양 글로우
glow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
gd = ImageDraw.Draw(glow)
cx, cy, R = int(S*0.632), int(S*0.451), int(S*0.27)
for r, a in [(R, 40), (int(R*0.75), 55), (int(R*0.55), 70)]:
    gd.ellipse([cx-r, cy-r, cx+r, cy+r], fill=(255, 190, 100, a))
glow = glow.filter(ImageFilter.GaussianBlur(60))
img = Image.alpha_composite(img, glow)

d = ImageDraw.Draw(img)
# 태양
sun_r = int(S*0.124)
sun = Image.new('RGBA', (S, S), (0, 0, 0, 0))
sd = ImageDraw.Draw(sun)
sd.ellipse([cx-sun_r, cy-sun_r, cx+sun_r, cy+sun_r], fill=(255, 212, 121, 255))
sun_glow = sun.filter(ImageFilter.GaussianBlur(18))
img = Image.alpha_composite(img, sun_glow)
d = ImageDraw.Draw(img)
d.ellipse([cx-sun_r, cy-sun_r, cx+sun_r, cy+sun_r], fill=(255, 212, 121, 255))

# 수평선
hy = int(S*0.582)
d.line([(0, hy), (S, hy)], fill=(223, 242, 255, 90), width=6)

def wave_layer(top_ratio, amp, phase, col_top, col_bottom, alpha=255):
    pts = []
    n = 200
    for i in range(n + 1):
        x = S * i / n
        y = S*top_ratio + amp*np.sin(2*np.pi*(i/n)*2.0 + phase) + amp*0.55*np.sin(2*np.pi*(i/n)*3.4 + phase*1.7)
        pts.append((x, y))
    poly = pts + [(S, S), (0, S)]
    mask = Image.new('L', (S, S), 0)
    ImageDraw.Draw(mask).polygon(poly, fill=255)
    rows = np.zeros((S, 1, 4), dtype=np.uint8)
    top = np.array(col_top, dtype=np.float32)
    bot = np.array(col_bottom, dtype=np.float32)
    for y in range(S):
        u = min(1, max(0, (y/S - top_ratio) / max(1e-6, 1 - top_ratio)))
        c = top*(1-u) + bot*u
        rows[y, 0, :3] = c.astype(np.uint8)
        rows[y, 0, 3] = alpha
    grad = np.repeat(rows, S, axis=1)
    layer = Image.fromarray(grad, 'RGBA')
    return layer, mask

l2, m2 = wave_layer(0.62, 16, 0.6, (42, 159, 216), (11, 63, 104), 235)
img.paste(l2, (0, 0), m2)
l1, m1 = wave_layer(0.685, 18, 2.3, (79, 240, 226), (31, 127, 208), 240)
img.paste(l1, (0, 0), m1)

# AR 코너 브래킷
d = ImageDraw.Draw(img)
def bracket(x0, y0, x1, y1, w=20, col=(234, 242, 255, 150)):
    d.line([(x0, y0), (x1, y0)], fill=col, width=w)
    d.line([(x0, y1), (x0, y0)], fill=col, width=w)
# 좌상
bracket(int(S*0.152), int(S*0.305), int(S*0.262), int(S*0.40))
# 우상 (가로/세로 뒤집기)
d.line([(int(S*0.775), int(S*0.305)), (int(S*0.885), int(S*0.305))], fill=(234,242,255,150), width=20)
d.line([(int(S*0.885), int(S*0.305)), (int(S*0.885), int(S*0.40))], fill=(234,242,255,150), width=20)

base = img

def rounded(im, radius_ratio):
    w, h = im.size
    r = int(w*radius_ratio)
    mask = Image.new('L', (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, w-1, h-1], radius=r, fill=255)
    out = im.copy()
    out.putalpha(mask)
    return out

# any 용: 둥근 모서리
rounded(base, 0.225).resize((512, 512), Image.LANCZOS).save('icon-512.png')
rounded(base, 0.225).resize((192, 192), Image.LANCZOS).save('icon-192.png')
rounded(base, 0.225).resize((180, 180), Image.LANCZOS).save('apple-touch-icon.png')

# maskable: 전체 배경 + 가운데 80% 안전영역으로 축소 배치
pad = Image.new('RGBA', (S, S), (8, 32, 56, 255))
inner = base.resize((int(S*0.76), int(S*0.76)), Image.LANCZOS)
pad.paste(inner, ((S-inner.size[0])//2, (S-inner.size[1])//2), inner)
pad.resize((512, 512), Image.LANCZOS).save('icon-maskable-512.png')
print('done')
