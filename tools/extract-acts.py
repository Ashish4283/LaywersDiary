"""
Turn the bare-act PDFs in Books/ into structured data for the law library of The Lawyer's Diary
(server/data/acts/<id>.json), the way tools/extract-cpc.py does for the CPC.

Three layouts are read:
  - India Code / Legislative Department PDFs (the Limitation Act, the Indian Evidence Act and, when
    downloaded, the Motor Vehicles, Court-fees and Companies Acts): bold "12A. Title.—" headings,
    centred PART / CHAPTER lines, 7pt footnote numbers and 9pt footnotes under a separator line.
    The Limitation Act's Schedule is a three-column table (description, period, starting point)
    and is read by column position.
  - The Gazette of India text of the Bharatiya Nyaya Sanhita, 2023 (Act 45 of 2023, as published
    on 25 December 2023): section titles are marginal notes in 8pt beside the section.
  - The Delhi Police Academy "BNS Handbook" (Edition II, May 2024): the IPC -> BNS table with the
    heading, nature of the offence and punishment, used for the IPC converter.

Run:  python tools/extract-acts.py [lim bns iea mva cfa ca]   ->  server/data/acts/*.json (+ a report)
"""
import json, re, sys
from pathlib import Path

import fitz

ROOT = Path(__file__).resolve().parent.parent
BOOKS = ROOT / 'Books'
OUT = ROOT / 'server' / 'data' / 'acts'

DASH = r'(?:\s*[—–]+\s*|\s*-{2}\s*)'      # "—", "––", "–", "--"
WORDNUM = {'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5, 'six': 6, 'seven': 7, 'eight': 8, 'nine': 9, 'ten': 10,
           'eleven': 11, 'twelve': 12, 'fifteen': 15, 'twenty': 20, 'thirty': 30, 'forty-five': 45, 'sixty': 60, 'ninety': 90,
           'one hundred and twenty': 120}


def clean(t):
    t = (t.replace(' ', ' ').replace('‘', "'").replace('’', "'").replace('�', '')
         .replace('―', '“').replace('‖', '”').replace('‟', "'").replace('„', '"')
         .replace('‐', '-').replace('‑', '-').replace('­', ''))
    t = re.sub(r'[–—]{2,}', '—', t)            # "––" -> "—"
    t = re.sub(r'\s+', ' ', t)
    t = re.sub(r'\s+([,.;:)\]])', r'\1', t)
    t = re.sub(r'([(\[])\s+', r'\1', t)
    t = re.sub(r'\s*—\s*', '—', t)
    return t.strip()


def sentence_case(t):
    letters = [c for c in t if c.isalpha()]
    if letters and sum(c.isupper() for c in letters) / len(letters) > 0.8:
        t = t.lower()
        i = next((k for k, c in enumerate(t) if c.isalpha()), 0)
        t = t[:i] + t[i].upper() + t[i + 1:]
        for w in ('India', 'Government', 'Central Government', 'State Government', 'Court', 'Supreme Court', 'High Court',
                  'Code', 'Parliament', 'Constitution', 'Sanhita', 'Act', 'Schedule', 'Tribunal', 'Claims Tribunal', 'Collector',
                  'Union', 'Hindu', 'Muslim', 'Registrar', 'Board', 'Tribunals', 'National Company Law Tribunal', 'Appellate Tribunal'):
            t = re.sub(r'\b' + re.escape(w.lower()) + r'\b', w, t)
    return t


ERRATA = {'serivent': 'servient'}          # misprints in the source PDFs, corrected to the enacted wording


def tidy_title(t):
    for bad, good in ERRATA.items():
        t = t.replace(bad, good)
    t = clean(t.replace('***', '')).rstrip(' .')
    if t.startswith('[') and t.count('[') > t.count(']'):
        t = t[1:]
    if t.count('[') > t.count(']'):
        t += ']'
    if t.endswith(']') and t.count(']') > t.count('['):
        t = t[:-1]
    return sentence_case(t).strip()


def no_key(no):
    m = re.match(r'(\d+)([A-Z]*)', no)
    return (int(m.group(1)), m.group(2)) if m else (0, '')


# ------------------------------------------------------------------------------------- India Code
def line_info(line, ref_size=7.6):
    """Text of a line without footnote reference numbers; whether it starts in bold / is all italic; its x."""
    out, bold, x0, prev_x1, italic = [], None, None, None, True
    bold_run, in_run = [], True
    for s in line['spans']:
        txt = s['text']
        if s['size'] <= ref_size and re.fullmatch(r'\s*\d{1,3}\s*\*?\s*|\s*\*+\s*', txt):
            prev_x1 = s['bbox'][2]
            continue
        is_bold = bool(s['flags'] & 16) or 'Bold' in s['font']
        if txt.strip():
            if bold is None and txt.strip() not in ('[', '*', '* *', '***'):
                bold = is_bold
            if x0 is None:
                x0 = s['bbox'][0]
            italic = italic and (bool(s['flags'] & 2) or 'Italic' in s['font'])
            if not is_bold and txt.strip() not in ('[', ']'):
                in_run = False
        if prev_x1 is not None and s['bbox'][0] - prev_x1 > 1.2 and out and not out[-1].endswith(' ') and not txt.startswith(' '):
            out.append(' ')
            if in_run:
                bold_run.append(' ')
        out.append(txt)
        if in_run:
            bold_run.append(txt)
        prev_x1 = s['bbox'][2]
    line['_bold_run'] = clean(''.join(bold_run)) if bold else ''
    raw = ''.join(out).strip()
    if '  ' in raw and re.fullmatch(r'(?:\S {1,4})+\S', raw):      # 'O F   N O T I N G' -> 'OF NOTING'
        out = [' '.join(w.replace(' ', '') for w in re.split(r'\s{2,}', raw))]
    return clean(''.join(out)), bool(bold), x0 if x0 is not None else line['bbox'][0], italic


