"""
Round-15 check: certified copy applications in Detective. Desktop: the Detective page with its Certified copies card,
a new independent application with an office chosen, then a template applied (case number, parties and purpose in amber).
It saves and then deletes its own test application and template; it does not reset the demo.
Run:  python tools/screens-r15.py [https://law.creative4ai.com]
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
        await b.signin('partner')
        await b.go('#/detective', '.cp-det'); await b.shot('r15-01-detective', full=False)
        await b.go('#/copy', '#cp-office')
        await b.js("(() => { const s = document.querySelector('#cp-office'); s.value = 'dongargarh.sdm'; s.dispatchEvent(new Event('change')); })()")
        await asyncio.sleep(0.5); await b.shot('r15-02-new-application', full=True)
        await b.api('POST', '/api/copies/templates', {'name': 'R15 SDM Dongargarh', 'office_key': 'dongargarh.sdm',
            'lines': ['श्रीमान प्रभारी अधिकारी/नाजिर, प्रतिलिपि शाखा,', 'श्रीमान अनुविभागीय अधिकारी (S.D.M.), उप-कलेक्टर कार्यालय डोंगरगढ़', 'जिला राजनांदगांव, छत्तीसगढ़, भारत, 491445'],
            'rows': [{'court': 'श्रीमान अनुविभागीय अधिकारी (S.D.M.), उप-कलेक्टर कार्यालय डोंगरगढ़', 'wanted': 'प्रकरण के समस्त दस्तावेज़ों/आदेश पत्रिका की प्रमाणित प्रतिलिपि'}],
            'place': 'डोंगरगढ़', 'urgent': True})
        tp = [x for x in (await b.api('GET', '/api/copies'))['templates'] if x['name'] == 'R15 SDM Dongargarh'][0]
        await b.go('#/detective', '.cp-det'); await b.go('#/copy', '#cp-tpl')
        await b.js(f"(() => {{ const s = document.querySelector('#cp-tpl'); s.value = '{tp['id']}'; s.dispatchEvent(new Event('change')); }})()")
        await asyncio.sleep(0.5); await b.shot('r15-03-template-applied', full=True)
        print('fields in amber:', await b.js("document.querySelectorAll('.cp-need').length"))
        await b.api('DELETE', f"/api/copies/templates/{tp['id']}")
        await b.js("localStorage.removeItem('ld-cp-tpl')")


asyncio.run(main())
