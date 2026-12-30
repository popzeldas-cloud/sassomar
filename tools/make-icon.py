"""Genere l'icone SassOmar : src/assets/icon.png + build/icon.ico"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SIZE = 512
img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
draw = ImageDraw.Draw(img)

top, bottom = (20, 46, 36), (39, 88, 66)
base = Image.new("RGB", (1, SIZE))
for y in range(SIZE):
    t = y / (SIZE - 1)
    base.putpixel((0, y), tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3)))
base = base.resize((SIZE, SIZE))
mask = Image.new("L", (SIZE, SIZE), 0)
ImageDraw.Draw(mask).rounded_rectangle([8, 8, SIZE - 9, SIZE - 9], radius=110, fill=255)
img.paste(base, (0, 0), mask)
draw = ImageDraw.Draw(img)

draw.polygon([(60, 400), (215, 190), (370, 400)], fill=(60, 118, 92, 255))
draw.polygon([(230, 400), (350, 245), (470, 400)], fill=(48, 100, 78, 255))
draw.polygon([(182, 235), (215, 190), (248, 235), (230, 250), (215, 238), (198, 250)], fill=(236, 241, 236, 255))
draw.rectangle([40, 398, SIZE - 41, 404], fill=(185, 139, 46, 255))

font_paths = [
    os.path.join(os.environ.get("WINDIR", "C:\\Windows"), "Fonts", "segoeuib.ttf"),
    os.path.join(os.environ.get("WINDIR", "C:\\Windows"), "Fonts", "arialbd.ttf"),
]
font = None
for p in font_paths:
    if os.path.exists(p):
        font = ImageFont.truetype(p, 250)
        break
if font is None:
    font = ImageFont.load_default()

bbox = draw.textbbox((0, 0), "S", font=font)
w, h = bbox[2] - bbox[0], bbox[3] - bbox[1]
draw.text(((SIZE - w) / 2 - bbox[0], 74 - bbox[1]), "S", font=font, fill=(230, 200, 119, 255))

os.makedirs(os.path.join(ROOT, "src", "assets"), exist_ok=True)
os.makedirs(os.path.join(ROOT, "build"), exist_ok=True)
img.save(os.path.join(ROOT, "src", "assets", "icon.png"))
img.resize((256, 256), Image.LANCZOS).save(
    os.path.join(ROOT, "build", "icon.ico"),
    sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
)
print("icone generee : src/assets/icon.png + build/icon.ico")