def page_lines(page, pno, body_size=10.0):
    """Lines of an India Code page above the footnotes, in reading order (top to bottom)."""
    mid = page.rect.width / 2
    seps = [d['rect'] for d in page.get_drawings()
            if d['rect'].height < 2.5 and 90 < d['rect'].width < 240 and d['rect'].y0 > page.rect.height * 0.35]
    cut = min((r.y0 for r in seps), default=10_000)
    out = []
    for bi, b in enumerate(page.get_text('dict')['blocks']):
        for li, line in enumerate(b.get('lines', [])):
            if line['bbox'][1] >= cut - 1:
                continue
            spans = [s for s in line['spans'] if s['text'].strip()]
            if not spans:
                continue
            if all(s['size'] < body_size - 0.6 for s in spans) and line['bbox'][1] > page.rect.height * 0.72 \
                    and not all(s['flags'] & 2 for s in spans):
                continue                                # footnote text without a separator
            text, bold, x0, italic = line_info(line)
            if not text or re.fullmatch(r'\d{1,3}', text):
                continue                                # page number
            x1 = line['bbox'][2]
            centred = x0 > 110 and abs((x0 + x1) / 2 - mid) < 45 and (x1 - x0) < 420
            out.append({'page': pno + 1, 'block': (pno, bi), 'first': li == 0, 'text': text, 'bold': bold, 'italic': italic,
                        'x0': x0, 'x1': x1, 'y': line['bbox'][1], 'centred': centred, 'bold_run': line.get('_bold_run', '')})
    out.sort(key=lambda l: (round(l['y']), l['x0']))
    return out


HEAD = re.compile(r'^\[?\s*(\d{1,3}[A-Z]{0,3})\s*\.\s*(?=[A-Z\[(“"\'])(.+?)\s*\.?' + DASH + r'(.*)$', re.S)
REP = re.compile(r'^[\*\[\s]*(\d{1,3}[A-Z]{0,3})\s*\.\s*\[([^\]]+?)\.?\]\s*\.?' + r'(?:' + DASH + r')?\s*((?:Rep\.|Repealed|Omitted).*)$', re.S | re.I)
GONE = re.compile(r'^\[?\s*(\d{1,3}[A-Z]{0,3})\s*\.\s*\[?\s*(Repealed|Omitted)\.?\s*\]?\s*\.?\s*(.*)$', re.I | re.S)
NUMSTART = re.compile(r'^[\*\[\s]*\d{1,3}[A-Z]{0,3}\s*\.(\s|$)')
STRUCT = re.compile(r'^(\(\w{1,5}\)|Provided|Explanation|Illustration|Exception|Note|\*|[“"](?=[A-Z]))')
CHAPTER = re.compile(r'^[*\[\s]*CHAPTER\s+([IVXLC]+[A-Z]?)\b\.?\s*(?:' + DASH + r'|\.)?\s*(.*)$')
PART = re.compile(r'^[*\[\s]*PART\s+([IVXLC]+[A-Z]?)\b\.?\s*(?:' + DASH + r'|\.)?\s*(.*)$')


def india_code_sections(pdf, first_page, stop=None, skip=None):
    """Sections of an India Code act: [{id, kind, no, title, part, chapter, group, paras, state, page, repealed}]."""
    doc = fitz.open(pdf)
    items, order = {}, []
    st = {'part': None, 'chapter': None, 'group': None, 'cur': None, 'state': False, 'pending': None,
          'last_block': None, 'last_x0': 0, 'last_y': 0, 'last_page': 0}

    def heading_title():
        bits = [b for b in (st['part'], st['chapter']) if b]
        return ' · '.join(bits)

    def new_item(no, title, first, page, repealed=False):
        iid = f's-{no.lower()}'
        if iid in items:
            raise SystemExit(f'duplicate {iid} on page {page}')
        it = {'id': iid, 'kind': 'section', 'no': no, 'title': tidy_title(title), 'part': st['part'], 'chapter': st['chapter'],
              'group': st['group'], 'paras': [], 'state': [], 'page': page}
        if repealed:
            it['repealed'] = True
        if first:
            it['paras'].append(first)
        items[iid] = it
        order.append(iid)
        st['cur'] = it
        st['state'] = False

    def add_text(ln):
        cur = st['cur']
        if cur is None:
            return
        if st.get('await_title'):
            st['title_buf'] = clean(f"{st.get('title_buf', '')} {ln['text']}")
            parts = re.split(DASH, st['title_buf'], maxsplit=1)
            if len(parts) == 2 or len(st['title_buf']) > 260:
                st['await_title'] = False
                cur['title'] = tidy_title(parts[0])
                if len(parts) == 2 and parts[1].strip():
                    cur['paras'].append(clean(parts[1]))
                st['title_buf'] = ''
            return
        target = cur['state'][-1] if st['state'] and cur['state'] else cur['paras']
        new_block = ln['block'] != st['last_block']
        gap = ln['page'] == st['last_page'] and ln['y'] - st['last_y'] > 16 and bool(target) and target[-1][-1:] in ('.', ':', ';', '—', ']')
        cont = bool(target) and not (STRUCT.match(ln['text']) and ln['x0'] > st['last_x0'] + 6) and not gap
        if ln['x0'] >= 85 and not STRUCT.match(ln['text']) and target and target[-1][-1:] in ('.', ':', ';', '—') and not gap:
            cont = ln['x0'] < st['last_x0'] + 6       # a first-line indent after a full stop opens a paragraph
        if new_block and ln['page'] != st['last_page']:
            cont = bool(target) and ln['x0'] < 85 and target[-1][-1:] not in ('.', ':', ';', '—', ']') and not STRUCT.match(ln['text'])
        if cont and target:
            target[-1] = clean(target[-1] + ' ' + ln['text'])
        else:
            target.append(ln['text'])

    for pno in range(first_page - 1, doc.page_count):
        lines = page_lines(doc[pno], pno)
        i = 0
        while i < len(lines):
            ln = lines[i]
            t = ln['text']
            if stop and stop(t, ln):
                return items, order
            if skip and skip(t, ln):
                i += 1
                continue
            # a bold heading can wrap: join it with the next lines until its dash
            if ln['bold'] and NUMSTART.match(t) and not re.search(DASH, t) and not REP.match(t) and not GONE.match(t):
                merged, j = t, i + 1
                while j < len(lines) and j <= i + 6 and not re.search(DASH, merged):
                    merged = clean(merged + ' ' + lines[j]['text'])
                    j += 1
                if re.search(DASH, merged) and HEAD.match(merged):
                    ln = {**ln, 'text': merged}
                    t = merged
                    i = j - 1
            i += 1

            # titles after a centred PART / CHAPTER line
            if st['pending'] and ln['centred'] and not CHAPTER.match(t) and not PART.match(t) and not NUMSTART.match(t):
                key = st['pending']
                st[key] = clean(f"{st[key]} — {sentence_case(t.rstrip('.'))}")
                st['pending'] = None
                st['last_block'], st['last_page'], st['last_y'] = ln['block'], ln['page'], ln['y']
                continue
            st['pending'] = None
            m = PART.match(t) if ln['centred'] else None
            if m:
                st.update(part=f'Part {m.group(1)}', chapter=None, group=None, cur=None, state=False)
                rest = m.group(2).strip(' .—')
                if rest:
                    st['part'] += f' — {sentence_case(rest)}'
                else:
                    st['pending'] = 'part'
                continue
            m = CHAPTER.match(t) if ln['centred'] or ln['x0'] > 150 else None
            if m:
                st.update(chapter=f'Chapter {m.group(1)}', group=None, cur=None, state=False)
                rest = m.group(2).strip(' .—')
                if rest:
                    st['chapter'] += f' — {sentence_case(rest)}'
                else:
                    st['pending'] = 'chapter'
                continue
            if re.match(r'^STATE AMENDMENTS?\b', t) and ln['bold']:
                st['state'] = True
                if st['cur'] is not None:
                    st['cur']['state'].append([])
                continue
            if ln['centred'] and len(t) < 110 and not st['state'] and re.search('[A-Za-z]', t) and not NUMSTART.match(t) \
                    and not STRUCT.match(t) and (ln['italic'] or t.upper() == t) and not t.startswith(('Illustration', 'Explanation', 'Exception')):
                st['group'] = sentence_case(t.rstrip('.'))
                continue

            opens = ln['bold'] or ln['x0'] >= 85
            rep = REP.match(t) if opens and ln['x0'] < 130 else None
            head = HEAD.match(t) if not rep and ln['bold'] and ln['x0'] < 130 and len(re.split(DASH, t)[0]) < 260 else None
            gone = GONE.match(t) if not (rep or head) and opens and ln['x0'] < 130 else None
            found = rep or head or gone
            lone = re.match(r'^\[?\s*(\d{1,3}[A-Z]{0,3})\s*\.$', t) if not found and ln['bold'] and ln['x0'] < 130 else None
            if lone and (st['cur'] is None or no_key(lone.group(1)) > no_key(st['cur']['no'])):
                new_item(lone.group(1), '', '', ln['page'])
                st['await_title'] = True
                st['last_block'], st['last_x0'], st['last_y'], st['last_page'] = ln['block'], ln['x0'], ln['y'], ln['page']
                continue
            # an inserted section printed without bold: "[148. Title.—" right after section 147
            if not found and not ln['bold'] and t.startswith('[') and ln['x0'] >= 85 and st['cur'] is not None:
                h2 = HEAD.match(t)
                if h2 and no_key(h2.group(1))[0] == no_key(st['cur']['no'])[0] + 1:
                    head = found = h2
            bare = None
            if not found and ln['bold'] and ln['x0'] < 130 and NUMSTART.match(t) and ln.get('bold_run'):
                bare = re.match(r'^\[?\s*(\d{1,3}[A-Z]{0,3})\s*\.\s*([A-Z\[(].{3,250}?)\.?\s*$', ln['bold_run'])
                if bare:
                    found = bare
            if found:
                no = found.group(1)
                cur = st['cur']
                forward = cur is None or no_key(no) > no_key(cur['no'])
                plain = not t.startswith(('“', '"')) and (not st['state'] or ln['x0'] >= 88 or not no_key(no)[1])
                if forward and plain:
                    if rep:
                        new_item(no, rep.group(2), clean(rep.group(3)), ln['page'], True)
                    elif head:
                        new_item(no, head.group(2), clean(head.group(3)), ln['page'])
                    elif bare:
                        new_item(no, bare.group(2), clean(t[len(ln['bold_run']):]), ln['page'])
                    else:
                        new_item(no, f'[{gone.group(2).capitalize()}]', clean(gone.group(3)), ln['page'], True)
                    st['last_block'], st['last_x0'], st['last_y'], st['last_page'] = ln['block'], ln['x0'], ln['y'], ln['page']
                    continue
            add_text(ln)
            st['last_block'], st['last_x0'], st['last_y'], st['last_page'] = ln['block'], ln['x0'], ln['y'], ln['page']
    return items, order


