"""Uygulama ikonlarını üretir: python scripts/make_icons.py"""
import os
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(__file__), "..", "web", "public", "icons")
GREEN = (31, 138, 80, 255)
GREEN_DARK = (22, 107, 61, 255)
WHITE = (255, 255, 255, 255)
GOLD = (255, 194, 51, 255)

FONT_CANDIDATES = [
    "C:/Windows/Fonts/arialbd.ttf",
    "C:/Windows/Fonts/segoeuib.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
]


def font(size):
    for path in FONT_CANDIDATES:
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    raise SystemExit("Uygun yazı tipi bulunamadı")


def lira(draw, cx, cy, size, fill):
    f = font(size)
    box = draw.textbbox((0, 0), "₺", font=f)
    w, h = box[2] - box[0], box[3] - box[1]
    draw.text((cx - w / 2 - box[0], cy - h / 2 - box[1]), "₺", font=f, fill=fill)


def app_icon(size, maskable=False):
    s = size * 4  # yumuşak kenar için büyük çiz, sonra küçült
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable:
        d.rectangle([0, 0, s, s], fill=GREEN)
        coin_r = s * 0.30
    else:
        d.rounded_rectangle([0, 0, s - 1, s - 1], radius=s * 0.22, fill=GREEN)
        coin_r = s * 0.36
    cx = cy = s / 2
    d.ellipse([cx - coin_r, cy - coin_r + s * 0.025, cx + coin_r, cy + coin_r + s * 0.025], fill=GREEN_DARK)
    d.ellipse([cx - coin_r, cy - coin_r, cx + coin_r, cy + coin_r], fill=GOLD)
    inner = coin_r * 0.82
    d.ellipse([cx - inner, cy - inner, cx + inner, cy + inner], outline=(230, 160, 20, 255), width=int(s * 0.012))
    lira(d, cx, cy, int(coin_r * 1.25), (74, 46, 0, 255))
    return img.resize((size, size), Image.LANCZOS)


def badge(size=96):
    s = size * 4
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    lira(d, s / 2, s / 2, int(s * 0.8), WHITE)
    return img.resize((size, size), Image.LANCZOS)


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    app_icon(192).save(os.path.join(OUT, "icon-192.png"))
    app_icon(512).save(os.path.join(OUT, "icon-512.png"))
    app_icon(512, maskable=True).save(os.path.join(OUT, "maskable-512.png"))
    badge().save(os.path.join(OUT, "badge-96.png"))
    print("İkonlar yazıldı:", os.path.abspath(OUT))
