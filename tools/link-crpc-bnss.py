"""
CrPC -> BNSS correspondence, worked out by comparing the two texts (most BNSS sections re-enact a CrPC
section with a new number). Each CrPC section gets its closest BNSS section by TF-IDF cosine similarity of
title and text, with the order of the two Codes used to settle close calls. The result is written into
server/data/acts/crpc.json (item.bnss) and bnss.json (item.crpc) and a few well-known pairs are checked.

Run after tools/extract-acts.py crpc bnss:   python tools/link-crpc-bnss.py
"""
import json, math, re
from collections import Counter
from pathlib import Path

ACTS = Path(__file__).resolve().parent.parent / 'server' / 'data' / 'acts'
STOP = set('a an and are as at be by for from has have he her his i if in into is it its may of on or our shall she so such that the their them then there '
           'these they this to was we were when where which who will with within without any all can could should would than not no other under said section '
           'sections code sanhita sub clause person'.split())
# the Codes' own words that differ only in name
SWAP = {'sanhita': 'code', 'bharatiya': '', 'nagarik': '', 'suraksha': ''}


def words(s):
    out = []
    for w in re.findall(r'[a-z]+', s.lower()):
        w = SWAP.get(w, w)
        if w and w not in STOP and len(w) > 2:
            out.append(w[:-1] if w.endswith('s') and len(w) > 4 else w)
    return out


def vectors(items):
    docs = {}
    for k, it in items.items():
        if it['kind'] != 'section' or it.get('repealed'):
            continue
        title = words(it['title'])
        text = words(' '.join(it['paras']))[:160]
        docs[k] = Counter(title * 3 + text)
    return docs


def main():
    crpc = json.loads((ACTS / 'crpc.json').read_text(encoding='utf-8'))
    bnss = json.loads((ACTS / 'bnss.json').read_text(encoding='utf-8'))
    A, B = vectors(crpc['items']), vectors(bnss['items'])
    df = Counter()
    for d in list(A.values()) + list(B.values()):
        df.update(set(d))
    n = len(A) + len(B)
    idf = {w: math.log(n / (1 + c)) + 1 for w, c in df.items()}

    def norm(v):
        v = {w: c * idf[w] for w, c in v.items()}
        z = math.sqrt(sum(x * x for x in v.values())) or 1
        return {w: x / z for w, x in v.items()}
    A = {k: norm(v) for k, v in A.items()}
    B = {k: norm(v) for k, v in B.items()}
    bkeys = list(B)
    bpos = {k: i for i, k in enumerate(bkeys)}

    def cos(a, b):
        if len(a) > len(b):
            a, b = b, a
        return sum(x * b.get(w, 0) for w, x in a.items())

    order = [k for k in crpc['outline'] for k in k['items']] if False else [i for g in crpc['outline'] for i in g['items']]
    order = [k for k in order if k in A]
    scores = {k: sorted(((cos(A[k], B[b]), b) for b in bkeys), reverse=True)[:6] for k in order}

    # pass 1: clear matches anchor the order; pass 2: the rest prefer a BNSS section between their neighbours' anchors
    match = {}
    for k in order:
        (s1, b1), (s2, _) = scores[k][0], scores[k][1]
        if s1 >= 0.55 and s1 - s2 >= 0.08:
            match[k] = (b1, s1, 'high')
    for i, k in enumerate(order):
        if k in match:
            continue
        lo = next((bpos[match[order[j]][0]] for j in range(i - 1, -1, -1) if order[j] in match), 0)
        hi = next((bpos[match[order[j]][0]] for j in range(i + 1, len(order)) if order[j] in match), len(bkeys))
        cands = [(s - (0 if lo - 3 <= bpos[b] <= hi + 3 else 0.12), s, b) for s, b in scores[k]]
        adj, s, b = max(cands)
        if s >= 0.32:
            match[k] = (b, s, 'medium' if s >= 0.45 else 'low')

    for it in bnss['items'].values():
        it.pop('crpc', None)
    for k, it in crpc['items'].items():
        it.pop('bnss', None)
        if k in match:
            b, s, conf = match[k]
            it['bnss'] = {'id': b, 'no': bnss['items'][b]['no'], 'title': bnss['items'][b]['title'], 'score': round(s, 2), 'confidence': conf}
            bnss['items'][b].setdefault('crpc', []).append({'id': k, 'no': it['no'], 'title': it['title'], 'score': round(s, 2), 'confidence': conf})
    crpc['map_note'] = ('BNSS equivalents found by comparing the texts of the two Codes section by section. '
                        'Check the BNSS text before relying on a match, especially one marked low.')
    (ACTS / 'crpc.json').write_text(json.dumps(crpc, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    (ACTS / 'bnss.json').write_text(json.dumps(bnss, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')

    known = {'1': '1', '2': '2', '41': '35', '125': '144', '154': '173', '156': '175', '161': '180', '164': '183', '167': '187', '173': '193',
             '200': '223', '204': '227', '207': '230', '227': '250', '239': '262', '320': '359', '374': '415', '397': '438', '401': '442',
             '436': '478', '437': '480', '438': '482', '439': '483', '440': '484', '441': '485', '482': '528', '484': '531'}
    good = [c for c, b in known.items() if match.get(f's-{c}', ('',))[0] == f's-{b}']
    bad = {c: (b, match.get(f's-{c}', ('none',))[0]) for c, b in known.items() if c not in good}
    conf = Counter(m[2] for m in match.values())
    print(f'CrPC sections {len(order)}, matched {len(match)} ({dict(conf)}); known pairs right {len(good)}/{len(known)}')
    if bad:
        print('  differs from the known pair:', bad)


if __name__ == '__main__':
    main()