def outline_of(items, order):
    groups = []
    for sid in order:
        s = items[sid]
        title = ' · '.join(spaced(x) for x in (s.get('part'), s.get('chapter')) if x) or s.get('group') or 'Preliminary'
        if not groups or groups[-1]['title'] != title:
            groups.append({'title': title, 'items': []})
        groups[-1]['items'].append(sid)
    return groups


def spaced(t):
    return re.sub(r'\s*—\s*', ' — ', t) if t else t


def finish(items):
    for it in items.values():
        for k in ('part', 'chapter'):
            if it.get(k):
                it[k] = spaced(it[k])
        it['state'] = [s for s in it.get('state', []) if s]
        it['paras'] = [p for p in it['paras'] if p.strip()]
        for k in ('part', 'chapter', 'group'):
            if not it.get(k):
                it.pop(k, None)


# ------------------------------------------------------------------------- the Limitation Act
def duration(text):
    """'Three years.' -> {'y': 3}; 'Ninety days' -> {'d': 90}; 'Six months' -> {'m': 6}; None when not a plain period."""
    t = text.lower().strip(' .[]1234567890').replace('—', ' ')
    m = re.match(r'^(?:\d\s*)?\[?\s*([a-z\- ]+?)\s+(day|days|month|months|year|years)\b', t)
    if not m:
        return None
    n = WORDNUM.get(m.group(1).strip())
    if not n:
        return None
    unit = m.group(2)[0]
    return {unit: n}


