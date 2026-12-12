"""
Build server/data/acts/cglrc.json - the Chhattisgarh Land Revenue Code, 1959 - from the copy in Books/.

The copy is Indian Kanoon's text (it notes amendments up to 4 November 2019); it is not the official text, and the
library says so. Sections run into one another in that copy, so they are found in order (1, 2, 3 ... 264, with
lettered sections such as 170A), and each section's sub-sections and clauses are split into paragraphs. Schedule I
(rules of procedure, see section 41) is kept as rules; Schedules II-IV (repeal and notification tables) are not.

Run:  python tools/extract-cglrc.py
"""
import json
import re
from pathlib import Path

import fitz

ROOT = Path(__file__).resolve().parent.parent
PDF = ROOT / 'Books' / 'The_C_G_Land_Revenue_Code_1959.PDF'
OUT = ROOT / 'server' / 'data' / 'acts' / 'cglrc.json'

CHAPTERS = [  # (first section, chapter) - headings as printed; Chapter XVII's heading is missing in the copy
    (1, 'Chapter I — Preliminary'), (3, 'Chapter II — Board of Revenue'),
    (11, 'Chapter III — Revenue Officers, their Classes and Powers'),
    (27, 'Chapter IV — Procedure of Revenue Officers and Revenue Courts'), (44, 'Chapter V — Appeal, Revision and Review'),
    (57, 'Chapter VI — Land and Land Revenue'), (61, 'Chapter VII — Revenue Survey and Settlement in Non-Urban Areas'),
    (92, 'Chapter VIII — Assessment and Re-Assessment of Land in Urban Areas'), (104, 'Chapter IX — Land Records'),
    (124, 'Chapter X — Boundaries and Boundary Marks, Survey Marks'), (137, 'Chapter XI — Realisation of Land Revenue'),
    (157, 'Chapter XII — Tenure-Holders'), (181, 'Chapter XIII — Government Lessees and Service Land'),
    (185, 'Chapter XIV — Occupancy Tenants'), (203, 'Chapter XV — Alluvion and Diluvion'),
    (205, 'Chapter XVI — Consolidation of Holdings'), (222, 'Chapter XVII (sections 222 to 232)'),
    (233, 'Chapter XVIII — Rights in Abadi and Unoccupied Land and Its Produce'), (255, 'Chapter XIX — Miscellaneous'),
]
# headings the copy breaks or runs into the text
TITLE_FIX = {'129': 'Demarcation of boundaries of survey number or sub-division or plot number'}
RULE_HEADS = ['Issue of Summons', 'Mode of Service of Summons', 'Mode of Compliance with Summons', 'Mode of Serving Notice',
              'Mode of Issuing Proclamations', 'Order', 'Attachment', 'Generally', 'Sale of Movable Property', 'Sale of Immovable Property',
              'Certificate of Purchase and Delivery of Possession', 'Commissions to Examine Witnesses',
              'Proceeding by or Against Minors and Persons of Unsound Mind']


def key(no):
    m = re.match(r'(\d+)([A-Z]*)', no)
    return (int(m.group(1)), m.group(2))


def text_of_pdf():
    t = '\n'.join(p.get_text() for p in fitz.open(PDF))
    t = re.sub(r'(?:The C\.G\. Land Revenue Code, 1959\n)?Indian Kanoon - http://indiankanoon\.org/doc/\d+/\n\d+\n\n?', '', t)
    return t.replace(' ', ' ').replace('�', '')


def join_lines(s):
    """Undo the copy's hard line wraps (a line-end hyphen is a real hyphen: keep it, no space)."""
    out = ''
    for line in s.split('\n'):
        line = line.strip()
        if not line:
            continue
        out = f'{out}{line}' if out.endswith('-') or not out else f'{out} {line}'
    return out


