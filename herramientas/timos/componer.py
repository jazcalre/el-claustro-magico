# Compone las portadas (1920x1080): la escena a la derecha y aire oscuro a la izquierda para el título.
import sys, os
from PIL import Image, ImageFilter, ImageEnhance, ImageChops, ImageDraw
ref, tmp, dest = sys.argv[1:4]
W, H = 1920, 1080
hat = Image.open(os.path.join(ref, '03-sombrero-seleccionador.png')).convert('RGB')
ret = Image.open(os.path.join(ref, '02-retratos-profesores.png')).convert('RGB')

def degrade(w, a, b):  # máscara horizontal: 0 hasta a, 255 desde b
    m = Image.new('L', (w, 1)); m.putdata([int(255 * (lambda t: t * t * (3 - 2 * t))(min(1, max(0, (x - a) / (b - a))))) for x in range(w)]); return m
def fondo(color):
    f = hat.resize((W, W)).crop((0, 60, W, 60 + H)).resize((480, 270)).filter(ImageFilter.GaussianBlur(11)).resize((W, H), Image.BICUBIC)
    f = ImageEnhance.Brightness(f).enhance(.95)
    return Image.blend(f, ImageChops.multiply(f, Image.new('RGB', (W, H), color)), .75)
def calido(e):  # misma luz de velas que las láminas
    r, g, b, a = e.split(); return Image.merge('RGBA', (r, g.point(lambda v: int(v * .93)), b.point(lambda v: int(v * .8)), a))
def lado_oscuro(im):
    m = ImageChops.invert(degrade(W, 520, 1150)).resize((W, H)); m = m.point(lambda v: int(v * .86))
    return Image.composite(Image.new('RGB', (W, H), '#0d0603'), im, m)
def guardar(im, n, q=84): p = os.path.join(dest, n + '.webp'); im.save(p, quality=q, method=6); print(n, os.path.getsize(p) // 1024, 'KB')

def lamina(im, n, color, x, tam, y=0):
    f = fondo(color); c = im.resize((tam, tam), Image.LANCZOS)
    m = Image.new('L', (tam, tam), 255); izq = degrade(tam, 0, 300).resize((tam, tam)); der = izq.transpose(Image.FLIP_LEFT_RIGHT) if x + tam < W else m
    f.paste(c, (x, y), ImageChops.multiply(izq, der)); guardar(lado_oscuro(f), n)
lamina(hat, 'portada-magia', '#ffd9a8', 760, 1160, -60)
lamina(ret, 'portada-secretos', '#ffd9a8', 760, 1160, -40)
for n, color in (('farandula', '#ff9a8a'), ('deportes', '#d8e0a0'), ('historia', '#e8b8c8'), ('universal', '#a8c4ff')):
    p = os.path.join(tmp, n + '.png')
    if not os.path.exists(p): continue
    e = calido(Image.open(p)); f = fondo(color).convert('RGBA'); a = e.getchannel('A'); e.putalpha(ImageChops.multiply(a, degrade(1500, 0, 420).resize((1500, 1080))))
    f.alpha_composite(e, (W - 1500 + 90 - 90, 0)); guardar(lado_oscuro(f.convert('RGB')), 'portada-' + n)
p = os.path.join(tmp, 'artefacto.png')
if os.path.exists(p):
    e = calido(Image.open(p)); f = fondo('#ffe0b8').crop((360, 0, 1440, 1080)).resize((1200, 1200)).convert('RGBA'); f.alpha_composite(e); guardar(f.convert('RGB').resize((1000, 1000), Image.LANCZOS), 'artefacto', 88)