def limitation():
    pdf = BOOKS / 'THE INDIAN LIMITATION ACT.pdf'
    items, order = india_code_sections(pdf, 3, stop=lambda t, ln: t.startswith('THE SCHEDULE'))
    finish(items)
    doc = fitz.open(pdf)
    sched_from = next(p for p in range(doc.page_count) if doc[p].get_text().lstrip().split('\n', 2)[1].strip().startswith('THE SCHEDULE')
                      or 'THE SCHEDULE \n(PERIODS OF LIMITATION)' in doc[p].get_text())

    # every line of the table, by column
    rows = []
    for pno in range(sched_from, doc.page_count):
        page = doc[pno]
        for ln in page_lines(page, pno, body_size=10.5):
            t = ln['text']
            if t in ('Description of suit', 'Period of limitation', 'Time from which period begins to run', 'THE SCHEDULE',
                     '(PERIODS OF LIMITATION)', '[See sections 2(j) and 3]'):
                continue
            col = 0 if ln['x0'] < 265 else 1 if ln['x0'] < 350 else 2
            if ln['centred'] and re.search(r'DIVISION|^PART\s', t):
                col = -1
            rows.append({**ln, 'col': col})

    divisions, articles, cur_div, cur_part = [], {}, None, None
    art = None
    in_expl = False

    def open_entry(label, text, ln, page_entries):
        e = {'label': label, 'desc': [text], 'period': [], 'from': [], 'page': ln['page'], 'y': ln['y']}
        art['rows'].append(e)
        page_entries.append(e)
        return e

    by_page = {}
    for ln in rows:
        by_page.setdefault(ln['page'], []).append(ln)
    for page in sorted(by_page):
        lines = by_page[page]
        # the entry still open from the previous page receives this page's first period / start lines
        page_entries = [{'_carry': art['rows'][-1], 'y': -1}] if art and art['rows'] else []
        # pass 1: articles, their sub-rows and descriptions (column 1), divisions and parts
        for ln in lines:
            t = ln['text']
            if ln['col'] == -1:
                if 'DIVISION' in t:
                    word = t.split('DIVISION')[0].strip().title()
                    cur_div = {'title': f"{word} Division — {t.split('—')[-1].strip().title()}", 'parts': []}
                    divisions.append(cur_div)
                    cur_part = None
                else:
                    m = re.match(r'^PART\s+([IVX]+)\.?\s*—?\s*(.*)$', t)
                    cur_part = {'title': f"Part {m.group(1)} — {sentence_case(m.group(2))}", 'items': []}
                    cur_div['parts'].append(cur_part)
                continue
            if ln['col'] != 0:
                continue
            m = re.match(r'^(\d{1,3})\.\s*(.*)$', t)
            if m and ln['x0'] < 90 and (not art or int(m.group(1)) == int(art['no']) + 1):
                if cur_part is None:
                    cur_part = {'title': None, 'items': []}
                    cur_div['parts'].append(cur_part)
                aid = f"a-{m.group(1)}"
                art = {'id': aid, 'kind': 'article', 'no': m.group(1), 'division': cur_div['title'],
                       'part': cur_part['title'], 'rows': [], 'page': ln['page']}
                articles[aid] = art
                cur_part['items'].append(aid)
                in_expl = False
                open_entry(None, m.group(2), ln, page_entries)
                continue
            if not art:
                continue
            target = art['rows'][-1]
            if t.startswith('Explanation') or t.startswith('Provided'):
                in_expl = True
                target['desc'].append(t)
                continue
            m = re.match(r'^\(([a-z]|i{1,3}|iv|v|vi{0,3})\)\s*(.*)$', t)
            if m and ln['x0'] >= 95 and not in_expl:
                open_entry(f'({m.group(1)})', m.group(2), ln, page_entries)
                continue
            if in_expl and m:
                target['desc'].append(t)                        # a clause of the explanation
            else:
                target['desc'][-1] = clean(target['desc'][-1] + ' ' + t)
        # pass 2: period (column 2) and starting point (column 3) go to the entry opened at or above the line
        for ln in lines:
            if ln['col'] not in (1, 2) or not page_entries:
                continue
            t = ln['text']
            cands = [e for e in page_entries if e['y'] <= ln['y'] + 3]
            e = cands[-1] if cands else page_entries[0]
            e = e.get('_carry', e)
            key = 'period' if ln['col'] == 1 else 'from'
            if key == 'from' and e['from'] and (t.startswith('Provided') or t.startswith('Explanation')):
                e['from'].append(t)
            elif e[key]:
                e[key][-1] = clean(e[key][-1] + ' ' + t)
            else:
                e[key].append(t)

    # tidy: an article whose first row only introduces sub-rows ("Under the Code ...—") keeps it as its intro;
    # a sub-row without a period ("(b) by the ward's legal representative—") heads the sub-rows below it
    for a in articles.values():
        first = a['rows'][0]
        out = []
        for r in a['rows']:
            period = clean(' '.join(r['period'])).replace('[', '').replace(']', '')
            frm = clean(' '.join(r['from'][:1])).replace('[When]', 'When') if r['from'] else ''
            row = {'label': r['label'], 'desc': clean(r['desc'][0]), 'period': period, 'from': frm,
                   'dur': duration(period) if period else None}
            extra = [clean(x) for x in r['desc'][1:]] + [clean(x) for x in r['from'][1:]]
            if extra:
                row['notes'] = extra
            if r is first and not period and len(a['rows']) > 1:
                a['intro'] = row['desc']
                if extra:
                    a['notes'] = extra
                continue
            if not period:
                row['head'] = True
            out.append(row)
        a['rows'] = out
        a['paras'] = ([a['intro']] if a.get('intro') else []) + \
            [x for r in out for x in ([f"{r['label'] + ' ' if r['label'] else ''}{r['desc']}"] + r.get('notes', []))] + a.get('notes', [])
        a['title'] = re.sub(r'^\d+\.\s*', '', (a.get('intro') or out[0]['desc'])).rstrip(',—;. ')
        a['title'] = re.split(r',?—\(a\)', a['title'])[0].rstrip(',— ')
    for dv in divisions:
        for p in dv['parts']:
            p['title'] = p['title'] or dv['title']

    items.update(articles)
    data = {
        'id': 'lim', 'title': 'The Limitation Act, 1963', 'short': 'Limitation Act', 'hi': 'परिसीमा अधिनियम, 1963', 'act': 'Act No. 36 of 1963',
        'asOn': '2016 (India Code edition)',
        'source': 'Official text published by the Legislative Department, Government of India (India Code).',
        'outline': outline_of(items, order),
        'schedule': {'title': 'The Schedule — Periods of limitation', 'divisions': divisions},
        'items': items,
    }
    return data


# ------------------------------------------------------------------- the Indian Evidence Act
def evidence():
    pdf = Path(sys.argv[0]).resolve().parent.parent / 'Books' / 'The Indian Evidence Act 1872 (India Code).pdf'
    if not pdf.exists():
        return None
    doc = fitz.open(pdf)
    first = next(p for p in range(doc.page_count) if 'ACT NO. 1 OF 1872' in re.sub(r'\s+', ' ', doc[p].get_text().upper()))
    items, order = india_code_sections(pdf, first + 1, stop=lambda t, ln: bool(re.match(r'^THE (FIRST )?SCHEDULE', t)))
    finish(items)
    return {
        'id': 'iea', 'title': 'The Indian Evidence Act, 1872', 'short': 'Evidence Act', 'hi': 'भारतीय साक्ष्य अधिनियम, 1872', 'act': 'Act No. 1 of 1872',
        'asOn': '2017 (India Code edition)',
        'source': 'Official text published by the Legislative Department, Government of India (India Code).',
        'note': 'Repealed and replaced by the Bharatiya Sakshya Adhiniyam, 2023 from 1 July 2024. Proceedings pending on that date continue under this Act (section 170 of the Adhiniyam).',
        'outline': outline_of(items, order),
        'items': items,
    }


