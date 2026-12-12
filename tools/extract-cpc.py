"""
Turn the official CPC PDF (Books/CPC Full Book - A190805.pdf, text as on 10 January 2026)
into structured data for The Lawyer's Diary: every Section and every Order with its Rules,
paragraph by paragraph, with state amendments kept apart.

Layout facts this relies on (checked by hand):
  - body text is Times 11pt; footnote reference numbers are 7pt (dropped);
  - page-bottom footnotes are 9pt, below a short separator line (dropped);
  - Section and Rule headings are bold "12A. Title.—" at the start of a line;
  - "ORDER XXXIX" / "PART I" lines are centred, with the title on the same or the next centred line;
  - italic centred lines are group headings ("Temporary injunctions");
  - "STATE AMENDMENT(S)" (bold, centred) starts state-specific text for the item above;
    that text sits at a slightly smaller indent (86pt) than the enacted text (90pt).
Lines are read one by one, because a text block can hold the end of one provision and the
start of the next.

Run:  python tools/extract-cpc.py      ->  server/data/cpc.json  (+ a short report)
"""
import json, re
from pathlib import Path

import fitz

ROOT = Path(__file__).resolve().parent.parent
PDF = ROOT / 'Books' / 'CPC Full Book - A190805.pdf'
OUT = ROOT / 'server' / 'data' / 'cpc.json'
BODY_FROM = 34          # 1-based page where the enacted text starts (after the tables of contents)

ROMAN = {'I': 1, 'V': 5, 'X': 10, 'L': 50, 'C': 100}
def roman(s):
    total, prev = 0, 0
    for ch in reversed(s):
        v = ROMAN[ch]
        total = total - v if v < prev else total + v
        prev = max(prev, v)
    return total

HEAD = re.compile(r'^\[?\s*(\d{1,3}[A-Z]{0,3})\s*\.\s*(?=[A-Z\[(\u201c\u0022\u0027])(.+?)\s*\.?\s*[\u2014\u2013]\s*(.*)$', re.S)
GONE = re.compile(r'^\[?\s*(\d{1,3}[A-Z]{0,3})\s*\.\s*\[?\s*(Repealed|Omitted)\.?\s*\]?\s*\.?\s*(.*)$', re.I | re.S)
ORDER = re.compile(r'^[\*\[\s]*ORDER\s+([IVXLC]+)(?:\s*-?\s*([A-Z])(?![A-Za-z]))?\s*\]?\s*(.*)$')
PART = re.compile(r'^PART\s+([IVXLC]+)\s*(.*)$')
REP = re.compile(r'^[\*\[\s]*(\d{1,3}[A-Z]{0,3})\s*\.\s*\[([^\]]+?)\.?\]\s*((?:Rep\.|Repealed|Omitted).*)$', re.S)
NUMSTART = re.compile(r'^[\*\[\s]*\d{1,3}[A-Z]{0,3}\s*\.(\s|$)')
STRUCT = re.compile(r'^(\(\w{1,5}\)|Provided|Explanation|Illustration|Exception|Note|\*)')


def order_key(no):
    m = re.match(r'(\d+)([A-Z]*)', no)
    return (int(m.group(1)), m.group(2))


def clean(t):
    t = t.replace(' ', ' ').replace('‘', "'").replace('’', "'").replace('�', '')
    t = re.sub(r'\s+', ' ', t)
    t = re.sub(r'\s+([,.;:)\]])', r'\1', t)
    t = re.sub(r'([(\[])\s+', r'\1', t)
    return t.strip()


def line_info(line):
    """Text of a line without 7pt footnote numbers; whether it starts in bold / is all italic; its x."""
    out, bold, x0, prev_x1, italic = [], None, None, None, True
    for s in line['spans']:
        txt = s['text']
        if s['size'] <= 7.6:                       # footnote reference number
            prev_x1 = s['bbox'][2]
            continue
        if txt.strip():
            if bold is None and txt.strip() not in ('[', '*', '* *', '***'):
                bold = bool(s['flags'] & 16)
            if x0 is None:
                x0 = s['bbox'][0]
            italic = italic and bool(s['flags'] & 2)
        if prev_x1 is not None and s['bbox'][0] - prev_x1 > 1.2 and out and not out[-1].endswith(' ') and not txt.startswith(' '):
            out.append(' ')
        out.append(txt)
        prev_x1 = s['bbox'][2]
    return clean(''.join(out)), bool(bold), x0 if x0 is not None else line['bbox'][0], italic


