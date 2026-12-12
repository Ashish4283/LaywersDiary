"""
Round-11 check and screenshots: giving a capture to anyone to photograph (shown by name only). On a phone: Leon Hartley's own
list (only his jobs), the job card with the brief and due date, a photograph sent with the compass taken as the camera
was opened, then the lawyer's side (the list with who has each capture, and the assign card). Desktop: Leon's
menu. It adds a photograph to the seeded job, so reset the demo afterwards if that matters.
Run:  python tools/screens-r11.py [https://law.creative4ai.com]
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
        await b.cmd('Browser.grantPermissions', {'permissions': ['geolocation'], 'origin': sc.BASE})
        await b.cmd('Emulation.setGeolocationOverride', {'latitude': 21.22975, 'longitude': 81.67415, 'accuracy': 8})
        await b.cmd('Page.navigate', {'url': sc.BASE}); await b.ready('.login, .view')
        await b.signin('detective')
        await b.go('#/detective', '.spot-page'); await b.shot('r11-01-detective-list', full=False)
        await b.go('#/cases', '.view')
        print('detective sent from #/cases to:', await b.js('location.hash'))
        sets = (await b.api('GET', '/api/spots'))['sets']
        job = [s for s in sets if s['mine']][0]
        await b.go(f"#/detective/{job['id']}", '#job:not([hidden])'); await b.shot('r11-02-job-card', full=False)
        # the compass as the camera is opened (heading 92), then the photo comes back from the camera
        await b.js("window.dispatchEvent(Object.assign(new Event('deviceorientationabsolute'), { absolute: true, alpha: 268 }))")
        await b.cmd('Page.setInterceptFileChooserDialog', {'enabled': True})
        await b.js("document.querySelector('#pick-cam').closest('label').click()")
        os.utime(PHOTO)
        root = (await b.cmd('DOM.getDocument'))['root']['nodeId']
        node = (await b.cmd('DOM.querySelector', {'nodeId': root, 'selector': '#pick-cam'}))['nodeId']
        await b.cmd('DOM.setFileInputFiles', {'nodeId': node, 'files': [str(PHOTO.resolve())]})
        await b.ready('#f-notes', 30)
        await b.js("(() => { const f = document.querySelector('#f-notes'); f.caption.value = 'Eastern wall from the road, house number 27 on the gate'; })()")
        await b.js("document.querySelector('#f-notes').requestSubmit()")
        await b.ready('#photos .ph-details', 20)
        await b.js("(() => { const d = document.querySelector('.ph-details'); d.open = true; d.scrollIntoView({ block: 'start' }); })()")
        await b.shot('r11-03-photo-details', full=False)
        m = (await b.api('GET', f"/api/spots/{job['id']}"))['photos'][-1]['meta']
        print('aim:', m.get('aim'), '| model:', m.get('model'), '| device:', m.get('device'))
        await b.signin('junior')
        await b.go('#/detective', '.spot-page'); await b.shot('r11-04-lawyer-list', full=False)
        await b.go(f"#/detective/{job['id']}", '#f-assign')
        await b.js("document.querySelector('#job').scrollIntoView({ block: 'start' })")
        await b.shot('r11-05-assign-card', full=False)
        print('assign to:', await b.js("[...document.querySelectorAll('#f-assign optgroup')].map(g => g.label + ': ' + [...g.children].map(o => o.textContent).join(', ')).join(' | ')"))
        await b.js("(() => { const s = document.querySelector('#f-assign select'); s.value = 'new'; s.dispatchEvent(new Event('change')); document.querySelector('#job').scrollIntoView({ block: 'start' }); })()")
        await b.shot('r11-07-assign-someone-new', full=False)
        await b.device(sc.DESKTOP)
        await b.signin('detective')
        await b.go('#/detective', '.spot-page'); await b.shot('r11-06-detective-desktop', full=False)
        print('script errors:', b.errors or 'none')


if __name__ == '__main__':
    asyncio.run(main())
