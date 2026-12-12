"""
Round-16 check: Detective renamed Outsource; Accounts shows Outsource services (fees and costs of the professionals' jobs,
payouts going out, expenses charged on to the client). Desktop, as the head of chamber. Read-only: it changes nothing.
Run:  python tools/screens-r16.py [https://law.creative4ai.com]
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
        await b.go('#/outsource', '.cp-det'); await b.shot('r16-01-outsource', full=False)
        await b.go('#/accounts', '#bill-outsource .os-kpis')
        await b.js("document.querySelector('#bill-outsource').scrollIntoView()"); await asyncio.sleep(0.4)
        await b.shot('r16-02-accounts-outsource', full=False)
        print('jobs:', await b.js("document.querySelectorAll('#bill-outsource tbody tr').length"))


asyncio.run(main())
