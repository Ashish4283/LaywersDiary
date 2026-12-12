"""
Round-5 screenshots: the drafting desk (subject picker), the narrator panel, the document index with a scanned
document, the scanner, CrPC -> BNSS. Also downloads the scanned PDF and renders its first and last page.
Run:  python tools/screens-r5.py [https://law.creative4ai.com]
"""
import asyncio, base64, importlib.util, json
from pathlib import Path

import fitz

spec = importlib.util.spec_from_file_location('screens', Path(__file__).with_name('screens.py'))
sc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sc)
OUT = sc.OUT

# a sample page of a (fictional) agreement, drawn in the browser
SAMPLE = r"""(async () => {
  const c = document.createElement('canvas'); c.width = 1654; c.height = 2339;
  const g = c.getContext('2d'); g.fillStyle = '#f4efe2'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#1b1b1b'; g.textAlign = 'center'; g.font = 'bold 54px Times New Roman'; g.fillText('AGREEMENT TO SELL', 827, 220);
  g.textAlign = 'left'; g.font = '38px Times New Roman';
  const lines = ['This agreement is made at Raipur on 5 March 2024 between Claire Whitmore,',
    'W/o Robert Whitmore, resident of House No. 27, Maple Avenue, Avanti Vihar,', 'Raipur (the Seller) and Maplestone Infra Developers Pvt Ltd (the Buyer).', '',
    '1. The Seller agrees to sell the plot No. 14, Avanti Vihar, Raipur measuring', '   2400 square feet for a total price of Rs 48,00,000.', '',
    '2. The Buyer has paid Rs 5,00,000 as earnest money on this day by cheque', '   No. 004512 drawn on State Bank of India, Pandri branch.', '',
    '3. The sale deed shall be executed within 90 days of this agreement.', '', '', 'Seller: Claire Whitmore                      Buyer: for Maplestone Infra',
    '', 'Witnesses: 1. Daniel Price      2. Laura Benson'];
  lines.forEach((l, i) => g.fillText(l, 150, 360 + i * 64));
  const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.9));
  const fd = new FormData(); fd.append('pages', b, 'page-1.jpg'); fd.append('title', 'Agreement to sell dated 5 March 2024'); fd.append('folder', 'evidence');
  fd.append('doc_date', '2024-03-05'); fd.append('lang', 'eng'); fd.append('shared', '1');
  fd.append('meta', JSON.stringify({ device: 'Pixel 8, Android 15, Chrome 138', pages: [{ at: new Date().toISOString(), lat: 21.23944, lng: 81.65131, acc: 9 }] }));
  const r = await fetch('/api/cases/__CASE__/scans', { method: 'POST', headers: { 'X-Diary': '1' }, body: fd }).then((x) => x.json());
  for (let k = 0; k < 60; k++) { await new Promise((ok) => setTimeout(ok, 2000)); const s = await fetch('/api/documents/' + r.id + '/status').then((x) => x.json()); if (s.status !== 'processing') return { id: r.id, status: s.status }; }
  return { id: r.id, status: 'timeout' };
})()"""


async def overflow(b, name):
    w = await b.js('[document.documentElement.scrollWidth, innerWidth]')
    if w[0] > w[1] + 1:
        print(f'  !! {name}: page {w[0]}px wider than {w[1]}px')


async def main():
    async with sc.Browser() as b:
        await b.device(sc.DESKTOP)
        await b.cmd('Page.navigate', {'url': sc.BASE}); await b.ready('.login, .view')
        await b.signin('junior')
        ids = await b.js("fetch('/api/cases?status=all').then(r => r.json()).then(j => Object.fromEntries(j.cases.map(c => [c.case_no, c.id])))")
        cs = ids['CS 245/2025']
        await b.js("localStorage.setItem('ld-subject', 'all')")
        await b.go('#/drafts', '.desk'); await b.shot('r5-01-desk-all', full=False)
        await b.js("localStorage.setItem('ld-subject', 'criminal')")
        await b.go('#/drafts', '.desk')
        await b.js("(() => { const f = document.querySelector('#ipc-form'); f.from.value = 'CrPC'; f.n.value = '439'; f.requestSubmit(); })()")
        await b.ready('#ipc-out .ipc-card, #ipc-out p')
        await b.js("(() => { const i = document.querySelector('#cpc-q'); i.value = 'anticipatory bail'; i.dispatchEvent(new Event('input')); })()")
        await b.ready('.cpc-hits'); await b.shot('r5-02-desk-criminal')
        await b.js("localStorage.setItem('ld-subject', 'cheque')")
        await b.go('#/drafts', '.desk'); await b.shot('r5-03-desk-cheque', full=False)
        # narrator panel (speech itself cannot run headless: the panel is shown as it looks while listening)
        await b.go(f"#/draft/new?t=secondary_evidence&p=bsa:s-60&c={cs}", '#paper')
        await b.js("(() => { document.querySelector('#narr').hidden = false; document.querySelector('#narr-target').textContent = 'writing into: How it was executed and what happened to it'; document.querySelector('#narr-live').textContent = 'the original agreement was kept in the office almirah and could not be found after the office was shifted in June'; document.querySelector('#ed-narrate').classList.add('on'); })()")
        await b.shot('r5-04-narrator', full=False)
        # a scanned document, then the index
        res = await b.js(SAMPLE.replace('__CASE__', str(cs)))
        print('scan', res)
        await b.go(f'#/docs/{cs}', '.docs-page'); await b.shot('r5-05-doc-index')
        await b.js("(() => { const i = document.querySelector('#docs-q'); i.value = 'earnest money'; i.dispatchEvent(new Event('input')); })()")
        await b.ready('.doc-hits, #docs-hits p'); await b.shot('r5-06-doc-search', full=False)
        pdf = await b.js(f"fetch('/api/documents/{res['id']}').then(r => r.arrayBuffer()).then(a => {{ let s = ''; const u = new Uint8Array(a); for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }})")
        (OUT / 'r5-scan.pdf').write_bytes(base64.b64decode(pdf))
        d = fitz.open(OUT / 'r5-scan.pdf')
        d[0].get_pixmap(dpi=60).save(OUT / 'r5-07-pdf-page1.png'); d[d.page_count - 1].get_pixmap(dpi=70).save(OUT / 'r5-08-pdf-record.png')
        print('pdf pages', d.page_count, '| text found on page 1:', 'earnest money' in d[0].get_text().lower())
        await b.go(f"#/draft/new?t=list_of_documents&p=o-7-r-14&c={cs}", '#paper'); await b.shot('r5-09-list-of-documents', full=False)
        await b.go(f'#/scan/{cs}', '.scan')
        await b.shot('r5-10-scanner', full=False)
        await b.device(sc.PHONE)
        await b.go('#/drafts', '.desk'); await overflow(b, 'desk-phone'); await b.shot('r5-11-desk-phone')
        await b.go(f'#/docs/{cs}', '.docs-page'); await overflow(b, 'index-phone'); await b.shot('r5-12-index-phone')
        await b.go(f'#/scan/{cs}', '.scan'); await overflow(b, 'scan-phone'); await b.shot('r5-13-scan-phone', full=False)
        await b.device(sc.DESKTOP)
        await b.signin('junior', 'hi')
        await b.go('#/drafts', '.desk'); await b.shot('r5-14-desk-hindi', full=False)
        await b.signin('junior', 'en')
        print('script errors:', b.errors or 'none')


if __name__ == '__main__':
    asyncio.run(main())