def paragraphs(s):
    """Split a section's running text at sub-sections, clauses, provisos and explanations."""
    s = join_lines(s)
    s = re.sub(r'^-\s*', '', s)
    s = re.sub(r'(?<=[.;:—\-\]])\s*(?=\((?:\d+(?:-[a-zA-Z])?|[a-z]{1,2}(?:-[a-z0-9])?|[ivx]{1,5})\)\s?\S)', '\n', s)
    s = re.sub(r'(?:(?<=\bor)|(?<=\band))(?=\((?:\d+|[a-z]{1,2}|[ivx]{1,5})\)\s?\S)', '\n', s)   # "...; or(b) ..."
    s = re.sub(r'(?<=x x x)\s*(?=\(\d+\)|Explanation\b)', '\n', s)                          # "(3) x x x(4)x x x"
    s = re.sub(r'\s*:\s*(?=Provided\b)', ':\n', s)
    s = re.sub(r'(?<=[.;:\]])\s*(?=Explanation\b)', '\n', s)
    paras = [re.sub(r'\s{2,}', ' ', p).strip() for p in s.split('\n')]
    # "(1)The ..." -> "(1) The ..."
    paras = [re.sub(r'^(\((?:\d+(?:-[a-zA-Z])?|[a-z]{1,2}(?:-[a-z0-9])?|[ivx]{1,5})\))(?=\S)', r'\1 ', p) for p in paras]
    return [p for p in paras if p and p not in ('-', '.')]


def sections(body):
    """Find section headings in order: "44. Appeal and appellate authorities." at the start of a line."""
    found, last = [], (0, '')
    for m in re.finditer(r'(?m)^(\d{1,3}[A-Z]{0,2})\.(?=\s|\[|$)', body):
        no = m.group(1)
        k = key(no)
        if found and k == last:                       # the same number again: an omitted section's old text, or a substitution
            found[-1]['dup'] = m.start()
            continue
        if k <= last or k[0] > last[0] + 3:
            continue                                  # a number inside the text, not a heading
        found.append({'no': no, 'at': m.start(), 'end': m.end()})
        last = k
    for i, f in enumerate(found):
        f['stop'] = found[i + 1]['at'] if i + 1 < len(found) else len(body)
    return found


def split_heading(raw):
    """The heading runs to the first full stop that ends a line (or '.-'); the rest is the text."""
    raw = raw.lstrip()
    lines = raw.split('\n')
    head = ''
    for i, line in enumerate(lines[:4]):
        head = f'{head}{line.strip()}' if head.endswith('-') or not head else f'{head} {line.strip()}'
        m = re.search(r'\.\s*-\s*(?=\(|[A-Z])', head)
        if m:                                          # "Title.- (1) The ..." on one line
            return head[:m.start()], head[m.end():] + '\n' + '\n'.join(lines[i + 1:])
        nxt = lines[i + 1].strip() if i + 1 < len(lines) else ''
        if re.search(r'\.\]?$|\]$', head) and (not nxt or re.match(r'[-(]|x x x', nxt)):
            return head, '\n'.join(lines[i + 1:])
    return lines[0].strip(), '\n'.join(lines[1:])


def clean_title(t):
    t = re.sub(r'\s*\[(?:Substituted|Inserted|Omitted|Deleted)[^\]]*\]', '', t)
    t = t.strip().strip('[').strip()
    t = re.sub(r'\.\]?$', '', t).strip().rstrip(']').strip()
    return t


