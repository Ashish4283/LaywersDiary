"""
Round-4 screenshots: the library with 12 Acts, NI Act s. 138 with the cheque dates, and the new drafts
(bail, cheque notice, cheque complaint, Hindu Marriage Act maintenance, evidence law choice).
Run:  python tools/screens-r4.py [https://law.creative4ai.com]
"""
import asyncio, importlib.util, json
from pathlib import Path

spec = importlib.util.spec_from_file_location('screens', Path(__file__).with_name('screens.py'))
sc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sc)


async def overflow(b, name):
    w = await b.js('[document.documentElement.scrollWidth, innerWidth]')
    if w[0] > w[1] + 1:
        print(f'  !! {name}: page {w[0]}px wider than {w[1]}px')


async def main():
    async with sc.Browser() as b:
        await b.device(sc.DESKTOP)
        await b.cmd('Page.navigate', {'url': sc.BASE}); await b.ready('.login, .view')
        await b.signin('senior')
        ids = await b.js("fetch('/api/cases?status=all').then(r => r.json()).then(j => Object.fromEntries(j.cases.map(c => [c.case_no, c.id])))")
        await b.go('#/library', '.library'); await b.shot('r4-01-library')
        await b.go('#/law/nia:s-138', '#chq-form')
        await b.js("(() => { const f = document.querySelector('#chq-form'); f.memo.value = '2026-09-20'; f.served.value = '2026-10-01'; f.dispatchEvent(new Event('change')); })()")
        await b.ready('.chq-list'); await b.shot('r4-02-ni-138')
        await b.go(f"#/draft/new?t=bail&p=bnss:s-483&c={ids['BA 1834/2026']}", '#paper'); await b.shot('r4-03-bail')
        await b.go(f"#/draft/new?t=cheque_notice&p=nia:s-138&c={ids['CC 3104/2025']}", '#paper'); await b.shot('r4-04-cheque-notice')
        await b.go(f"#/draft/new?t=cheque_complaint&p=nia:s-138&c={ids['CC 3104/2025']}", '#paper'); await b.shot('r4-05-cheque-complaint')
        await b.go(f"#/draft/new?t=secondary_evidence&p=bsa:s-60&c={ids['CS 245/2025']}", '#paper'); await b.shot('r4-06-secondary-bsa')
        await b.go(f"#/draft/new?t=anticipatory_bail&p=bnss:s-482&c={ids['ABA 905/2026']}", '#paper'); await b.shot('r4-07-anticipatory')
        await b.signin('senior', 'hi')
        await b.go(f"#/draft/new?t=hma_maintenance&p=hma:s-24&c={ids['HMA 77/2025']}", '#paper'); await b.shot('r4-08-hma-hindi')
        await b.go(f"#/draft/new?t=cheque_notice&p=nia:s-138&c={ids['CC 3104/2025']}", '#paper'); await b.shot('r4-09-notice-hindi')
        await b.device(sc.PHONE)
        await b.go('#/law/nia:s-138', '#chq-form'); await overflow(b, 'ni-phone'); await b.shot('r4-10-ni-phone')
        await b.go(f"#/draft/new?t=bail&p=bnss:s-483&c={ids['BA 1834/2026']}", '#paper'); await overflow(b, 'bail-phone')
        await b.signin('senior', 'en')
        print('script errors:', b.errors or 'none')


if __name__ == '__main__':
    asyncio.run(main())
