"""
Screenshots of the live demo in a real (headless) Chrome: every role, desktop and phone,
English and Hindi, light and dark. Saves PNGs to screens/. Resets the demo at the end.

Needs Google Chrome and the Python package `websockets`.
Run:  python tools/screens.py [https://law.creative4ai.com]
"""
import asyncio, base64, json, subprocess, sys, tempfile, time, urllib.request
from pathlib import Path

import websockets

BASE = sys.argv[1] if len(sys.argv) > 1 else 'https://law.creative4ai.com'
OUT = Path(__file__).resolve().parent.parent / 'screens'
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
DESKTOP = dict(width=1440, height=900, deviceScaleFactor=1, mobile=False)
PHONE = dict(width=390, height=844, deviceScaleFactor=2, mobile=True)


class Browser:
    def __init__(self):
        self.port = 9361
        self.proc = subprocess.Popen([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--lang=en-IN',
                                      f'--remote-debugging-port={self.port}', '--user-data-dir=' + tempfile.mkdtemp(prefix='ld-shots-'), 'about:blank'],
                                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(60):
            try:
                tabs = json.load(urllib.request.urlopen(f'http://127.0.0.1:{self.port}/json')); break
            except Exception:
                time.sleep(.25)
        self.ws_url = [t for t in tabs if t['type'] == 'page'][0]['webSocketDebuggerUrl']
        self.errors = []

    async def __aenter__(self):
        self.ws = await websockets.connect(self.ws_url, max_size=200_000_000)
        self.n = 0
        await self.cmd('Page.enable')
        await self.cmd('Runtime.enable')
        return self

    async def __aexit__(self, *a):
        await self.ws.close(); self.proc.terminate()

    async def cmd(self, method, params=None):
        self.n += 1; mid = self.n
        await self.ws.send(json.dumps({'id': mid, 'method': method, 'params': params or {}}))
        while True:
            msg = json.loads(await self.ws.recv())
            if msg.get('method') == 'Runtime.exceptionThrown':
                self.errors.append(msg['params']['exceptionDetails'].get('exception', {}).get('description', 'exception'))
            if msg.get('method') == 'Runtime.consoleAPICalled' and msg['params']['type'] == 'error':
                self.errors.append(' '.join(str(a.get('value', a.get('description', ''))) for a in msg['params']['args']))
            if msg.get('id') == mid:
                if 'error' in msg: raise RuntimeError(f"{method}: {msg['error']}")
                return msg.get('result', {})

    async def js(self, expr):
        r = await self.cmd('Runtime.evaluate', {'expression': expr, 'awaitPromise': True, 'returnByValue': True})
        if 'exceptionDetails' in r: raise RuntimeError(r['exceptionDetails'].get('exception', {}).get('description', expr))
        return r.get('result', {}).get('value')

    async def device(self, d, dark=False):
        await self.cmd('Emulation.setDeviceMetricsOverride', d)
        await self.cmd('Emulation.setTouchEmulationEnabled', {'enabled': d['mobile']})
        await self.cmd('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-color-scheme', 'value': 'dark' if dark else 'light'}]})

    async def go(self, hash_='', wait='.view, .login, .consent-page'):
        # a fresh query string forces a real page load (a hash change alone keeps the old app state)
        self.loads = getattr(self, 'loads', 0) + 1
        await self.cmd('Page.navigate', {'url': f'{BASE}/?load={self.loads}{hash_}'})
        await self.ready(wait)

    async def ready(self, sel, timeout=15):
        end = time.time() + timeout
        while time.time() < end:
            if await self.js(f"!!document.querySelector({json.dumps(sel)}) && !document.querySelector('.loading')"):
                await asyncio.sleep(.6)
                return
            await asyncio.sleep(.25)
        raise TimeoutError(sel)

    async def api(self, method, path, body=None):
        b = 'undefined' if body is None else json.dumps(json.dumps(body))
        return await self.js(f"""fetch({json.dumps(path)}, {{method: {json.dumps(method)}, headers: {{'X-Diary': '1', 'Content-Type': 'application/json'}}, body: {b}}})
                                 .then(r => r.json())""")

    async def signin(self, role, lang='en'):
        await self.api('POST', '/api/auth/logout')
        if role == 'client':
            r = await self.api('POST', '/api/auth/otp/send', {'phone': '5550100001'})
            await self.api('POST', '/api/auth/otp/verify', {'phone': '5550100001', 'code': r['demoCode']})
        else:
            await self.api('POST', '/api/auth/demo', {'as': role})
        await self.api('PATCH', '/api/me', {'lang': lang})

    async def shot(self, name, full=True):
        p = {'format': 'png'}
        if full:
            w, h = await self.js('[document.documentElement.clientWidth, Math.max(document.documentElement.scrollHeight, innerHeight)]')
            p.update(captureBeyondViewport=True, clip={'x': 0, 'y': 0, 'width': w, 'height': min(h, 6000), 'scale': 1})
        data = (await self.cmd('Page.captureScreenshot', p))['data']
        (OUT / f'{name}.png').write_bytes(base64.b64decode(data))
        print('saved', name)


