"""
Round-9 check and screenshots: photographs come only from the phone's own camera. On a phone-sized touch screen the
spot page and the scanner show one camera button; a photo "just taken" is fingerprinted in the browser and sent, an
old file is refused; on a computer the button is replaced by a note to use the phone.
Run:  python tools/screens-r9.py [https://law.creative4ai.com]
"""
import asyncio, importlib.util, os, time
from pathlib import Path

spec = importlib.util.spec_from_file_location('screens', Path(__file__).with_name('screens.py'))
sc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sc)
PHOTO = Path(__file__).with_name('fixtures') / 'spot-house.jpg'


async def feed(b, selector, path):
    root = (await b.cmd('DOM.getDocument'))['root']['nodeId']
    node = (await b.cmd('DOM.querySelector', {'nodeId': root, 'selector': selector}))['nodeId']
    await b.cmd('DOM.setFileInputFiles', {'nodeId': node, 'files': [str(path.resolve())]})


async def main():
    async with sc.Browser() as b:
        await b.device(sc.PHONE)
        await b.cmd('Page.navigate', {'url': sc.BASE}); await b.ready('.login, .view')
        await b.signin('senior')
        await b.api('POST', '/api/demo/reset')
        await b.signin('junior')
        ids = await b.js("fetch('/api/cases?status=all').then(r => r.json()).then(j => Object.fromEntries(j.cases.map(c => [c.case_no, c.id])))")
        cs = ids['CS 412/2026']
        sid = (await b.api('POST', f'/api/cases/{cs}/spots', {'title': 'House No. 27, Maple Avenue - front', 'lat': 21.23944, 'lng': 81.65131, 'acc': 5, 'how': 'here'}))['id']
        await b.go(f'#/spot/{cs}/{sid}', '.spot-steps')
        print('coarse pointer:', await b.js("matchMedia('(pointer: coarse)').matches"), '| camera button:', await b.js("Boolean(document.querySelector('#pick-cam[capture=environment]'))"))
        await b.shot('r9-01-spot-phone', full=False)
        # an old file (not just taken): refused
        old = time.time() - 3600
        os.utime(PHOTO, (old, old))
        await feed(b, '#pick-cam', PHOTO)
        await asyncio.sleep(1.5)
        n_old = await b.js(f"fetch('/api/spots/{sid}').then(r => r.json()).then(j => j.photos.length)")
        print('old file -> photos on record:', n_old, '| toast:', await b.js("(document.querySelector('.toast') || {}).textContent || ''"))
        # a photo just taken: fingerprinted here, sent, checked by the server
        os.utime(PHOTO)
        await feed(b, '#pick-cam', PHOTO)
        await b.ready('#photos li[data-id]', 30)
        r = await b.js(f"fetch('/api/spots/{sid}').then(r => r.json())")
        p = r['photos'][0]
        print('fresh file -> photos:', len(r['photos']), '| how:', p['meta']['how'], '| phone sha == server sha:', p['meta']['device_sha'] == p['sha256'], '| exif:', p['meta']['exif'].get('make'), p['meta']['exif'].get('model'))
        await b.js("document.querySelector('#photos').scrollIntoView({ block: 'start' })")
        await b.shot('r9-02-spot-photo-phone', full=False)
        await b.go(f'#/scan/{cs}', '.scan'); await b.shot('r9-03-scanner-phone', full=False)
        await b.device(sc.DESKTOP)
        await b.go(f'#/spot/{cs}/{sid}', '.spot-steps')
        print('desktop -> camera button:', await b.js("Boolean(document.querySelector('#pick-cam'))"), '| note shown:', await b.js("Boolean(document.querySelector('.cam-desk'))"))
        await b.shot('r9-04-spot-desktop', full=False)
        print('script errors:', b.errors or 'none')


if __name__ == '__main__':
    asyncio.run(main())
