"""
Render the app icons (PNG) for The Lawyer's Diary from public/icons/icon.svg.

  icon-192.png, icon-512.png    regular app icon (rounded square)
  maskable-512.png              Android adaptive icon: full-bleed, artwork inside the safe zone
  apple-touch-icon.png (180)    iOS home screen: full-bleed square, iOS rounds the corners
  badge-96.png                  monochrome glyph for the Android status bar
  favicon-32.png

Needs Google Chrome and Pillow.   Run:  python tools/make-icons.py
"""
import base64, subprocess, tempfile
from pathlib import Path
from PIL import Image

ICONS = Path(__file__).resolve().parent.parent / 'public' / 'icons'
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
SIZE = 512

icon = (ICONS / 'icon.svg').read_text(encoding='utf-8')
art = icon.split('>', 1)[1].rsplit('</svg>', 1)[0]          # the drawing inside the <svg> element
svg = lambda body: f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">{body}</svg>'
fit = lambda scale: f'<g transform="translate(32 32) scale({scale}) translate(-32 -32)">{art}</g>'

SOURCES = {
    'icon': icon,
    'maskable': svg(f'<rect width="64" height="64" fill="#14254a"/>{fit(.74)}'),
    'apple': svg(f'<rect width="64" height="64" fill="#14254a"/>{fit(.9)}'),
    'badge': svg('<rect x="12" y="13" width="40" height="41" rx="6" fill="none" stroke="#fff" stroke-width="5"/>'
                 '<path d="M22 8v9M42 8v9" stroke="#fff" stroke-width="5" stroke-linecap="round"/>'
                 '<path d="M22 36l7 7 13-14" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>'),
}


def render(name, text):
    tmp = Path(tempfile.mkdtemp(prefix='ld-icon-'))
    page = tmp / 'page.html'
    uri = 'data:image/svg+xml;base64,' + base64.b64encode(text.encode()).decode()
    page.write_text(f'<html><body style="margin:0;background:transparent"><img src="{uri}" width="{SIZE}" height="{SIZE}" style="display:block"></body></html>')
    out = tmp / f'{name}.png'
    subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--default-background-color=00000000',
                    f'--window-size={SIZE},{SIZE}', f'--user-data-dir={tmp / "profile"}', f'--screenshot={out}', page.as_uri()],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=60)
    return Image.open(out).convert('RGBA').crop((0, 0, SIZE, SIZE))


def save(im, size, name):
    im.resize((size, size), Image.LANCZOS).save(ICONS / name, optimize=True)
    print(f'wrote {name} ({size}px)')


big = {k: render(k, v) for k, v in SOURCES.items()}
save(big['icon'], 512, 'icon-512.png')
save(big['icon'], 192, 'icon-192.png')
save(big['icon'], 32, 'favicon-32.png')
save(big['maskable'], 512, 'maskable-512.png')
save(big['apple'], 180, 'apple-touch-icon.png')
save(big['badge'], 96, 'badge-96.png')
