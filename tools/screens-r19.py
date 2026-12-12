"""
Round-19 check: the dashboard's "Chamber at a glance" (head of chamber) and the three-way login. Read-only.
Run:  python tools/screens-r19.py [https://law.creative4ai.com]
"""
import asyncio, importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location('screens', Path(__file__).with_name('screens.py'))
sc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sc)


async def main():
    async with sc.Browser() as b:
        await b.device(sc.DESKTOP)
        await b.cmd('Page.navigate', {'url': sc.BASE}); await b.ready('.login, .view')
        await b.shot('r19-01-login', full=False)
        await b.signin('senior')
        await b.go('#/dashboard', '.ins-kpis'); await asyncio.sleep(0.6)
        await b.js("document.querySelector('#ins').scrollIntoView()"); await asyncio.sleep(0.3)
        await b.shot('r19-02-insights', full=True)


asyncio.run(main())