# ---------------------------------------------------------------- the Bharatiya Nyaya Sanhita
def gazette_sections(name='The Bharatiya Nyaya Sanhita 2023 (Gazette).pdf', stop=None):
    pdf = BOOKS / name
    doc = fitz.open(pdf)
    items, order = {}, []
    st = {'chapter': None, 'group': None, 'cur': None, 'pending': False, 'fx': None}
    notes = []            # (page, y, text) marginal notes
    body = []
    for pno in range(doc.page_count):
        page = doc[pno]
        for b in page.get_text('dict')['blocks']:
            for line in b.get('lines', []):
                spans = [s for s in line['spans'] if s['text'].strip()]
                if not spans:
                    continue
                text = clean(''.join(s['text'] for s in line['spans']))
                x0, y = line['bbox'][0], line['bbox'][1]
                size = max(s['size'] for s in spans)
                if size < 9 and (x0 > 480 or x0 < 110):
                    notes.append({'page': pno, 'y': y, 'x0': x0, 'text': text})
                    continue
                if size < 9 or y > 790 or re.search(r'[ऀ-ॿ]', text) or 'GAZETTE OF INDIA' in text.upper():
                    continue
                if re.fullmatch(r'\d{1,3}', text) or re.match(r'^(THE GAZETTE|SEC\. 1\]|\[PART II)', text):
                    continue
                bold = any(s['flags'] & 16 or 'Bold' in s['font'] for s in spans[:1])
                italic = all(s['flags'] & 2 or 'Italic' in s['font'] for s in spans)
                body.append({'page': pno, 'y': y, 'x0': x0, 'x1': line['bbox'][2], 'text': text, 'bold': bold, 'italic': italic})
    body.sort(key=lambda l: (l['page'], round(l['y']), l['x0']))

    # section titles: the marginal note beside the section's first line, with its continuation lines
    notes.sort(key=lambda n: (n['page'], n['y']))

    def note_at(page, y):
        out, last = [], None
        for n in notes:
            if n['page'] != page or n['y'] < y - 4:
                continue
            if last is None and n['y'] > y + 6:
                break
            if last is not None and n['y'] - last > 14.5:
                break
            if re.fullmatch(r'(\d+ of \d{4}\.?\s*)+', n['text']) or re.fullmatch(r'[\d ,]+of \d{4}\.?', n['text']):
                if last is None:
                    continue
                break
            out.append(n['text'])
            last = n['y']
        return clean(' '.join(out))

    started = False
    mid = 297
    for i, ln in enumerate(body):
        t = ln['text']
        if not started:
            if re.match(r'^CHAPTER\s*I$', t) and ln['x0'] > 200:
                started = True
            else:
                continue
        if t.startswith('————') or re.match(r'^[—–_\-]{4,}$', t) or re.match(r'^(DR\.|Secretary to the Govt)', t) or (stop and re.match(stop, t)):
            break
        centred = abs((ln['x0'] + ln['x1']) / 2 - mid) < 40 and ln['x0'] > 160
        m = re.match(r'^CHAPTER\s*([IVXLC]+)$', t)
        if m and centred:
            st.update(chapter=f'Chapter {m.group(1)}', group=None, cur=None, pending=True)
            continue
        if st['pending'] and centred:
            st['chapter'] += f" — {sentence_case(t.rstrip('.'))}"
            st['pending'] = False
            continue
        st['pending'] = False
        if centred and ln['italic'] and not re.match(r'^Illustrations?\.?$', t):
            st['group'] = t.rstrip('.')
            continue
        m = re.match(r'^(\d{1,3})\.\s*(.*)$', t)
        if m and ln['bold'] and 130 <= ln['x0'] <= 150:
            no = m.group(1)
            if st['cur'] is None or int(no) == int(st['cur']['no']) + 1:
                iid = f's-{no}'
                title = note_at(ln['page'], ln['y'])
                it = {'id': iid, 'kind': 'section', 'no': no, 'title': tidy_title(title) if title else '', 'chapter': st['chapter'],
                      'group': st['group'], 'paras': [m.group(2)] if m.group(2) else [], 'state': [], 'page': ln['page'] + 1}
                items[iid] = it
                order.append(iid)
                st['cur'] = it
                st['fx'] = ln['x0']
                continue
        cur = st['cur']
        if cur is None:
            continue
        if centred and re.match(r'^Illustrations?\.?$', t):
            cur['paras'].append(t)
            st['fx'] = None
            continue
        # a line that sits one indent step left of the paragraph's first line carries it on
        if cur['paras'] and st['fx'] is not None and abs(ln['x0'] - (st['fx'] - 24)) < 4:
            cur['paras'][-1] = clean(cur['paras'][-1] + ' ' + t)
            continue
        if cur['paras'] and st['fx'] is not None and ln['x0'] < st['fx'] - 30:
            cur['paras'][-1] = clean(cur['paras'][-1] + ' ' + t)
            continue
        cur['paras'].append(t)
        st['fx'] = ln['x0']
    finish(items)
    return items, order


def joined(a, b):
    """Two wrapped lines of a table cell: 'imprison-' + 'ment' -> 'imprisonment', 'Non-' + 'bailable' -> 'Non-bailable'."""
    a, b = a.rstrip(), b.strip()
    if not a:
        return b
    if a.endswith('-'):
        return a[:-1] + b if re.search(r'[a-z]{2}-$', a) and b[:1].islower() else a + b
    return f'{a} {b}'


IPC_NO = re.compile(r'^(\d{1,3})(?:\s*-?\s*([A-Z]{1,2}))?(?:\s*\((\d)\))?(?:\s*/\s*\(\d\))*\s*,?$')
BNS_NO = re.compile(r'^(NA|---|\d{1,3}(?:\s*\(\d+\))*(?:\s*\([a-z]+\))?)\s*(.*)$')


