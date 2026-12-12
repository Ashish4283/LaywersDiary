"""
Round-8 screenshots: spot photographs. A visit is started for Claire Whitmore's house, two photographs are made in the
browser, fingerprinted there (SHA-256) and sent the way the camera sends them, one with a Hindi caption; then the
report is made. Shots: the visits page with the court steps, the visit with its photos and checklist, the report's
pages, the photographer's affidavit in Hindi, and the phone layout.
Run:  python tools/screens-r8.py [https://law.creative4ai.com]
"""
import asyncio, base64, importlib.util
from pathlib import Path

import fitz

spec = importlib.util.spec_from_file_location('screens', Path(__file__).with_name('screens.py'))
sc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sc)
OUT = sc.OUT

# draw a "photo" of a house, hash it in the browser and send it exactly as the app's camera does
SHOOT = r"""(async (setId, label, colour, lat, lng, heading, caption) => {
  const c = document.createElement('canvas'); c.width = 1600; c.height = 1200;
  const g = c.getContext('2d');
  g.fillStyle = '#c8d7e6'; g.fillRect(0, 0, 1600, 1200);
  g.fillStyle = '#7b8f5a'; g.fillRect(0, 900, 1600, 300);
  g.fillStyle = colour; g.fillRect(380, 380, 840, 560);
  g.fillStyle = '#783c32'; g.beginPath(); g.moveTo(320, 390); g.lineTo(800, 150); g.lineTo(1280, 390); g.fill();
  g.fillStyle = '#4f3228'; g.fillRect(730, 640, 140, 300);
  g.fillStyle = '#ffffff'; g.fillRect(950, 470, 170, 90); g.fillStyle = '#1b1b1b'; g.font = 'bold 54px Arial'; g.fillText('27', 995, 535);
  g.font = 'bold 60px Arial'; g.fillText(label, 420, 1100);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.9));
  const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const fd = new FormData(); fd.append('photo', blob, 'photo.jpg');
  fd.append('meta', JSON.stringify({ sha, at: new Date().toISOString(), lat, lng, acc: 6, heading, how: 'camera', device: 'Pixel 8, Android 15, Chrome 138', caption, pos_age: 2 }));
  return fetch(`/api/spots/${setId}/photos`, { method: 'POST', headers: { 'X-Diary': '1' }, body: fd }).then((r) => r.json());
})"""


async def overflow(b, name):
    w = await b.js('[document.documentElement.scrollWidth, innerWidth]')
    if w[0] > w[1] + 1:
        print(f'  !! {name}: page {w[0]}px wider than {w[1]}px')


async def main():
    async with sc.Browser() as b:
        await b.device(sc.DESKTOP)
        await b.cmd('Page.navigate', {'url': sc.BASE}); await b.ready('.login, .view')
        await b.signin('senior')
        await b.api('POST', '/api/demo/reset')
        await b.signin('junior')
        ids = await b.js("fetch('/api/cases?status=all').then(r => r.json()).then(j => Object.fromEntries(j.cases.map(c => [c.case_no, c.id])))")
        cs = ids['CS 412/2026']
        sid = (await b.api('POST', f'/api/cases/{cs}/spots', {
            'title': 'House No. 27, Maple Avenue - front and eastern wall', 'address': 'House No. 27, Maple Avenue, Avanti Vihar, Raipur (C.G.)',
            'lat': 21.23944, 'lng': 81.65131, 'acc': 5, 'how': 'here', 'present': 'Claire Whitmore (plaintiff), Frank Doyle (clerk)',
            'purpose': "To show the wall the defendant society built along the eastern side of the plaintiff's house"}))['id']
        print('photo 1', await b.js(f"{SHOOT}({sid}, 'FRONT VIEW FROM THE ROAD', '#a9785a', 21.23961, 81.65129, 182, 'Front of the house from Maple Avenue, facing south; house number 27 visible')"))
        print('photo 2', await b.js(f"{SHOOT}({sid}, 'EASTERN WALL', '#9c8f7a', 21.23946, 81.65158, 268, 'पूर्वी ओर बनाई गई नई दीवार, पश्चिम की ओर मुख करके')"))
        await b.go(f'#/spot/{cs}', '.spot-page'); await b.shot('r8-01-visits')
        await b.go(f'#/spot/{cs}/{sid}', '.spot-steps'); await b.shot('r8-02-visit', full=False)
        await b.js("document.querySelector('[data-act=report]').click()")
        await b.ready('.spot-steps li.done [href*=\"/api/documents/\"]', 40)
        await b.js("document.querySelector('.spot-steps').scrollIntoView({ block: 'start' })")
        await b.shot('r8-03-steps', full=False)
        set_ = await b.js(f"fetch('/api/spots/{sid}').then(r => r.json())")
        rep = set_['report']['id']
        pdf = await b.js(f"fetch('/api/documents/{rep}').then(r => r.arrayBuffer()).then(a => {{ let s = ''; const u = new Uint8Array(a); for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }})")
        (OUT / 'r8-report.pdf').write_bytes(base64.b64decode(pdf))
        d = fitz.open(OUT / 'r8-report.pdf')
        for i in range(d.page_count):
            d[i].get_pixmap(dpi=66).save(OUT / f'r8-report-{i + 1}.png')
        print('report pages', d.page_count)
        await b.js("document.querySelector('[data-act=affidavit]').click()")
        await b.ready('#paper')
        await b.js("(() => { const h = [...document.querySelectorAll('[data-dlang]')].find((x) => x.dataset.dlang === 'hi'); if (h) h.click(); })()")
        await asyncio.sleep(1)
        await b.js("document.querySelector('#paper').scrollIntoView({ block: 'start' })")
        await b.shot('r8-04-affidavit-hi', full=False)
        await b.device(sc.PHONE)
        await b.go(f'#/spot/{cs}/{sid}', '.spot-steps'); await overflow(b, 'visit-phone'); await b.shot('r8-05-visit-phone', full=False)
        await b.js("document.querySelector('#photos').scrollIntoView({ block: 'start' })"); await b.shot('r8-06-photos-phone', full=False)
        await b.device(sc.DESKTOP)
        await b.go(f'#/docs/{cs}', '.docs-page'); await b.shot('r8-07-index')
        print('script errors:', b.errors or 'none')


if __name__ == '__main__':
    asyncio.run(main())
