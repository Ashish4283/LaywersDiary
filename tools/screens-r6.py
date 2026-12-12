"""
Round-6 screenshots: the paper book (choose, make, the PDF it makes), exhibit stamps, automatic page edges in the
scanner (a tilted photo of a page fed through "Choose photos"), the corner editor, and the narrator's private engine.
Run:  python tools/screens-r6.py [https://law.creative4ai.com]
"""
import asyncio, base64, importlib.util, io, os
from pathlib import Path

import fitz
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

spec = importlib.util.spec_from_file_location('screens', Path(__file__).with_name('screens.py'))
sc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sc)
OUT = sc.OUT

# a second (fictional) paper for the case: the receipt for the earnest money, drawn in the browser and scanned
RECEIPT = r"""(async () => {
  const c = document.createElement('canvas'); c.width = 1654; c.height = 2339;
  const g = c.getContext('2d'); g.fillStyle = '#f7f3e8'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#1b1b1b'; g.textAlign = 'center'; g.font = 'bold 54px Times New Roman'; g.fillText('RECEIPT', 827, 240);
  g.textAlign = 'left'; g.font = '38px Times New Roman';
  const lines = ['Received from Maplestone Infra Developers Pvt Ltd a sum of Rs 5,00,000', '(Rupees five lakh only) by cheque No. 004512 drawn on State Bank of India,',
    'Pandri branch, as earnest money under the agreement to sell dated', '5 March 2024 for plot No. 14, Avanti Vihar, Raipur.', '', '', 'Raipur, 5 March 2024',
    '', '', '                                                         Claire Whitmore (Seller)'];
  lines.forEach((l, i) => g.fillText(l, 150, 380 + i * 64));
  const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.9));
  const fd = new FormData(); fd.append('pages', b, 'page-1.jpg'); fd.append('title', 'Receipt for earnest money dated 5 March 2024'); fd.append('folder', 'evidence');
  fd.append('doc_date', '2024-03-05'); fd.append('lang', 'eng'); fd.append('shared', '1');
  fd.append('meta', JSON.stringify({ device: 'Pixel 8, Android 15, Chrome 138', pages: [{ at: new Date().toISOString(), lat: 21.23944, lng: 81.65131, acc: 9 }] }));
  const r = await fetch('/api/cases/__CASE__/scans', { method: 'POST', headers: { 'X-Diary': '1' }, body: fd }).then((x) => x.json());
  for (let k = 0; k < 60; k++) { await new Promise((ok) => setTimeout(ok, 2000)); const s = await fetch('/api/documents/' + r.id + '/status').then((x) => x.json()); if (s.status !== 'processing') return { id: r.id, status: s.status }; }
  return { id: r.id, status: 'timeout' };
})()"""