def bns_handbook():
    """IPC -> BNS rows from the Delhi Police BNS Handbook: ipc, bns, heading, nature, punishment."""
    pdf = BOOKS / 'BNS Bare Act.pdf'
    doc = fitz.open(pdf)
    rows = []
    for pno in range(14, 77):
        page = doc[pno]
        lines, heads = [], {}
        for b in page.get_text('dict')['blocks']:
            for line in b.get('lines', []):
                spans = [s for s in line['spans'] if s['text'].strip()]
                if not spans:
                    continue
                tx = clean(''.join(s['text'] for s in line['spans']))
                if tx in ('IPC', 'BNS', 'Punishment'):
                    heads[tx] = line['bbox'][0]
                if spans[0]['size'] < 13 or 'Bold' in spans[0]['font']:
                    continue
                lines.append({'x0': line['bbox'][0], 'y': line['bbox'][1], 'text': tx.replace(chr(92), '').strip()})
        if not lines:
            continue
        ipc_x, bns_x, pun_x = heads.get('IPC', 109) + 2, heads.get('BNS', 171) - 5, heads.get('Punishment', 449) - 29
        lines.sort(key=lambda l: (round(l['y']), l['x0']))
        cur = None

        def sub_at(y):
            subs = [x for x in cur['subs'] if x['y'] <= y + 3]
            if subs:
                return subs[-1]
            if not cur['subs']:
                cur['subs'].append({'bns': '', 'heading': '', 'nature': '', 'punishment': '', 'y': y})
            return cur['subs'][0]

        for ln in lines:
            t, x = ln['text'], ln['x0']
            m = IPC_NO.match(t)
            if m and abs(x - ipc_x) < 11:
                cur = {'ipc': f"{m.group(1)}{m.group(2) or ''}{f'({m.group(3)})' if m.group(3) else ''}", 'subs': []}
                rows.append(cur)
                continue
            if cur is None:
                continue
            if x >= pun_x - 4:
                sb = sub_at(ln['y'])
                sb['punishment'] = joined(sb['punishment'], t)
            elif re.match(r'^(Non[- ]?)?[Cc]ognizable|^Bailable|^Non[- ]?[Bb]ailable', t):
                sb = sub_at(ln['y'])
                sb['nature'] = joined(sb['nature'], t)
            elif abs(x - bns_x) < 10:
                m = BNS_NO.match(t)
                if m and (m.group(1) not in ('NA', '---') or not cur['subs']):
                    cur['subs'].append({'bns': re.sub(r'\s+', '', m.group(1)), 'heading': m.group(2), 'nature': '', 'punishment': '', 'y': ln['y']})
                else:
                    sb = sub_at(ln['y'])
                    sb['heading'] = joined(sb['heading'], t)
            else:
                sb = sub_at(ln['y'])
                sb['heading'] = joined(sb['heading'], t)
    out = []
    lead = re.compile(r'^(\d{1,3}(?:\(\d+\))*(?:\([a-z]+\))?)\s+(?=[A-Z“"(])(.*)$')
    for r in rows:
        for sb in r['subs'] or [{'bns': 'NA', 'heading': '', 'nature': '', 'punishment': ''}]:
            row = {'ipc': r['ipc'], 'bns': sb['bns'] or 'NA'}
            for k in ('heading', 'nature', 'punishment'):
                row[k] = clean(sb[k].replace('---', '')).strip(' ' + chr(92))
            m = lead.match(row['heading'])
            if row['bns'] in ('NA', '') and m:
                row['bns'], row['heading'] = m.group(1), m.group(2)
            # "Cognizable Non-bailable Cognizable Non-bailable" -> "Cognizable, non-bailable"
            pairs = re.findall(r'(Non-?\s?[Cc]ognizable|[Cc]ognizable)\s*(Non-?\s?[Bb]ailable|[Bb]ailable)', row['nature'])
            seen = []
            for c, b in pairs:
                c = 'Non-cognizable' if c.lower().startswith('non') else 'Cognizable'
                b = 'non-bailable' if b.lower().startswith('non') else 'bailable'
                if f'{c}, {b}' not in seen:
                    seen.append(f'{c}, {b}')
            if seen:
                row['nature'] = ' / '.join(seen)
            elif not re.search(r'ognizable|ailable', row['nature']):
                row['nature'] = ''
            # one table row that carries two IPC sections ("Rape 376(1)/ (2) 64 Punishment for rape")
            m2 = re.match(r'^(.*?)\s+(\d{3}[A-Z]?)(?:\(\d\))?(?:\s*/\s*\(\d\))?\s+(\d{1,3}(?:\(\d+\))?)\s+([A-Z].*)$', row['heading'])
            if m2:
                out.append({**row, 'heading': m2.group(1), 'nature': '', 'punishment': ''})
                out.append({**row, 'ipc': m2.group(2), 'bns': m2.group(3), 'heading': m2.group(4)})
                continue
            out.append(row)
    return out


def bns():
    items, order = gazette_sections()
    xref = bns_handbook()
    by_section = {}
    for r in xref:
        if r['bns'] in ('NA', '', '---'):
            continue
        for part in re.split(r'\s*(?:,|&|and)\s*', r['bns']):
            m = re.match(r'^(\d{1,3})', part)
            if m:
                by_section.setdefault(f's-{m.group(1)}', []).append({**r, 'sub': part})
    for sid, lst in by_section.items():
        if sid in items:
            items[sid]['xref'] = [{'bns': x['sub'], 'ipc': x['ipc'], 'heading': x['heading'], 'nature': x['nature'], 'punishment': x['punishment']} for x in lst]
    ipc = {}
    for r in xref:
        ipc.setdefault(r['ipc'], []).append({'bns': r['bns'], 'heading': r['heading'], 'nature': r['nature'], 'punishment': r['punishment']})
    return {
        'id': 'bns', 'title': 'The Bharatiya Nyaya Sanhita, 2023', 'short': 'BNS', 'hi': 'भारतीय न्याय संहिता, 2023', 'act': 'Act No. 45 of 2023',
        'asOn': '25 December 2023 (Gazette of India); in force from 1 July 2024',
        'source': 'Text as published in the Gazette of India, Extraordinary, Part II, Section 1, No. 53 of 25 December 2023. '
                  'IPC equivalents, nature of offence and punishment from the BNS Handbook of the Delhi Police Academy (Edition II, May 2024).',
        'note': 'Replaces the Indian Penal Code, 1860 for offences committed on or after 1 July 2024. The First Schedule to the Bharatiya Nagarik Suraksha Sanhita, 2023 is the authority on whether an offence is cognizable or bailable.',
        'outline': outline_of(items, order),
        'items': items,
        'ipc': ipc,
    }


