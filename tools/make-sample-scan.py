"""
Rebuild the demo's seeded scan (server/data/sample-scan.pdf + .json): the fictional agreement to sell is drawn in
the browser, scanned through the live app, and the PDF it makes is saved with its photo fingerprint and time.
Run:  python tools/make-sample-scan.py [https://law.creative4ai.com]   then redeploy and reset the demo.
"""
import asyncio, base64, importlib.util, json
from pathlib import Path

import fitz

DATA = Path(__file__).resolve().parent.parent / 'server' / 'data'


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(file))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


sc = load('screens', 'screens.py')
r5 = load('screens_r5', 'screens-r5.py')


async def main():
    async with sc.Browser() as b:
        await b.device(sc.DESKTOP)
        await b.cmd('Page.navigate', {'url': sc.BASE}); await b.ready('.login, .view')
        await b.signin('junior')
        ids = await b.js("fetch('/api/cases?status=all').then(r => r.json()).then(j => Object.fromEntries(j.cases.map(c => [c.case_no, c.id])))")
        cs = ids['CS 245/2025']
        res = await b.js(r5.SAMPLE.replace('__CASE__', str(cs)))
        assert res['status'] == 'ready', res
        pdf = await b.js(f"fetch('/api/documents/{res['id']}').then(r => r.arrayBuffer()).then(a => {{ let s = ''; const u = new Uint8Array(a); for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }})")
        idx = await b.js(f"fetch('/api/cases/{cs}/index').then(r => r.json())")
        d = [x for x in idx['documents'] if x['id'] == res['id']][0]
        page = d['meta']['pages'][0]
        (DATA / 'sample-scan.pdf').write_bytes(base64.b64decode(pdf))
        text = fitz.open(DATA / 'sample-scan.pdf')[0].get_text()       # the recognised text layer of the scanned page
        text = text[:text.find('CS 245/2025  |')].strip() if 'CS 245/2025  |' in text else text.strip()
        with open(DATA / 'sample-scan.json', 'w', encoding='utf-8', newline='') as f:
            json.dump({'sha': page['sha'], 'at': page['at'], 'lat': page.get('lat'), 'lng': page.get('lng'), 'text': text}, f, ensure_ascii=False)
        print('saved', d['size'], 'bytes, photo sha', page['sha'][:16], 'at', page['at'])
        await b.signin('senior')
        await b.api('POST', '/api/demo/reset')


if __name__ == '__main__':
    asyncio.run(main())