def tilted_photo(src_pdf, out):
    """The first page of a PDF, as if photographed at an angle on a dark desk."""
    pix = fitz.open(src_pdf)[0].get_pixmap(dpi=110)
    page = Image.open(io.BytesIO(pix.tobytes('png'))).convert('RGB')
    W, H = 1800, 2400
    desk = Image.new('RGB', (W, H), (58, 46, 38))
    noise = Image.effect_noise((W, H), 18).convert('L')
    desk = Image.composite(desk, Image.new('RGB', (W, H), (74, 60, 50)), noise)
    dst = [(250, 300), (1560, 210), (1660, 2150), (150, 2240)]           # where the page's corners land in the photo
    pw, ph = page.size
    src = [(0, 0), (pw, 0), (pw, ph), (0, ph)]
    # coefficients mapping photo -> page (what Image.transform wants)
    A, B = [], []
    for (x, y), (u, v) in zip(dst, src):
        A += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]
        B += [u, v]
    coef = np.linalg.solve(np.array(A, float), np.array(B, float))
    warped = page.transform((W, H), Image.PERSPECTIVE, tuple(coef), Image.BICUBIC, fillcolor=None)
    mask = Image.new('L', (W, H), 0)
    ImageDraw.Draw(mask).polygon(dst, fill=255)
    shade = Image.linear_gradient('L').resize((W, H)).point(lambda p: 255 - p // 6)   # a little uneven light
    warped = Image.composite(warped, Image.new('RGB', (W, H)), shade)
    desk.paste(warped, (0, 0), mask.filter(ImageFilter.GaussianBlur(1.2)))
    desk.save(out, quality=88)


async def overflow(b, name):
    w = await b.js('[document.documentElement.scrollWidth, innerWidth]')
    if w[0] > w[1] + 1:
        print(f'  !! {name}: page {w[0]}px wider than {w[1]}px')


async def pdf_of(b, url, name):
    data = await b.js(f"fetch('{url}').then(r => r.arrayBuffer()).then(a => {{ let s = ''; const u = new Uint8Array(a); for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }})")
    p = OUT / name
    p.write_bytes(base64.b64decode(data))
    return fitz.open(p)


async def main():
    photo = OUT / 'r6-tilted-photo.jpg'
    tilted_photo(OUT / 'r5-scan.pdf', photo)
    async with sc.Browser() as b:
        await b.device(sc.DESKTOP)
        await b.cmd('Page.navigate', {'url': sc.BASE}); await b.ready('.login, .view')
        await b.signin('senior')
        await b.api('POST', '/api/demo/reset')
        await b.signin('junior')
        ids = await b.js("fetch('/api/cases?status=all').then(r => r.json()).then(j => Object.fromEntries(j.cases.map(c => [c.case_no, c.id])))")
        cs = ids['CS 245/2025']
        print('receipt', await b.js(RECEIPT.replace('__CASE__', str(cs))))
        idx = await b.js(f"fetch('/api/cases/{cs}/index').then(r => r.json())")
        marks = {'Agreement to sell': 'P-1', 'Receipt for earnest money': 'P-2'}
        for d in idx['documents']:
            for k, m in marks.items():
                if d['title'].startswith(k):
                    await b.api('PATCH', f"/api/documents/{d['id']}", {'title': d['title'], 'folder': d['folder'], 'doc_date': (d['doc_date'] or '')[:10] or None, 'exhibit': m})
        await b.go(f'#/docs/{cs}', '.docs-page'); await b.shot('r6-01-index')
        await b.js("document.querySelector('#docs-book').click()"); await b.ready('#f-book')
        await b.shot('r6-02-book-choose', full=False)
        await b.js("(() => { const f = document.querySelector('#f-book'); f.querySelectorAll('[name=d]').forEach((x) => { x.checked = true; }); f.requestSubmit(); })()")
        await b.ready('.book-done', 60); await b.shot('r6-03-book-made', full=False)
        idx = await b.js(f"fetch('/api/cases/{cs}/index').then(r => r.json())")
        book = [d for d in idx['documents'] if d['source'] == 'bundle'][-1]
        d = await pdf_of(b, f"/api/documents/{book['id']}", 'r6-book.pdf')
        print('paper book pages', d.page_count, '| index rows', len(book['meta']['bundle']), '| outline', [x[1] for x in d.get_toc()])
        d[0].get_pixmap(dpi=70).save(OUT / 'r6-04-book-index.png')
        d[1].get_pixmap(dpi=70).save(OUT / 'r6-05-book-page.png')
        agr = [x for x in idx['documents'] if x['exhibit'] == 'P-1'][0]
        s = await pdf_of(b, f"/api/documents/{agr['id']}/stamped", 'r6-stamped.pdf')
        s[0].get_pixmap(dpi=70).save(OUT / 'r6-06-stamped.png')
        await b.go(f'#/docs/{cs}', '.docs-page'); await b.shot('r6-07-index-with-book')
        # the scanner (phone only): a tilted photo as if just taken with the phone's camera; the page is found and straightened
        await b.device(sc.PHONE)
        await b.go(f'#/scan/{cs}', '.scan')
        os.utime(photo)                                       # "taken just now", as the camera's file would be
        root = (await b.cmd('DOM.getDocument'))['root']['nodeId']
        node = (await b.cmd('DOM.querySelector', {'nodeId': root, 'selector': '#pick-cam'}))['nodeId']
        await b.cmd('DOM.setFileInputFiles', {'nodeId': node, 'files': [str(photo.resolve())]})
        await b.ready('#thumbs .thumb', 30)
        print('edge note:', repr(await b.js("document.querySelector('#edge-note').textContent")))
        await b.shot('r6-08-scanner-straightened', full=False)
        await b.js("document.querySelector('#thumbs [data-a=edges]').click()"); await b.ready('.edge-stage canvas', 20)
        await b.shot('r6-09-corner-editor', full=False)
        await b.device(sc.DESKTOP)
        # the narrator with the private engine chosen (speech cannot run headless: shown as while listening)
        await b.go(f"#/draft/new?t=bail&p=bnss:s-480&c={ids['BA 1187/2026'] if 'BA 1187/2026' in ids else cs}", '#paper')
        await b.js("(() => { const e = document.querySelector('#narr-engine'); e.value = 'private'; e.dispatchEvent(new Event('change')); document.querySelector('#narr').hidden = false; document.querySelector('#narr-live').textContent = 'the applicant was arrested on the tenth of october'; document.querySelector('#ed-narrate').classList.add('on'); })()")
        await b.shot('r6-10-narrator-private', full=False)
        await b.js("(() => { const e = document.querySelector('#narr-engine'); e.value = 'browser'; e.dispatchEvent(new Event('change')); })()")
        await b.device(sc.PHONE)
        await b.go(f'#/docs/{cs}', '.docs-page'); await overflow(b, 'index-phone')
        await b.js("document.querySelector('#docs-book').click()"); await b.ready('#f-book'); await overflow(b, 'book-phone')
        await b.shot('r6-11-book-phone', full=False)
        await b.device(sc.DESKTOP)
        await b.signin('junior', 'hi')
        await b.go(f'#/docs/{cs}', '.docs-page')
        await b.js("document.querySelector('#docs-book').click()"); await b.ready('#f-book')
        await b.shot('r6-12-book-hindi', full=False)
        await b.signin('junior', 'en')
        await b.signin('senior')
        await b.api('POST', '/api/demo/reset')
        print('script errors:', b.errors or 'none')


if __name__ == '__main__':
    asyncio.run(main())