async def main():
    OUT.mkdir(exist_ok=True)
    for old in OUT.glob('*.png'):
        old.unlink()
    async with Browser() as b:
        await b.device(DESKTOP)
        await b.cmd('Page.navigate', {'url': BASE}); await b.ready('.login, .view')
        await b.signin('junior')
        ids = await b.js("fetch('/api/cases?status=all').then(r => r.json()).then(j => Object.fromEntries(j.cases.map(c => [c.case_no, c.id])))")
        drafts = await b.js("fetch('/api/drafts').then(r => r.json()).then(j => j.drafts.map(d => [d.id, d.lang, d.case_no]))")
        hi_draft = next(d[0] for d in drafts if d[1] == 'hi')
        en_draft = next(d[0] for d in drafts if d[1] == 'en')

        # the Drafts page and the smart search
        await b.go('#/drafts', '.drafting'); await b.shot('r2-01-drafts-desktop', full=False)
        await b.js("(() => { const i = document.querySelector('#cpc-q'); i.value = 'stop the builder from constructing on the disputed plot'; i.dispatchEvent(new Event('input')); })()")
        await b.ready('.cpc-hits'); await asyncio.sleep(.6); await b.shot('r2-02-search-desktop', full=False)
        await b.js("(() => { const i = document.querySelector('#cpc-q'); i.value = 'इजराय'; i.dispatchEvent(new Event('input')); })()")
        await b.ready('.cpc-understood'); await asyncio.sleep(.6); await b.shot('r2-03-search-hindi-desktop', full=False)
        await b.go('#/drafts', '.drafting'); await b.shot('r2-04-drafts-full-desktop')

        # the Code itself
        await b.go('#/cpc/o-39-r-1', '.cpc-read'); await b.shot('r2-05-cpc-o39r1-desktop', full=False)
        await b.go('#/cpc/s-9', '.cpc-read')
        await b.js("document.querySelector('.state-amend').open = true"); await asyncio.sleep(.3); await b.shot('r2-06-cpc-state-amend-desktop', full=False)

        # the editor: saved Hindi injunction, saved English adjournment, a new local commission draft
        await b.go(f'#/draft/{hi_draft}', '.paper .d-head'); await b.shot('r2-07-editor-hindi-desktop', full=False)
        await b.go(f'#/draft/{en_draft}', '.paper .d-head'); await b.shot('r2-08-editor-adjournment-desktop', full=False)
        await b.js("document.querySelector('.ed-paper-wrap').scrollIntoView(); window.scrollBy(0, 700)"); await asyncio.sleep(.4)
        await b.shot('r2-09-editor-adjournment-scrolled', full=False)
        await b.go(f"#/draft/new?t=local_commission&p=o-26-r-9&c={ids['CS 412/2026']}", '.paper .d-head'); await b.shot('r2-10-editor-new-local-commission', full=False)
        # the same draft printed to PDF, as the browser would print it
        pdf = await b.cmd('Page.printToPDF', {'printBackground': False, 'preferCSSPageSize': True})
        (OUT / 'r2-local-commission.pdf').write_bytes(base64.b64decode(pdf['data']))
        await b.go(f"#/case/{ids['CS 412/2026']}", '.case-drafts'); await b.js("document.querySelector('.case-drafts').scrollIntoView({block: 'center'})")
        await asyncio.sleep(.4); await b.shot('r2-11-case-drafts-card', full=False)

        # phone
        await b.device(PHONE)
        await b.go('#/drafts', '.drafting')
        await b.js("(() => { const i = document.querySelector('#cpc-q'); i.value = 'legal heirs of the defendant'; i.dispatchEvent(new Event('input')); })()")
        await b.ready('.cpc-hits'); await asyncio.sleep(.6); await b.shot('r2-12-search-phone', full=False)
        await b.go(f'#/draft/{hi_draft}', '.paper .d-head')
        await b.js("document.querySelector('#paper').scrollIntoView()"); await asyncio.sleep(.4); await b.shot('r2-13-editor-hindi-phone', full=False)

        # the free E-Diary: drafting shows what the paid plan adds
        await b.device(DESKTOP)
        await b.signin('senior')
        await b.api('POST', '/api/demo/plan', {'plan': 'free'})
        await b.go('#/drafts', '.upgrade'); await b.shot('r2-14-free-plan-upgrade', full=False)
        await b.go('#/me', '.plan-card'); await b.js("document.querySelector('.plan-card').scrollIntoView({block: 'center'})"); await asyncio.sleep(.3)
        await b.shot('r2-15-plan-card-free', full=False)
        await b.api('POST', '/api/demo/plan', {'plan': 'pro'})

        await b.api('POST', '/api/demo/reset')
        print('demo reset')
        if b.errors:
            print('PAGE ERRORS:'); [print('  ', e) for e in b.errors]
        else:
            print('no page errors')

if __name__ == '__main__':
    asyncio.run(main())
