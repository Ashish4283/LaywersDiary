"""
Round-3 screenshots (law library): library page, IPC converter, Limitation article with the calculator,
BNS section with IPC link, search across Acts, and the new document forms. Desktop + phone, English + Hindi.
Also reports any page that is wider than the phone screen and any script error.
Run:  python tools/screens-r3.py [https://law.creative4ai.com]
"""
import asyncio, importlib.util, json, sys
from pathlib import Path

spec = importlib.util.spec_from_file_location('screens', Path(__file__).with_name('screens.py'))
sc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sc)
Browser, DESKTOP, PHONE, OUT = sc.Browser, sc.DESKTOP, sc.PHONE, sc.OUT


async def type_search(b, q, wait='.cpc-hits, .cpc-none'):
    await b.js(f"(() => {{ const i = document.querySelector('#cpc-q'); i.value = {json.dumps(q)}; i.dispatchEvent(new Event('input')); }})()")
    await b.ready(wait)


async def overflow(b, name):
    w = await b.js('[document.documentElement.scrollWidth, innerWidth]')
    if w[0] > w[1] + 1:
        print(f'  !! {name}: page {w[0]}px wider than {w[1]}px')


async def main():
    OUT.mkdir(exist_ok=True)
    async with Browser() as b:
        await b.device(DESKTOP)
        await b.cmd('Page.navigate', {'url': sc.BASE}); await b.ready('.login, .view')
        await b.signin('senior')
        ids = await b.js("fetch('/api/cases?status=all').then(r => r.json()).then(j => Object.fromEntries(j.cases.map(c => [c.case_no, c.id])))")

        await b.go('#/library', '.library'); await b.shot('r3-01-library-desktop')
        await b.js("(() => { const f = document.querySelector('#ipc-form'); f.n.value = '498A'; f.requestSubmit(); })()")
        await b.ready('#ipc-out .xref, #ipc-out p'); await b.shot('r3-02-ipc-converter', full=False)
        await type_search(b, 'condonation of delay'); await b.shot('r3-03-search-condonation')
        await type_search(b, 'IPC 420'); await b.shot('r3-04-search-ipc420', full=False)
        await type_search(b, 'धोखाधड़ी'); await b.shot('r3-05-search-hindi', full=False)
        await b.go('#/law/lim:a-116', '#calc-out')
        await b.js("(() => { const f = document.querySelector('#calc-form'); f.row.value = '1'; f.from.value = '2026-09-01'; f.filed.value = '2026-10-12'; f.dispatchEvent(new Event('change')); })()")
        await b.ready('#calc-draft'); await b.shot('r3-06-limitation-calculator')
        await b.go('#/law/bns:s-318', '.xref-box'); await b.shot('r3-07-bns-318')
        await b.go('#/law/iea:s-65b', '.law'); await b.shot('r3-08-evidence-65b', full=False)
        await b.go('#/law/lim', '.cpc-read'); await b.shot('r3-09-limitation-home', full=False)

        # drafts in the new forms
        cs = ids['CS 245/2025']
        await b.go(f"#/draft/new?t=condonation&p=lim:s-5&c={cs}&v={json.dumps({'delay': '11', 'last_date': '2026-10-01', 'order_date': '2026-09-01', 'limit_text': {'en': '30 days under Article 116(b) of the Limitation Act, 1963'}})}", '#paper')
        await b.shot('r3-10-draft-condonation')
        await b.go(f'#/draft/new?t=secondary_evidence&p=iea:s-65&c={cs}', '#paper'); await b.shot('r3-11-draft-secondary')
        await b.go(f'#/draft/new?t=certificate_65b&p=iea:s-65b&c={cs}', '#paper'); await b.shot('r3-12-draft-65b')
        await b.go(f"#/draft/new?t=mact_claim&p=&c={ids['MACT 77/2024']}", '#paper'); await b.shot('r3-13-draft-mact')
        await b.go(f"#/draft/new?t=police_complaint&p=bns:s-318&c={ids['CC 3104/2025']}", '#paper'); await b.shot('r3-14-draft-police')

        # phone
        await b.device(PHONE)
        for h, sel, name in [('#/library', '.library', 'r3-20-library-phone'), ('#/law/lim:a-116', '#calc-out', 'r3-21-calc-phone'),
                             ('#/law/bns:s-318', '.xref-box', 'r3-22-bns-phone'), (f'#/draft/new?t=police_complaint&p=bns:s-318&c={ids["CC 3104/2025"]}', '#paper', 'r3-23-police-phone')]:
            await b.go(h, sel); await overflow(b, name); await b.shot(name)
        await b.go('#/drafts', '.drafting'); await type_search(b, 'whatsapp chat evidence'); await overflow(b, 'drafts-search-phone'); await b.shot('r3-24-search-phone')

        # Hindi
        await b.device(DESKTOP)
        await b.signin('senior', 'hi')
        await b.go('#/library', '.library'); await b.shot('r3-30-library-hindi', full=False)
        await b.go(f"#/draft/new?t=police_complaint&p=bns:s-318&c={ids['CC 3104/2025']}", '#paper'); await b.shot('r3-31-police-hindi')
        await b.go(f"#/draft/new?t=mact_claim&p=&c={ids['MACT 77/2024']}", '#paper'); await b.shot('r3-32-mact-hindi')
        await b.signin('senior', 'en')
        print('script errors:', b.errors or 'none')


if __name__ == '__main__':
    asyncio.run(main())
