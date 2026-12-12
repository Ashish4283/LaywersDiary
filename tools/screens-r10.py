"""
Round-10 check and screenshots: Detective (independent captures) and notes on each photograph. On a phone-sized touch
screen: the Detective page and its form (no case / my case / reference), a capture with only a reference, a photo "just
taken" coming back (the notes sheet opens by itself), the notes saved, every recorded detail, and the "link to a case" card.
Run:  python tools/screens-r10.py [https://law.creative4ai.com]
"""
import asyncio, importlib.util, os
from pathlib import Path

spec = importlib.util.spec_from_file_location('screens', Path(__file__).with_name('screens.py'))
sc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sc)
PHOTO = Path(__file__).with_name('fixtures') / 'spot-house.jpg'


async def main():
    async with sc.Browser() as b:
        await b.device(sc.PHONE)
        await b.cmd('Page.navigate', {'url': sc.BASE}); await b.ready('.login, .view')
        await b.signin('senior')
        await b.api('POST', '/api/demo/reset')
        await b.signin('junior')
        await b.go('#/detective', '.spot-page'); await b.shot('r10-01-detective-phone', full=False)
        await b.js("(() => { const f = document.querySelector('#f-spot'); f.title.value = 'Plot near the canal, Telibandha'; const r = f.querySelector('[name=cmode][value=ref]'); r.checked = true; r.dispatchEvent(new Event('change')); f.ref_no.value = 'FIR No. 412/2026, PS Civil Lines'; document.querySelector('#loc-text').value = 'https://www.google.com/maps/@21.2501,81.6302,18z'; document.querySelector('#loc-use').click(); })()")
        await b.js("document.querySelector('.det-case').scrollIntoView({ block: 'start' })")
        await b.shot('r10-02-new-capture-form', full=False)
        await b.js("document.querySelector('#f-spot').requestSubmit()")
        await b.ready('.spot-steps', 20)
        print('url:', await b.js('location.hash'))
        os.utime(PHOTO)
        root = (await b.cmd('DOM.getDocument'))['root']['nodeId']
        node = (await b.cmd('DOM.querySelector', {'nodeId': root, 'selector': '#pick-cam'}))['nodeId']
        await b.cmd('DOM.setFileInputFiles', {'nodeId': node, 'files': [str(PHOTO.resolve())]})
        await b.ready('#f-notes', 30)
        await b.js("(() => { const f = document.querySelector('#f-notes'); f.caption.value = 'Wall built across the canal-side path, facing east'; f.notes.value = 'The wall is about 2 m high and blocks the old 3 m wide path to the canal.\\nThe neighbour, Mr Harvey Mills, said it was built last week.'; })()")
        await b.shot('r10-03-notes-sheet', full=False)
        await b.js("document.querySelector('#f-notes').requestSubmit()")
        await b.ready('#photos .ph-notes', 20)
        await b.js("(() => { const d = document.querySelector('.ph-details'); d.open = true; document.querySelector('#photos').scrollIntoView({ block: 'start' }); })()")
        await b.shot('r10-04-photo-details', full=False)
        await b.js("document.querySelector('#link').scrollIntoView({ block: 'start' })")
        await b.shot('r10-05-link-card', full=False)
        sid = (await b.js('location.hash')).split('/')[-1]
        r = await b.js(f"fetch('/api/spots/{sid}').then(r => r.json())")
        m = r['photos'][0]['meta']
        print('independent:', r['set']['case_id'] is None, '| ref:', r['set']['ref_no'], '| notes by:', m.get('notes_by'),
              '| sha1/md5:', bool(m.get('sha1')), bool(m.get('md5')), '| tz:', m.get('tz'), '| app:', m.get('app'), '| file:', (m.get('file') or {}).get('name'),
              '| exif tags:', len((m.get('exif') or {}).get('all') or []))
        await b.device(sc.DESKTOP)
        await b.go('#/detective', '.spot-page'); await b.shot('r10-06-detective-desktop')
        print('script errors:', b.errors or 'none')


if __name__ == '__main__':
    asyncio.run(main())
