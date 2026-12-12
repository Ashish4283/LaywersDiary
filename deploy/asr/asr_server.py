"""
The Lawyer's Diary - private speech recognition for the narrator.

Audio from the browser (16 kHz, 16-bit mono PCM) arrives over a WebSocket and is turned into text on this
server with Vosk (offline Kaldi models): nothing is sent to an outside speech service. nginx admits a
connection only after the app has confirmed a signed-in staff member on the paid plan (auth_request).

Protocol: the first message is JSON {"lang": "en" | "hi"}; then binary audio chunks; {"eof": 1} to finish.
Replies: {"partial": "..."} while speaking, {"text": "..."} when a phrase ends, {"error": "..."}.

Listens on 127.0.0.1:4110. Models are loaded on first use and kept; at most two people at a time.
"""
import asyncio
import json
import os
import time
from concurrent.futures import ThreadPoolExecutor

import websockets
from vosk import KaldiRecognizer, Model, SetLogLevel

SetLogLevel(-1)
MODELS = {'en': os.environ.get('ASR_MODEL_EN', '/opt/lawyers-diary-asr/models/en-in'),
          'hi': os.environ.get('ASR_MODEL_HI', '/opt/lawyers-diary-asr/models/hi')}
LOADED = {}
POOL = ThreadPoolExecutor(max_workers=2)
SLOTS = asyncio.Semaphore(2)
MAX_SECONDS = 15 * 60
RATE = 16000


def model(lang):
    if lang not in LOADED:
        LOADED[lang] = Model(MODELS[lang])
    return LOADED[lang]


async def session(ws):
    if SLOTS.locked():
        await ws.send(json.dumps({'error': 'busy'}))
        return
    async with SLOTS:
        loop = asyncio.get_running_loop()
        try:
            first = json.loads(await asyncio.wait_for(ws.recv(), 10))
        except Exception:
            await ws.send(json.dumps({'error': 'config'}))
            return
        lang = 'hi' if first.get('lang') == 'hi' else 'en'
        try:
            rec = await loop.run_in_executor(POOL, lambda: KaldiRecognizer(model(lang), RATE))
        except Exception as e:
            await ws.send(json.dumps({'error': f'model: {e}'}))
            return
        await ws.send(json.dumps({'ready': lang}))
        started = time.time()
        async for msg in ws:
            if time.time() - started > MAX_SECONDS:
                await ws.send(json.dumps({'error': 'time'}))
                break
            if isinstance(msg, str):
                if json.loads(msg).get('eof'):
                    final = json.loads(await loop.run_in_executor(POOL, rec.FinalResult))
                    if final.get('text'):
                        await ws.send(json.dumps({'text': final['text']}))
                    break
                continue
            done = await loop.run_in_executor(POOL, rec.AcceptWaveform, msg)
            if done:
                res = json.loads(rec.Result())
                if res.get('text'):
                    await ws.send(json.dumps({'text': res['text']}))
            else:
                part = json.loads(rec.PartialResult()).get('partial', '')
                await ws.send(json.dumps({'partial': part}))


async def main():
    async with websockets.serve(session, '127.0.0.1', int(os.environ.get('ASR_PORT', '4110')), max_size=2 ** 20, ping_interval=20):
        await asyncio.Future()


if __name__ == '__main__':
    asyncio.run(main())
