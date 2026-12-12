"""
Round-7 screenshots (Chhattisgarh): the drafting desk's Revenue subject, a revenue search, the CG Land Revenue Code
with the appeal chain, the revenue deadline calculator, a Hindi mutation application before the Tahsildar, an appeal
before the SDO, a revision before the Board of Revenue, the case list with the revenue courts, and the phone layout.
Run:  python tools/screens-r7.py [https://law.creative4ai.com]
"""
import asyncio, importlib.util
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
        await b.api('POST', '/api/demo/reset')
        ids = await b.js("fetch('/api/cases?status=all').then(r => r.json()).then(j => Object.fromEntries(j.cases.map(c => [c.case_no, c.id])))")
        await b.go('#/cases', '.view'); await b.shot('r7-01-cases', full=False)
        await b.js("localStorage.setItem('ld-subject', 'revenue')")
        await b.go('#/drafts', '.desk'); await b.shot('r7-02-desk-revenue', full=False)
        await b.js("(() => { const i = document.querySelector('#cpc-q'); i.value = 'namantaran ke liye aavedan'; i.dispatchEvent(new Event('input')); })()")
        await b.ready('.cpc-hits'); await b.shot('r7-03-search-namantaran', full=False)
        await b.go('#/law/cglrc', '.cpc-read'); await b.shot('r7-04-code-home')
        await b.go('#/law/cglrc:s-47', '#rev-form')
        await b.js("(() => { const f = document.querySelector('#rev-form'); f.kind.value = 'sdo'; f.from.value = new Date(Date.now() - 20 * 864e5).toISOString().slice(0, 10); f.exclude.value = '6'; f.from.dispatchEvent(new Event('change', { bubbles: true })); })()")
        await b.ready('#rev-out .calc-last')
        await b.js("document.querySelector('#rev-form').scrollIntoView({ block: 'start' })")
        await b.shot('r7-05-deadline', full=False)
        # the saved Hindi mutation application before the Tahsildar
        drafts = await b.js("fetch('/api/drafts').then(r => r.json()).then(j => j.drafts.map(d => [d.id, d.template]))")
        mid = [d for d, t in drafts if t == 'mutation'][0]
        await b.go(f'#/draft/{mid}', '#paper'); await b.shot('r7-06-mutation-hindi', full=False)
        await b.js("document.querySelector('#paper').scrollIntoView({ block: 'start' })")
        await b.shot('r7-07-mutation-paper', full=False)
        await b.go(f"#/draft/new?t=revenue_appeal&p=cglrc:s-44&c={ids['Appeal 57/2026-27']}", '#paper'); await b.shot('r7-08-appeal-sdo', full=False)
        await b.go(f"#/draft/new?t=revenue_revision&p=cglrc:s-50&c={ids['Revision 2211/2026']}", '#paper')
        await b.js("(() => { const s = [...document.querySelectorAll('select')].find((x) => [...x.options].some((o) => o.value === 'board')); if (s) { s.value = 'board'; s.dispatchEvent(new Event('change', { bubbles: true })); } })()")
        await b.shot('r7-09-revision-board', full=False)
        await b.device(sc.PHONE)
        await b.go('#/drafts', '.desk'); await overflow(b, 'desk-phone'); await b.shot('r7-10-desk-phone', full=False)
        await b.go('#/law/cglrc', '.cpc-read'); await overflow(b, 'code-phone')
        await b.js("document.querySelector('.rev-chain').scrollIntoView({ block: 'start' })"); await b.shot('r7-11-chain-phone', full=False)
        await b.device(sc.DESKTOP)
        await b.signin('senior', 'hi')
        await b.go('#/law/cglrc', '.cpc-read'); await b.shot('r7-12-code-hindi', full=False)
        await b.signin('senior', 'en')
        await b.js("localStorage.setItem('ld-subject', 'all')")
        print('script errors:', b.errors or 'none')


if __name__ == '__main__':
    asyncio.run(main())