def lines_of(doc):
    for pno in range(BODY_FROM - 1, doc.page_count):
        page = doc[pno]
        mid = page.rect.width / 2
        seps = [d['rect'] for d in page.get_drawings() if d['rect'].height < 2 and 100 < d['rect'].width < 200 and d['rect'].x0 < 80]
        cut = min((r.y0 for r in seps), default=10_000)
        page_lines = []
        for bi, b in enumerate(page.get_text('dict')['blocks']):
            for li, line in enumerate(b.get('lines', [])):
                if line['bbox'][1] >= cut - 1:
                    continue
                spans = [s for s in line['spans'] if s['text'].strip()]
                if not spans:
                    continue
                if all(s['size'] <= 9.5 for s in spans) and line['bbox'][1] > 650 and not all(s['flags'] & 2 for s in spans):
                    continue                                    # footnote text without a separator
                text, bold, x0, italic = line_info(line)
                if not text or re.fullmatch(r'\d{1,3}', text):
                    continue                                    # page number
                x1 = line['bbox'][2]
                centred = x0 > 120 and abs((x0 + x1) / 2 - mid) < 45 and (x1 - x0) < 400
                page_lines.append({'page': pno + 1, 'block': (pno, bi), 'first': li == 0, 'text': text, 'bold': bold,
                                   'italic': italic, 'x0': x0, 'centred': centred})
        # a bold heading "18. Place of ... Courts are" can wrap: join it with the next lines until its dash
        i = 0
        while i < len(page_lines):
            ln = page_lines[i]
            if ln['bold'] and NUMSTART.match(ln['text']) and '—' not in ln['text'] and not REP.match(ln['text']):
                merged, j = ln, i + 1
                while j < len(page_lines) and j <= i + 40 and page_lines[j]['block'] == ln['block'] and '—' not in merged['text']:
                    merged = {**merged, 'text': clean(merged['text'] + ' ' + page_lines[j]['text'])}
                    j += 1
                if '—' in merged['text']:
                    yield merged
                    i = j
                    continue
            yield ln
            i += 1


PROPER = ['Supreme Court', 'High Court', 'Small Cause Courts', 'Court', 'Government', 'Constitution', 'Attorney General',
          'Advocate-General', 'India', 'Judicial Commissioner']


# Misprints in the source PDF, corrected to the enacted wording.
ERRATA = {'Injection to corporation binding on its officer': 'Injunction to corporation binding on its officer'}


def tidy_title(t):
    """Brackets balanced, stray marks removed, ALL-CAPS titles in sentence case."""
    t = ERRATA.get(t, t)
    t = clean(t.replace('***', '').replace('PROVINCIAL.', 'PROVINCIAL'))
    t = t.rstrip(' .')
    if t.startswith('[') and t.count('[') > t.count(']'):
        t = t[1:]
    if t.count('[') > t.count(']'):
        t += ']'
    if t.endswith(']') and t.count(']') > t.count('['):
        t = t[:-1]
    letters = [c for c in t if c.isalpha()]
    if letters and sum(c.isupper() for c in letters) / len(letters) > 0.8:
        t = t.lower()
        t = t[0].upper() + t[1:] if t[0].isalpha() else t[0] + t[1:2].upper() + t[2:]
    for w in PROPER:
        t = re.sub(r'\b' + re.escape(w.lower()) + r'\b', w, t)
    return t.strip()


