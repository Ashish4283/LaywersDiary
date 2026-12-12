"""
Check the private speech engine end to end: sign in as the demo junior lawyer, open the WebSocket through
nginx (which asks the app whether the person may use it), stream a 16 kHz mono WAV and print the text.

Run (needs the websockets package; on the server the engine's own venv has it):
  /opt/lawyers-diary-asr/venv/bin/python asr-test.py speech.wav [https://law.creative4ai.com] [en|hi]
"""
import asyncio
import json
import sys
import time
import urllib.request
import wave

from websockets.asyncio.client import connect

WAV = sys.argv[1]
BASE = sys.argv[2] if len(sys.argv) > 2 else 'https://law.creative4ai.com'
LANG = sys.argv[3] if len(sys.argv) > 3 else 'en'


def sign_in():
    req = urllib.request.Request(f'{BASE}/api/auth/demo', data=json.dumps({'as': 'junior'}).encode(), method='POST',
                                 headers={'Content-Type': 'application/json', 'X-Diary': '1'})
    with urllib.request.urlopen(req) as r:
        return r.headers['Set-Cookie'].split(';')[0]


async def main():
    with wave.open(WAV, 'rb') as w:
        assert w.getframerate() == 16000 and w.getnchannels() == 1 and w.getsampwidth() == 2, 'need 16 kHz mono 16-bit'
        pcm = w.readframes(w.getnframes())
    secs = len(pcm) / 32000
    cookie = sign_in()
    url = BASE.replace('https://', 'wss://').replace('http://', 'ws://') + '/asr/'
    texts, partials = [], 0
    t0 = time.time()
    async with connect(url, additional_headers={'Cookie': cookie}, open_timeout=30) as ws:
        await ws.send(json.dumps({'lang': LANG}))
        first = json.loads(await asyncio.wait_for(ws.recv(), 60))
        assert first.get('ready'), first
        ready = time.time() - t0

        async def reader():
            nonlocal partials
            async for m in ws:
                m = json.loads(m)
                if 'text' in m:
                    texts.append(m['text'])
                elif 'partial' in m:
                    partials += 1
                elif 'error' in m:
                    raise SystemExit(f'error from the engine: {m["error"]}')

        task = asyncio.create_task(reader())
        for i in range(0, len(pcm), 8000):          # quarter-second chunks, sent at about real time
            await ws.send(pcm[i:i + 8000])
            await asyncio.sleep(0.25)
        await ws.send(json.dumps({'eof': 1}))
        try:
            await asyncio.wait_for(task, 20)
        except asyncio.TimeoutError:
            pass
    print(f'audio {secs:.1f}s · engine ready after {ready:.1f}s · {partials} partial results · total {time.time() - t0:.1f}s')
    print('TEXT:', ' | '.join(texts))
    sys.exit(0 if texts else 1)


asyncio.run(main())