# ------------------------------------------------------------------------------------- report
def report(data):
    it = data['items']
    secs = [i for i in it.values() if i['kind'] == 'section']
    nums = sorted({no_key(s['no'])[0] for s in secs})
    hi = max(nums) if nums else 0
    print(f"[{data['id']}] {data['title']}: sections {len(secs)} (1..{hi}), missing:", [n for n in range(1, hi + 1) if n not in nums] or 'none')
    print('   untitled:', [s['no'] for s in secs if not s['title']][:30] or 'none')
    print('   empty:', [s['no'] for s in secs if not s['paras'] and not s.get('repealed')][:30] or 'none')
    arts = [i for i in it.values() if i['kind'] == 'article']
    if arts:
        print(f'   articles {len(arts)};', 'without a period:', [a['no'] for a in arts if any(not r['period'] for r in a['rows'])] or 'none')
        print('   periods not understood:', sorted({r['period'] for a in arts for r in a['rows'] if not r['dur']}) or 'none')
    if data.get('ipc'):
        print(f"   IPC rows {sum(len(v) for v in data['ipc'].values())}, IPC sections {len(data['ipc'])},"
              f" BNS sections with an IPC link {sum(1 for s in secs if s.get('xref'))}")


BUILDERS = {'lim': limitation, 'bns': bns, 'iea': evidence}


# ------------------------------------------------------------ more India Code and Gazette Acts
def letterspaced(t):
    """'O F   N O T I N G   A N D   P R O T E S T' -> 'OF NOTING AND PROTEST'."""
    if re.fullmatch(r'(?:\S\s)+\S', t.strip()):
        return re.sub(r'\s{2,}', ' | ', t.strip()).replace(' ', '').replace('|', ' ')
    return t


def india_code_act(spec):
    pdf = BOOKS / spec['file']
    doc = fitz.open(pdf)
    first = next(p for p in range(doc.page_count)
                 if re.search(r'ACT NO\.\s*\d+\s*OF\s*\d{4}', re.sub(r'\s+', ' ', doc[p].get_text().upper())) and 'ARRANGEMENT' not in doc[p].get_text().upper()
                 and p > 0)
    head = re.sub(r'\s+', ' ', ' '.join(doc[i].get_text() for i in range(min(3, doc.page_count))))
    m = re.search(r'\[\s*As on (?:the )?([^\]]+?)\s*\]', head)
    as_on = re.sub(r'(\d+)(st|nd|rd|th)', r'\1', m.group(1)).strip() + ' (India Code)' if m else spec.get('asOn', 'India Code edition')
    stop = spec.get('stop', r'^THE (FIRST )?SCHEDULE')
    items, order = india_code_sections(pdf, first + 1, stop=lambda t, ln: bool(re.match(stop, t)),
                                       skip=lambda t, ln: t.replace(' ', '') in ('IndiaCode',))
    fixes = spec.get('chapters', {})
    for it in items.values():
        for k in ('chapter', 'group', 'part'):
            if it.get(k):
                it[k] = letterspaced(it[k]).replace('billsand', 'bills and').replace('paymentand', 'payment and')
        if it.get('chapter'):
            no = re.split(r'\s*—\s*', it['chapter'])[0].strip()
            if no in fixes:
                it['chapter'] = f'{no} — {fixes[no]}'
                it.pop('group', None) if it.get('group') == 'Accounts' else None
    finish(items)
    return {'id': spec['id'], 'title': spec['title'], 'short': spec['short'], 'hi': spec['hi'], 'act': spec['act'], 'asOn': as_on,
            'source': 'Official text published by the Legislative Department, Government of India (India Code).',
            **({'note': spec['note']} if spec.get('note') else {}),
            'outline': outline_of(items, order), 'items': items}


def gazette_act(spec):
    items, order = gazette_sections(spec['file'], stop=spec.get('stop'))
    return {'id': spec['id'], 'title': spec['title'], 'short': spec['short'], 'hi': spec['hi'], 'act': spec['act'], 'asOn': spec['asOn'],
            'source': spec['source'], **({'note': spec['note']} if spec.get('note') else {}),
            'outline': outline_of(items, order), 'items': items}


SPECS = {
    'mva': dict(kind='ic', file='MotorVehcileActBareAct2023.pdf', id='mva', title='The Motor Vehicles Act, 1988', short='MV Act',
                hi='मोटर यान अधिनियम, 1988', act='Act No. 59 of 1988'),
    'nia': dict(kind='ic', file='Negotiaable Insturment Act.pdf', id='nia', title='The Negotiable Instruments Act, 1881', short='NI Act',
                hi='परक्राम्य लिखत अधिनियम, 1881', act='Act No. 26 of 1881',
                # these headings are letter-spaced in the PDF ("O F   N O T I N G"); the enacted titles
                chapters={'Chapter IX': 'Of noting and protest', 'Chapter X': 'Of reasonable time', 'Chapter XIV': 'Of crossed cheques',
                          'Chapter XVI': 'Of international law',
                          'Chapter XVII': 'Of penalties in case of dishonour of certain cheques for insufficiency of funds in the accounts'}),
    'sra': dict(kind='ic', file='Specific Relief act.pdf', id='sra', title='The Specific Relief Act, 1963', short='Specific Relief Act',
                hi='विनिर्दिष्ट अनुतोष अधिनियम, 1963', act='Act No. 47 of 1963'),
    'tpa': dict(kind='ic', file='Transfer of Property Act.pdf', id='tpa', title='The Transfer of Property Act, 1882', short='TP Act',
                hi='संपत्ति अंतरण अधिनियम, 1882', act='Act No. 4 of 1882'),
    'hma': dict(kind='ic', file='Hindu Marriage Act.pdf', id='hma', title='The Hindu Marriage Act, 1955', short='Hindu Marriage Act',
                hi='हिंदू विवाह अधिनियम, 1955', act='Act No. 25 of 1955'),
    'bsa': dict(kind='gz', file='Evidence act 2023 as a Bhartiya Sakshya Adhiniyam UPDATE.pdf', id='bsa', title='The Bharatiya Sakshya Adhiniyam, 2023',
                short='BSA', hi='भारतीय साक्ष्य अधिनियम, 2023', act='Act No. 47 of 2023', stop=r'^THE SCHEDULE',
                asOn='25 December 2023 (Gazette of India); in force from 1 July 2024',
                source='Text as published in the Gazette of India, Extraordinary, Part II, Section 1, No. 55 of 25 December 2023.',
                note='Replaces the Indian Evidence Act, 1872 from 1 July 2024; proceedings pending on that date continue under the old Act (section 170).'),
    'bnss': dict(kind='gz', file='The Bharatiya Nagarik Suraksha Sanhita 2023 (Gazette).pdf', id='bnss', title='The Bharatiya Nagarik Suraksha Sanhita, 2023',
                 short='BNSS', hi='भारतीय नागरिक सुरक्षा संहिता, 2023', act='Act No. 46 of 2023', stop=r'^THE FIRST SCHEDULE',
                 asOn='25 December 2023 (Gazette of India); in force from 1 July 2024',
                 source='Text as published in the Gazette of India, Extraordinary, Part II, Section 1, No. 54 of 25 December 2023.',
                 note='Replaces the Code of Criminal Procedure, 1973 from 1 July 2024; matters pending on that date continue under the old Code (section 531).'),
    'coa': dict(kind='ic', file='The_Companies_Act_2013.PDF', id='coa', title='The Companies Act, 2013', short='Companies Act',
                hi='कंपनी अधिनियम, 2013', act='Act No. 18 of 2013'),
}
for _k, _spec in SPECS.items():
    BUILDERS[_k] = (lambda sp: (lambda: india_code_act(sp) if sp['kind'] == 'ic' else gazette_act(sp)))(_spec)