def build():
    doc = fitz.open(PDF)
    items, sections, orders, preamble = {}, [], [], []
    st = {'part': 'PRELIMINARY', 'group': None, 'mode': 'sections', 'cur': None, 'order': None,
          'state': False, 'pending': None, 'last_block': None, 'last_x0': 0}

    def new_item(kind, no, title, first, page):
        st['state'] = False
        o = st['order']
        if kind == 'section':
            iid = f's-{no.lower()}'
            it = {'id': iid, 'kind': 'section', 'no': no, 'title': title, 'part': st['part'], 'group': st['group'], 'paras': [], 'state': [], 'page': page}
            sections.append(iid)
        else:
            iid = f"{o['id']}-r-{no.lower()}"
            it = {'id': iid, 'kind': 'rule', 'order': o['id'], 'no': no, 'title': title, 'group': st['group'], 'paras': [], 'state': [], 'page': page}
            o['rules'].append(iid)
        if iid in items:
            raise SystemExit(f'duplicate {iid} on page {page}')
        items[iid] = it
        if first:
            it['paras'].append(first)
        st['cur'] = it

    def add_text(ln):
        cur = st['cur']
        if cur is None:
            if st['mode'] == 'sections':
                preamble.append(ln['text'])
            return
        target = cur['state'][-1] if st['state'] and cur['state'] else cur['paras']
        new_block = ln['block'] != st['last_block']
        cont = target and target[-1] and not (STRUCT.match(ln['text']) and ln['x0'] > st['last_x0'] + 6)
        if new_block:
            # a new block is a new paragraph, unless it carries on a sentence broken across a page
            cont = bool(target) and ln['x0'] < 80 and target[-1][-1:] not in ('.', ':', ';', '—', ']') and not STRUCT.match(ln['text'])
        if cont:
            target[-1] = clean(target[-1] + ' ' + ln['text'])
        else:
            target.append(ln['text'])

    for ln in lines_of(doc):
        t = ln['text']
        if st['mode'] == 'done':
            break
        if st['mode'] == 'orders' and re.match(r'^APPENDIX\s+A\b', t):
            st['mode'] = 'done'
            continue
        if t.startswith('THE FIRST SCHEDULE'):
            st.update(mode='orders', cur=None, group=None, pending=None, state=False)
            continue
        if t.startswith('THE SECOND SCHEDULE'):
            st['mode'] = 'done'
            continue

        # title line after "ORDER XX" / "PART I"
        # (the line right after an Order heading is always its title; a wrapped second line is centred or italic)
        order_title = st['pending'] == 'order' and (not st.get('wrapped') or ln['centred'] or ln['italic'])
        part_title = st['pending'] == 'part' and not ln['italic'] and not ln['bold']
        if (order_title or part_title) and not ORDER.match(t) and not NUMSTART.match(t):
            title = t
            if st['pending'] == 'part':
                st['part'] = f"{st['part']} — {title}"
                st['pending'] = None
            else:
                st['order']['title'] = clean(f"{st['order']['title']} {title}")
                # a long title, or one ending mid-phrase ("...Suit on"), wraps onto a second line
                tail = t.rstrip(' ]').split()[-1].lower() if t.split() else ''
                more = len(t) > 75 or tail in ('on', 'in', 'of', 'and', 'or', 'to', 'the', 'by', 'against', 'for', 'with', 'as', 'at')
                st['pending'] = 'order' if more and not st.get('wrapped') else None
                st['wrapped'] = st['pending'] == 'order'
            st['last_block'] = ln['block']
            continue
        st['wrapped'] = False
        st['pending'] = None

        m = PART.match(t) if ln['centred'] and st['mode'] == 'sections' else None
        if m:
            st.update(part=f'PART {m.group(1)}', group=None, cur=None, state=False)
            if m.group(2):
                st['part'] += f" — {m.group(2).strip('[] ').rstrip('.')}"
            else:
                st['pending'] = 'part'
            st['last_block'] = ln['block']
            continue
        m = ORDER.match(t) if st['mode'] == 'orders' and ln['x0'] > 150 and not t.startswith(('“', '"')) else None
        if m:
            n, suffix = roman(m.group(1)), (m.group(2) or '')
            rest = m.group(3).strip()
            # "*" marks provisions inserted by the Commercial Courts Act, 2015 (they apply to commercial
            # disputes); Order XI exists twice: the general one and the commercial-court one.
            commercial = t.lstrip().startswith('*')
            o = {'id': f'o-{n}{suffix.lower()}', 'kind': 'order', 'no': m.group(1) + (f'-{suffix}' if suffix else ''), 'n': n,
                 'title': '', 'rules': [], 'page': ln['page'], 'commercial': commercial}
            if o['id'] in items and commercial:
                o['id'] += '-cc'
            if o['id'] in items:
                raise SystemExit(f"duplicate {o['id']} on page {ln['page']}")
            items[o['id']] = o
            orders.append(o['id'])
            st.update(order=o, group=None, cur=None, state=False)
            head = HEAD.search(rest)
            if rest:
                # title on the same line, sometimes followed by the first rule
                cut_at = re.search(r'\s1\.\s', rest)
                o['title'] = clean((rest[:cut_at.start()] if cut_at else rest).strip('[] ').rstrip('.'))
                if cut_at:
                    hm = HEAD.match(rest[cut_at.start() + 1:])
                    if hm:
                        new_item('rule', hm.group(1), clean(hm.group(2)).rstrip('.'), clean(hm.group(3)), ln['page'])
            else:
                st['pending'] = 'order'
            st['last_block'] = ln['block']
            continue
        if re.match(r'^STATE AMENDMENTS?\b', t) and ln['bold']:
            st['state'] = True
            if st['cur'] is not None:
                st['cur']['state'].append([])
            st['last_block'] = ln['block']
            continue
        if ln['centred'] and ln['italic'] and len(t) < 120 and not st['state'] and re.search('[A-Za-z]', t):
            st['group'] = t.rstrip('.')
            st['last_block'] = ln['block']
            continue

        opens = ln['bold'] or ln['first'] or ln['x0'] >= 85
        rep = REP.match(t) if opens and ln['x0'] < 130 else None
        head = HEAD.match(t) if not rep and opens and ln['x0'] < 130 and len(t.split('—')[0]) < 220 else None
        gone = GONE.match(t) if not (rep or head) and ln['x0'] < 130 else None
        found = rep or head or gone
        if found and (st['mode'] == 'sections' or st['order'] is not None):
            no = found.group(1)
            cur = st['cur']
            forward = cur is None or order_key(no) > order_key(cur['no'])
            # inside a state amendment, a quoted or state-inserted ("35AA") heading is the state's text
            plain = not t.startswith(('“', '"')) and (not st['state'] or ln['x0'] >= 88 or not order_key(no)[1])
            if forward and plain:
                kind = 'section' if st['mode'] == 'sections' else 'rule'
                if rep:
                    new_item(kind, no, clean(rep.group(2)).rstrip('.'), clean(rep.group(3)), ln['page'])
                    st['cur']['repealed'] = True
                elif head:
                    new_item(kind, no, clean(head.group(2)).rstrip('.'), clean(head.group(3)), ln['page'])
                else:
                    new_item(kind, no, f'[{gone.group(2).capitalize()}]', clean(gone.group(3)), ln['page'])
                    st['cur']['repealed'] = True
                st['last_block'], st['last_x0'] = ln['block'], ln['x0']
                continue

        add_text(ln)
        st['last_block'], st['last_x0'] = ln['block'], ln['x0']

    for iid in list(items):
        it = items[iid]
        if it['kind'] != 'order':
            it['state'] = [s for s in it['state'] if s]
        it['title'] = tidy_title(it['title'])
        if it['kind'] == 'section':
            head, _, rest = it['part'].partition(' \u2014 ')
            head = 'Preliminary' if head == 'PRELIMINARY' else head.replace('PART', 'Part')
            if head == 'Part IX':
                rest = 'Special provisions relating to the High Courts [not being the Court of a Judicial Commissioner]'
            it['part'] = f"{head} \u2014 {tidy_title(rest)}" if rest else head
    return {
        'title': 'The Code of Civil Procedure, 1908',
        'act': 'Act No. 5 of 1908',
        'asOn': '10 January 2026',
        'source': 'Official text published by the Legislative Department, Government of India (India Code), as on 10 January 2026.',
        'preamble': preamble,
        'sections': sections,
        'orders': orders,
        'items': items,
    }


def report(data):
    it = data['items']
    nums = sorted({order_key(it[s]['no'])[0] for s in data['sections']})
    rules = sum(len(it[o]['rules']) for o in data['orders'])
    print(f"sections {len(data['sections'])}, orders {len(data['orders'])}, rules {rules}")
    print('section numbers missing in 1..158:', [i for i in range(1, 159) if i not in nums] or 'none')
    print('orders:', ' '.join(it[o]['no'] for o in data['orders']))
    empty = [i for i, x in it.items() if x['kind'] != 'order' and not x['paras'] and not x['title'].startswith('[')]
    print('items with no text:', empty[:20] or 'none')
    untitled = [it[o]['no'] for o in data['orders'] if not it[o]['title']]
    print('orders without a title:', untitled or 'none')


if __name__ == '__main__':
    data = build()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    report(data)
    print(f'{OUT.stat().st_size // 1024} KB')