def main():
    t = text_of_pdf()
    start = t.find('Chapter-I Preliminary')
    sch1 = t.find('(See Section 41)')
    sch2 = t.find('(See Section 261)')
    body = t[start + len('Chapter-I Preliminary'):sch1]
    body = body[:body.rfind('\nI\n')] if body.rstrip().endswith('I') else body
    # chapter headings are printed in the text; take them out before splitting
    body = re.sub(r'Chapter[- ]?[IVXL]+(?:\s*\n)?(?:[A-Z][A-Za-z ,\-]+?)?\n(?=\d{1,3}[A-Z]{0,2}\. )', '\n', body)
    body = re.sub(r'(?<=[.:;\]])Chapter-[IVXL]+ [A-Z][A-Za-z ,]+\n', '\n', body)
    items, order = {}, []
    for f in sections(body):
        no = f['no']
        raw = body[f['end']:f['dup'] if f.get('dup') else f['stop']]
        dup = body[f['dup']:f['stop']] if f.get('dup') else ''
        lid = f's-{no.lower()}'
        disp = re.sub(r'^(\d+)([A-Z]+)$', r'\1-\2', no)
        omitted = re.match(r'\s*(?:x x x|\[\s*\[(?:Omitted|Deleted))', raw)
        if omitted:
            note = re.search(r'\[((?:Omitted|Deleted)[^\]]*)\]', raw)
            items[lid] = {'id': lid, 'kind': 'section', 'no': disp, 'title': 'Omitted', 'paras': [f'[{note.group(1)}]' if note else '[Omitted.]'],
                          'repealed': True}
        else:
            head, rest = split_heading(raw)
            if dup and re.search(r'Substituted', head):     # "98. [ Title [Substituted by ...]" then the new text
                note = re.search(r'\[(Substituted[^\]]*)\]', head)
                rest = (f'[{note.group(1)}]\n' if note else '') + split_heading(dup[dup.find('.') + 1:])[1]
            if no in TITLE_FIX:                              # drop the part of a broken heading that spilled into the text
                rest = re.sub(r'^\s*-?\s*[^(]*?\.-', '', rest, count=1)
            items[lid] = {'id': lid, 'kind': 'section', 'no': disp, 'title': TITLE_FIX.get(no, clean_title(head)), 'paras': paragraphs(rest)}
            sub = re.search(r'\[((?:Substituted|Inserted)[^\]]*)\]', head)
            if sub and not any(sub.group(1) in p for p in items[lid]['paras']):
                items[lid]['paras'].insert(0, f'[{sub.group(1)}]')
        n = key(no)[0]
        items[lid]['chapter'] = [c for s, c in CHAPTERS if s <= n][-1]
        order.append(lid)

    # Schedule I: rules of procedure, grouped under the copy's own sub-headings
    sch = t[sch1 + len('(See Section 41)'):sch2]
    sch = sch[:sch.rfind('\nII\n')]
    heads = []
    pos = 0
    for h in RULE_HEADS:
        i = sch.find(h, pos)
        if i < 0:
            continue
        heads.append((i, h))
        pos = i + len(h)
    rules, last = [], 0
    for m in re.finditer(r'(?m)^(\d{1,2})\.(?=\s)', sch):
        if int(m.group(1)) != last + 1:
            continue
        rules.append((int(m.group(1)), m.start(), m.end()))
        last = int(m.group(1))
    parts, rule_ids = [], []
    for j, (n, a, b) in enumerate(rules):
        stop = rules[j + 1][1] if j + 1 < len(rules) else len(sch)
        txt = sch[b:stop]
        for i, h in heads:                              # a sub-heading printed inside the previous rule's text
            if a < i < stop:
                txt = txt[:i - b] + txt[i - b + len(h):]
        group = [h for i, h in heads if i < a]
        group = group[-1] if group else RULE_HEADS[0]
        rid = f'r-{n}'
        items[rid] = {'id': rid, 'kind': 'rule', 'no': str(n), 'title': group, 'paras': paragraphs(txt),
                      'chapter': 'Schedule I — Rules of procedure of Revenue Officers and Revenue Courts (section 41)'}
        if not parts or parts[-1]['title'] != group:
            parts.append({'title': group, 'items': []})
        parts[-1]['items'].append(rid)
        rule_ids.append(rid)

    outline = []
    for lid in order:
        c = items[lid]['chapter']
        if not outline or outline[-1]['title'] != c:
            outline.append({'title': c, 'items': []})
        outline[-1]['items'].append(lid)
    data = {
        'id': 'cglrc', 'title': 'The Chhattisgarh Land Revenue Code, 1959', 'short': 'CGLRC', 'hi': 'छत्तीसगढ़ भू-राजस्व संहिता, 1959',
        'act': 'C.G. Act No. 20 of 1959', 'asOn': 'amendments up to 4 November 2019 (Indian Kanoon copy)',
        'source': 'Indian Kanoon copy of the Code (indiankanoon.org/doc/26490579), which notes amendments up to 4 November 2019. '
                  'It is not the official text: check the Chhattisgarh Gazette for the authoritative text and for later amendments.',
        'note': 'Unofficial copy with amendments up to 4 November 2019. Amendments made after that date are not shown.',
        'outline': outline,
        'schedule': {'title': 'Schedule I — Rules of procedure', 'unit': 'rules',
                     'divisions': [{'title': 'Schedule I (section 41)', 'parts': parts}]},
        'items': items,
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding='utf-8')
    secs = [i for i in items.values() if i['kind'] == 'section']
    print(f'{len(secs)} sections ({sum(1 for i in secs if i.get("repealed"))} omitted), {len(rule_ids)} rules -> {OUT}')
    gaps = []
    nums = sorted({key(i['no'].replace('-', ''))[0] for i in secs})
    for a, b in zip(nums, nums[1:]):
        if b - a > 1:
            gaps.append(f'{a}->{b}')
    print('gaps:', gaps or 'none', '| last section', secs[-1]['no'])


if __name__ == '__main__':
    main()
