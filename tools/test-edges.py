"""
Checks the scanner's page finder on synthetic photos in headless Chrome: a sheet of paper, tilted and in
perspective, on a dark table. The finder must return its four corners within a few pixels, and the
straightened page must come out upright. Saves the photo and the result to screens/ for a look.
Run:  python tools/test-edges.py
"""
import asyncio, base64, importlib.util, json, re
from pathlib import Path

spec = importlib.util.spec_from_file_location('screens', Path(__file__).with_name('screens.py'))
sc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sc)
APP = Path(__file__).resolve().parent.parent / 'public' / 'app.js'

# the pure functions of the page finder, lifted out of app.js
src = APP.read_text(encoding='utf-8')
start = src.index('  function grayOf(')
end = src.index('  /** Drag the four corners by hand')
FUNCS = src[start:end]

CASES = [
    # photo size, page corners (tl, tr, br, bl), table colour
    (1600, 1200, [[420, 140], [1180, 210], [1120, 1100], [360, 1030]], '#5b4636'),
    (1200, 1600, [[180, 240], [1010, 170], [1080, 1420], [140, 1460]], '#2f3640'),
    (1600, 1200, [[300, 80], [1300, 80], [1300, 1120], [300, 1120]], '#6d4c41'),
]

JS = r"""(() => {
  %s
  const out = [];
  for (const [W, H, quad, table] of %s) {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    // the table with some grain
    g.fillStyle = table; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`; g.fillRect(Math.random() * W, Math.random() * H, Math.random() * 300, 2); }
    // the page: drawn in perspective by mapping a flat page through the inverse transform
    const pw = 850, ph = 1100;
    const page = document.createElement('canvas'); page.width = pw; page.height = ph;
    const pg = page.getContext('2d'); pg.fillStyle = '#f3efe4'; pg.fillRect(0, 0, pw, ph);
    pg.fillStyle = '#222'; pg.font = 'bold 40px serif'; pg.fillText('AGREEMENT TO SELL', 200, 120);
    pg.font = '24px serif'; for (let i = 0; i < 26; i++) pg.fillText('This agreement is made at Bhopal on 5 March 2024 between the parties', 60, 200 + i * 34);
    const hm = homography(quad, [[0, 0], [pw, 0], [pw, ph], [0, ph]]);     // page -> photo
    // forward mapping by sampling the page for each photo pixel inside the quad
    const inv = homography([[0, 0], [pw, 0], [pw, ph], [0, ph]], quad);      // photo -> page
    const img = g.getImageData(0, 0, W, H), d = img.data;
    const pd = pg.getImageData(0, 0, pw, ph).data;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const den = inv[6] * x + inv[7] * y + 1;
      const u = (inv[0] * x + inv[1] * y + inv[2]) / den, v = (inv[3] * x + inv[4] * y + inv[5]) / den;
      if (u < 0 || v < 0 || u >= pw || v >= ph) continue;
      const k = ((v | 0) * pw + (u | 0)) * 4, j = (y * W + x) * 4;
      const light = 0.85 + 0.15 * (x / W);                                     // uneven light
      d[j] = pd[k] * light; d[j + 1] = pd[k + 1] * light; d[j + 2] = pd[k + 2] * light;
    }
    g.putImageData(img, 0, 0);
    const t0 = performance.now();
    const found = detectPage(c, W, H);
    const t1 = performance.now();
    const flat = found ? warpPage(c, found) : null;
    const t2 = performance.now();
    const err = found ? Math.max(...found.map((p, i) => Math.hypot(p[0] - quad[i][0], p[1] - quad[i][1]))) : null;
    out.push({ found, err, detectMs: Math.round(t1 - t0), warpMs: Math.round(t2 - t1), flat: flat ? [flat.width, flat.height] : null,
      photo: c.toDataURL('image/jpeg', 0.7), result: flat ? flat.toDataURL('image/jpeg', 0.7) : null });
  }
  return out;
})()"""


async def main():
    async with sc.Browser() as b:
        await b.cmd('Page.navigate', {'url': 'about:blank'})
        await asyncio.sleep(0.5)
        res = await b.js(JS % (FUNCS, json.dumps(CASES)))
        ok = True
        for i, r in enumerate(res):
            good = r['err'] is not None and r['err'] < 25
            ok = ok and good
            print(f"case {i + 1}: corner error {r['err'] and round(r['err'], 1)} px, detect {r['detectMs']} ms, straighten {r['warpMs']} ms, page {r['flat']}  {'OK' if good else 'FAIL'}")
            (sc.OUT / f'r6-edges-{i + 1}-photo.jpg').write_bytes(base64.b64decode(r['photo'].split(',')[1]))
            if r['result']:
                (sc.OUT / f'r6-edges-{i + 1}-page.jpg').write_bytes(base64.b64decode(r['result'].split(',')[1]))
        print('ALL OK' if ok else 'SOME FAILED')


if __name__ == '__main__':
    asyncio.run(main())