# ------------------------------------------------------------------ the CrPC (plain compilation)
def plain_sections(pdf, head_font='Bodoni'):
    """A plain word-processor compilation: headings '12.Title.-' in a display font, a blank line between paragraphs."""
    doc = fitz.open(pdf)
    items, order = {}, []
    st = {'chapter': None, 'cur': None, 'pending': False, 'last_y': None, 'last_page': None, 'buf': None}
    lines = []
    for pno in range(doc.page_count):
        for b in doc[pno].get_text('dict')['blocks']:
            for line in b.get('lines', []):
                spans = [s for s in line['spans'] if s['text'].strip()]
                if not spans:
                    continue
                text = clean(''.join(s['text'] for s in line['spans']))
                if not text or re.fullmatch(r'\d{1,3}', text):
                    continue
                lines.append({'page': pno, 'y': line['bbox'][1], 'text': text, 'head': head_font in spans[0]['font'],
                              'big': spans[0]['size'] > 16})
    lines.sort(key=lambda l: (l['page'], l['y']))
    HEADRE = re.compile(r'^(\d{1,3}[A-Z]{0,3})\s*\.\s*(.+?)\s*[\.—–-]*\s*[-—–]\s*(.*)$')

    def flush_head():
        buf = st['buf']
        st['buf'] = None
        if not buf:
            return
        m = HEADRE.match(buf['text'])
        if not m:
            m = re.match(r'^(\d{1,3}[A-Z]{0,3})\s*\.\s*(.+?)\.?$', buf['text'])
        if not m:
            return
        no = m.group(1)
        cur = st['cur']
        if cur is not None and no_key(no) <= no_key(cur['no']):
            return
        iid = f's-{no.lower()}'
        title = tidy_title(m.group(2).rstrip(' :.-')).replace('Saying of inherent', 'Saving of inherent')
        it = {'id': iid, 'kind': 'section', 'no': no, 'title': title, 'chapter': st['chapter'], 'paras': [], 'state': [], 'page': buf['page'] + 1}
        rest = m.group(3).strip() if m.lastindex and m.lastindex >= 3 else ''
        if rest:
            it['paras'].append(rest)
        if re.match(r'^\[?(Omitted|Repealed)', rest, re.I):
            it['repealed'] = True
        items[iid] = it
        order.append(iid)
        st['cur'] = it

    for ln in lines:
        t = ln['text']
        if ln['big']:
            continue
        gap = st['last_y'] is None or ln['page'] != st['last_page'] or ln['y'] - st['last_y'] > 21
        same_page_gap = ln['page'] == st['last_page'] and st['last_y'] is not None and ln['y'] - st['last_y'] > 21
        st['last_y'], st['last_page'] = ln['y'], ln['page']
        m = re.match(r'^CHAPTER\s+([IVXLC]+[A-Z]?)\b\.?\s*(.*)$', t)
        if m:
            flush_head()
            st['chapter'] = f'Chapter {m.group(1)}'
            st['pending'] = not m.group(2)
            if m.group(2):
                st['chapter'] += f' — {sentence_case(m.group(2).lstrip(": "))}'        # sections continue numbering across chapters
            continue
        if st['pending'] and t.upper() == t and re.search('[A-Z]', t):
            st['chapter'] += f' — {sentence_case(t.rstrip(".").lstrip(": "))}'
            st['pending'] = False
            continue
        st['pending'] = False
        if ln['head']:
            if st['buf'] and not same_page_gap and not re.match(r'^\d{1,3}[A-Z]{0,3}\s*\.', t):
                st['buf']['text'] = clean(st['buf']['text'] + ' ' + t)      # a wrapped heading
            else:
                flush_head()
                st['buf'] = {'text': t, 'page': ln['page']}
            continue
        m2 = re.match(r'^(\d{1,3}[A-Z]{0,3})\s*\.\s*([A-Z][^:]{2,160}?)\s*(?:\.\s*-|\.?\s*[–—]|:|\.–)\s*(.*)$', t)
        if m2 and st['cur'] is not None and 0 < no_key(m2.group(1))[0] - no_key(st['cur']['no'])[0] <= 2:
            flush_head()
            st['buf'] = {'text': t, 'page': ln['page']}
            flush_head()
            continue
        if st['buf']:
            flush_head()
            gap = True
        cur = st['cur']
        if cur is None:
            continue
        if gap and cur['paras'] and re.fullmatch(r'\(\w{1,4}\)', cur['paras'][-1]):
            cur['paras'][-1] = clean(cur['paras'][-1] + ' ' + t)
        elif gap or not cur['paras']:
            cur['paras'].append(t)
        else:
            cur['paras'][-1] = clean(cur['paras'][-1] + ' ' + t)
    flush_head()
    finish(items)
    return items, order


def crpc():
    items, order = plain_sections(BOOKS / 'CRPC Full PDF.pdf')
    return {'id': 'crpc', 'title': 'The Code of Criminal Procedure, 1973', 'short': 'CrPC', 'hi': 'दंड प्रक्रिया संहिता, 1973', 'act': 'Act No. 2 of 1974',
            'asOn': 'unofficial compilation (2016); not updated for later amendments',
            'source': 'Unofficial compilation of the Code (2016). For the authoritative text see the Gazette or India Code.',
            'note': 'Replaced by the Bharatiya Nagarik Suraksha Sanhita, 2023 from 1 July 2024; matters pending on that date continue under this Code (BNSS section 531).',
            'outline': outline_of(items, order), 'items': items}


BUILDERS['crpc'] = crpc

if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    wanted = sys.argv[1:] or list(BUILDERS)
    for key in wanted:
        data = BUILDERS[key]()
        if not data:
            print(f'[{key}] source PDF not found, skipped')
            continue
        path = OUT / f'{key}.json'
        path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
        report(data)
        print(f'   {path.stat().st_size // 1024} KB')
