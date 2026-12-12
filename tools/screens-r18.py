"""
Round-18 check: a quick look at certified copy applications from the Outsource list (hover / eye button). Read-only.
Run:  python tools/screens-r18.py [https://law.creative4ai.com]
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
        await b.signin('senior')
        await b.go('#/outsource', '.cp-det')
        await b.js("document.querySelector('.cp-list li .cp-eye').click()"); await asyncio.sleep(0.3)
        await b.shot('r18-01-peek', full=False)


asyncio.run(main())
