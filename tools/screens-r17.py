"""
Round-17 check: tracking a certified copy application (submitted, late, received). Makes one late test application as the
outsource worker, takes the Outsource list and the form, then deletes it. Does not reset the demo.
Run:  python tools/screens-r17.py [https://law.creative4ai.com]
"""
import asyncio, datetime, importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location('screens', Path(__file__).with_name('screens.py'))
sc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sc)


async def main():
    async with sc.Browser() as b:
        await b.device(sc.DESKTOP)
        await b.cmd('Page.navigate', {'url': sc.BASE}); await b.ready('.login, .view')
        await b.signin('detective')
        sub = (datetime.date.today() - datetime.timedelta(days=20)).isoformat()
        x = await b.api('POST', '/api/copies', {'title': 'R17 test: order sheet', 'office_key': 'dongargarh.tahsil', 'submitted_on': sub, 'category': 'ordinary',
            'lines': ['श्रीमान प्रभारी अधिकारी/नाजिर, प्रतिलिपि शाखा,', 'श्रीमान तहसीलदार कार्यालय, डोंगरगढ़', 'जिला राजनांदगांव, छत्तीसगढ़, भारत, 491445'],
            'rows': [{'case_no': '202006092200029', 'court': 'श्रीमान तहसीलदार महोदय डोंगरगढ़', 'parties': 'Anish Jiwa', 'wanted': 'आदेश पत्रिका', 'purpose': 'जानकारी हेतु'}]})
        try:
            await b.go('#/outsource', '.cp-det'); await b.shot('r17-01-list', full=False)
            await b.go(f"#/copy/{x['id']}", '#ap-due')
            await b.js("document.querySelector('#ap-due').scrollIntoView({block: 'center'})"); await asyncio.sleep(0.4)
            await b.shot('r17-02-form', full=False)
        finally:
            await b.api('DELETE', f"/api/copies/{x['id']}")


asyncio.run(main())
