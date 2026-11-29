# Bakes the record covers from stills photographed in the game itself (tools/stills/NN.png, saved by the dev
# server's /__still endpoint): a two-colour print (shadows, highlights) like the 1950s jazz sleeves, film grain and a
# soft vignette.   python tools/bake-covers.py   ->   public/covers/NN.jpg
from PIL import Image, ImageOps, ImageFilter, ImageChops
import random, os

TONES = {  # shadows, highlights
  '01': ('#0b0806', '#e9c98a'), '02': ('#140c07', '#f1e3c8'), '03': ('#071426', '#ffb27a'), '04': ('#050b1f', '#c9dcff'),
  '05': ('#020a0a', '#9dffd8'), '06': ('#02040c', '#9cc8ff'), '07': ('#12041a', '#ff9ad0'), '08': ('#050302', '#ffb35c'),
  '09': ('#1a0206', '#ffd38a'), '10': ('#0a0101', '#ff6a4a'), '11': ('#120904', '#fff0cf'), '12': ('#05080e', '#b8c8de'),
  '13': ('#000000', '#f4f1ea'), '14': ('#030302', '#e8dcc2'),
}
os.makedirs('public/covers', exist_ok=True)
for no, (lo, hi) in TONES.items():
  src = Image.open(f'tools/stills/{no}.png').convert('RGB').resize((900, 900), Image.LANCZOS)
  g = ImageOps.autocontrast(ImageOps.grayscale(src), cutoff=1)
  img = ImageOps.colorize(g, black=lo, white=hi, mid=None)
  # film grain
  rnd = random.Random(int(no))
  noise = Image.effect_noise((900, 900), 28).filter(ImageFilter.GaussianBlur(.6))
  img = Image.blend(img, ImageChops.overlay(img, Image.merge('RGB', (noise, noise, noise))), .35)
  # vignette
  v = Image.radial_gradient('L').resize((900, 900)).point(lambda x: 255 - int(x * .55))
  img = Image.composite(img, Image.new('RGB', (900, 900), lo), v)
  img.save(f'public/covers/{no}.jpg', quality=86, optimize=True)
  print(no, os.path.getsize(f'public/covers/{no}.jpg') // 1024, 'KB')
