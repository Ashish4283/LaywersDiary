/**
 * Spot photographs as evidence: the report that goes to court, and the original files for the pen drive.
 *
 * The report (PDF): a cover page (the place, its location, who photographed it, when, with what, and a sketch of where
 * each photograph was taken from), one page per photograph (the photo as taken, its time, location, distance and
 * direction from the place, camera details and SHA-256), the hash report, and the certificate for an electronic record
 * - the form in the Schedule to the Bharatiya Sakshya Adhiniyam (Part A filled in as far as the app knows it, Part B
 * for the expert), or for proceedings begun before 1 July 2024 a certificate under Section 65B(4) of the Evidence Act.
 *
 * The photographs inside the report are the original JPEG bytes (embedded unchanged); the originals themselves are
 * kept as separate documents of the case and are downloaded with SHA256SUMS for checking.
 */
import fs from 'node:fs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { latin, IST, wrap } from './scan.js';
import { placeUpright } from './exif.js';

const A4 = [595.28, 841.89];
const M = 42;                       // side margin
const FOOT = 34;                    // footer band
const INK = rgb(0.1, 0.12, 0.18), GREY = rgb(0.42, 0.45, 0.52), LINE = rgb(0.8, 0.82, 0.86), BLUE = rgb(0.08, 0.2, 0.55), GREEN = rgb(0.08, 0.45, 0.22);
const POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
export const compass = (deg) => POINTS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];

/** Metres and initial bearing (degrees from north) from point a to point b. */
export function distBearing(a, b) {
  const R = 6371000, rad = Math.PI / 180;
  const f1 = a.lat * rad, f2 = b.lat * rad, dl = (b.lng - a.lng) * rad;
  const h = Math.sin((f2 - f1) / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2;
  const d = 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  const y = Math.sin(dl) * Math.cos(f2), x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
  return { m: d, deg: ((Math.atan2(y, x) / rad) + 360) % 360 };
}
const hasPos = (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng);
const fmtBytes = (n) => `${Number(n).toLocaleString('en-IN')} bytes`;
const exifTime = (s, off, sub) => (s ? `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)} ${s.slice(11, 19)}${sub ? `.${sub}` : ''}${off ? ` (UTC${off})` : ''}` : null);
/** "OnePlus 11R 5G" rather than "OnePlus OnePlus 11R 5G": the make only when the model does not already say it. */
// a phone with the browser's reduced user agent reports "K, Android 10" whatever it really is
const devName = (d) => (d ? String(d).replace(/^K, Android 10(?=,|$)/, 'Android (the browser hid the model)') : d);
export const camName = (ex) => {
  const make = (ex && ex.make) || '', model = (ex && ex.model) || '';
  return model && make && model.toLowerCase().startsWith(make.toLowerCase()) ? model : [make, model].filter(Boolean).join(' ');
};
/** The camera's own shutter time (EXIF, local time with its UTC offset) as an instant, when the file says it. */
function shutterAt(ex) {
  if (!ex || !ex.taken || !/^\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}$/.test(ex.taken)) return null;
  const off = /^[+-]\d{2}:\d{2}$/.test(ex.offset || '') ? ex.offset : null;
  if (!off) return null;
  const iso = `${ex.taken.slice(0, 10).replace(/:/g, '-')}T${ex.taken.slice(11)}${ex.subsec ? `.${ex.subsec.padEnd(3, '0').slice(0, 3)}` : ''}${off}`;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}
const metres = (m) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(m < 10000 ? 2 : 1)} km`);
const TAKEN = 'with the phone\'s own camera, returned straight to The Lawyer\'s Diary; time and location recorded as the photo came back';

function lawText(law) {
  return law === 'iea' ? {
    note: 'Photographs are electronic records. The original files are kept unaltered in the case file; this report and its prints are computer output, admissible with a certificate under Section 65B(4) of the Indian Evidence Act, 1872 (the proceeding began before 1 July 2024: Bharatiya Sakshya Adhiniyam, 2023, s. 170). The SHA-256 value of each file lets the Court and the other side check that it has not changed.',
    foot: 'Electronic records: originals kept unaltered; copies admissible with the certificate under s.65B(4) Indian Evidence Act, 1872 (s.170 BSA). SHA-256 of each original stated.',
  } : {
    note: 'Photographs are electronic records (Bharatiya Sakshya Adhiniyam, 2023, ss. 2(1)(d) and 61). An electronic record produced from proper custody is primary evidence unless disputed, and where it is stored in several files each file is primary evidence (s. 57, Explanations 4 and 5). Copies and prints are admissible as computer output with the certificate in the Schedule (s. 63(4)), Part A by the party and Part B by an expert, stating the hash value of each record; the hash report is enclosed below.',
    foot: 'Electronic records (BSA ss.2(1)(d), 61); original from proper custody = primary evidence (s.57 Expl. 4-5); copies with the s.63(4) certificate (Schedule) and the SHA-256 hash values.',
  };
}

/**
 * Build the report. set: the spot set; photos: [{ n, title, file, mime, size, sha, meta }]; kase: { case_no, court, place,
 * petitioner, respondent }; by: who made it; law: 'bsa' | 'iea'; art: { key: Buffer(PNG) } for text that is not in Latin script
 * (rendered by the browser, which shapes Devanagari properly); docSeq: the photos' numbers in the case index.
 */
export async function spotReport({ set, photos, kase, by, law, art = {}, made = new Date().toISOString() }) {
  const out = await PDFDocument.create();
  const font = await out.embedFont(StandardFonts.Helvetica);
  const bold = await out.embedFont(StandardFonts.HelveticaBold);
  const mono = await out.embedFont(StandardFonts.Courier);
  out.setTitle(latin(`${kase.case_no} - Spot photographs - ${set.title}`));
  out.setAuthor(latin(by));
  out.setSubject('Spot photographs with time, location and SHA-256 values, made with The Lawyer\'s Diary');
  out.setProducer('The Lawyer\'s Diary');
  out.setCreationDate(new Date(made));
  const L = lawText(law);
  const arts = {};
  for (const [k, buf] of Object.entries(art)) { try { arts[k] = await out.embedPng(buf); } catch { /* ignore a bad image */ } }

  let page, y;
  const pages = [];
  const newPage = () => { page = out.addPage(A4); pages.push(page); y = A4[1] - 50; return page; };
  const need = (h) => { if (y - h < FOOT + 24) newPage(); };
  const text = (s, x, yy, size = 10, f = font, color = INK) => page.drawText(latin(s), { x, y: yy, size, font: f, color });
  const para = (s, { x = M, width = A4[0] - 2 * M, size = 9.5, f = font, color = INK, gap = 3 } = {}) => {
    for (const l of wrap(f, latin(s), size, width)) { need(size + gap); text(l, x, y, size, f, color); y -= size + gap; }
  };
  // a value that may be Hindi: drawn from the browser's picture of it when there is one
  const value = (key, s, x, width, size = 9.5) => {
    const img = arts[key];
    if (img) {
      const w = Math.min(width, img.width / 2), h = img.height * (w / img.width);
      need(h + 2);
      page.drawImage(img, { x, y: y - h + size, width: w, height: h });
      y -= h + 2;
      return;
    }
    for (const l of wrap(font, latin(s || '—'), size, width)) { need(size + 3); text(l, x, y, size); y -= size + 3; }
  };
  const row = (label, key, s, { lw = 150, size = 9.5 } = {}) => {
    need(size + 4);
    const top = y;
    text(label, M, top, size, bold, GREY);
    value(key, s, M + lw, A4[0] - 2 * M - lw, size);
    y = Math.min(y, top - size - 4) - 3;
  };
  const rule = () => { page.drawLine({ start: { x: M, y: y + 4 }, end: { x: A4[0] - M, y: y + 4 }, thickness: 0.5, color: LINE }); y -= 6; };
  const centred = (s, size, f = font, color = INK) => { need(size + 4); const w = f.widthOfTextAtSize(latin(s), size); text(s, (A4[0] - w) / 2, y, size, f, color); y -= size + 5; };
  const hashLine = (label, sha, size = 8, x = M) => {
    if (!sha) return;
    need(size + 4);
    text(label, x, y, size, bold, GREY);
    page.drawText(sha, { x: x + 48, y, size, font: mono, color: INK });
    y -= size + 4;
  };

  const sp = { lat: set.subject_lat, lng: set.subject_lng };
  const withPos = photos.filter((p) => hasPos(p.meta));
  const times = photos.map((p) => p.meta.at).filter(Boolean).sort();
  const devices = [...new Set(photos.map((p) => camName(p.meta.exif) || devName(p.meta.device) || 'not recorded'))];
  // photographs taken well away from the recorded place are pointed out on the cover, before anyone relies on them
  const far = hasPos(sp) ? withPos.map((p) => ({ n: p.n, d: distBearing(sp, p.meta).m })).filter((x) => x.d > 500) : [];

  /* ----------------------------------------------------------------- cover --- */
  newPage();
  centred('SPOT PHOTOGRAPHS - EVIDENCE REPORT', 15, bold);
  if (kase.independent) {
    centred('Independent capture - not yet filed in a case', 10);
    if (kase.ref) centred(`Reference: ${kase.ref}`, 10, bold);
  } else {
    centred(`${kase.court}${kase.place ? `, ${kase.place}` : ''}`, 10);
    centred(`${kase.case_no}  -  ${kase.petitioner} v. ${kase.respondent}`, 10, bold);
  }
  y -= 6; rule();
  row('Place photographed', 'title', set.title);
  if (set.address || arts.address) row('Address / description', 'address', set.address);
  if (hasPos(sp)) {
    const how = { here: 'recorded with the phone\'s location service while standing at the place', typed: 'entered by hand', link: 'taken from a map link' }[set.subject_how] || '';
    row('Location of the place', null, `${sp.lat.toFixed(6)}, ${sp.lng.toFixed(6)}${Number.isFinite(set.subject_acc) ? ` (+/- ${Math.round(set.subject_acc)} m)` : ''}${how ? ` - ${how}` : ''}`);
  }
  if (set.purpose || arts.purpose) row('Purpose', 'purpose', set.purpose);
  row('Photographed by', null, [...new Set(photos.map((p) => p.by).filter(Boolean))].join(', ') || by);
  row('Date and time', null, times.length ? (times.length > 1 ? `${IST(times[0])} to ${IST(times[times.length - 1])}` : IST(times[0])) : 'not recorded');
  if (set.present || arts.present) row('Persons present', 'present', set.present);
  row('Device', null, devices.join('; '));
  row('Photographs', null, `${photos.length}. Each is kept as the original file, unaltered, with its SHA-256, SHA-1 and MD5 values; the photographs in this report are those files, embedded unchanged.`);
  row('Report made', null, `${IST(made)} by ${by}, with The Lawyer's Diary`);
  if (far.length) {
    need(16);
    para(`Check before filing: ${far.map((x) => `photograph ${x.n} was taken ${metres(x.d)} from the recorded location of the place`).join('; ')}.`, { size: 9, f: bold, color: rgb(0.7, 0.1, 0.1) });
  }
  y -= 4; rule();

  // a sketch of where each photograph was taken from (north up), drawn from the recorded coordinates
  if (withPos.length && (hasPos(sp) || withPos.length > 1)) {
    const o = hasPos(sp) ? sp : withPos[0].meta;
    const k = Math.cos(o.lat * Math.PI / 180);
    const xy = (p) => ({ x: (p.lng - o.lng) * 111320 * k, y: (p.lat - o.lat) * 110574 });
    const pts = withPos.map((p) => ({ n: p.n, ...xy(p.meta), acc: p.meta.acc, heading: p.meta.heading }));
    const span = Math.max(20, ...pts.map((p) => Math.max(Math.abs(p.x), Math.abs(p.y)) + Math.min(p.acc || 0, 60)));
    const boxW = 300, boxH = 220;
    need(boxH + 40);
    text('Where the photographs were taken from (sketch from the recorded coordinates; north is up)', M, y, 9, bold, GREY);
    y -= 8;
    const bx = (A4[0] - boxW) / 2, by0 = y - boxH, cx = bx + boxW / 2, cy = by0 + boxH / 2;
    const s = (Math.min(boxW, boxH) / 2 - 18) / span;
    page.drawRectangle({ x: bx, y: by0, width: boxW, height: boxH, borderColor: LINE, borderWidth: 0.8, color: rgb(0.985, 0.985, 0.99) });
    if (hasPos(sp)) {
      page.drawRectangle({ x: cx - 6, y: cy - 6, width: 12, height: 12, color: rgb(0.75, 0.15, 0.12) });
      text('the place', cx + 9, cy + 5, 7.5, bold, rgb(0.75, 0.15, 0.12));
    }
    for (const p of pts) {
      const px = cx + p.x * s, py = cy + p.y * s;
      if (p.acc) page.drawCircle({ x: px, y: py, size: Math.max(2, Math.min(p.acc * s, 80)), borderColor: rgb(0.7, 0.78, 0.9), borderWidth: 0.5, opacity: 0, borderOpacity: 0.8 });
      if (Number.isFinite(p.heading)) {
        const a = (90 - p.heading) * Math.PI / 180;
        page.drawLine({ start: { x: px, y: py }, end: { x: px + 22 * Math.cos(a), y: py + 22 * Math.sin(a) }, thickness: 1, color: BLUE });
      }
      page.drawCircle({ x: px, y: py, size: 7, color: BLUE });
      const lab = String(p.n);
      page.drawText(lab, { x: px - bold.widthOfTextAtSize(lab, 7) / 2, y: py - 2.5, size: 7, font: bold, color: rgb(1, 1, 1) });
    }
    // north arrow and scale bar
    page.drawLine({ start: { x: bx + boxW - 18, y: by0 + boxH - 34 }, end: { x: bx + boxW - 18, y: by0 + boxH - 12 }, thickness: 1.2, color: INK });
    text('N', bx + boxW - 21, by0 + boxH - 10 - 0, 8, bold);
    const nice = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000].find((m) => m * s >= 40) || 1000000;
    page.drawLine({ start: { x: bx + 12, y: by0 + 12 }, end: { x: bx + 12 + nice * s, y: by0 + 12 }, thickness: 1.5, color: INK });
    text(nice >= 1000 ? `${nice / 1000} km` : `${nice} m`, bx + 14 + nice * s, by0 + 9, 7.5);
    y = by0 - 14;
    text('Blue circles: photographs (number), with the direction the camera faced where the compass gave it, and the location accuracy ring.', M, y, 7.5, font, GREY);
    y -= 14;
  }
  para(L.note, { size: 8.5, color: GREY });
  y -= 4;
  need(30);
  text('Contents', M, y, 10, bold); y -= 14;
  const contentsAt = { page, y };          // page numbers are written once the photo pages exist
  y -= photos.length * 12 + 30;
  if (y < FOOT + 24) newPage();

  /* ------------------------------------------------------- one page per photo --- */
  const photoPage = [];
  for (const p of photos) {
    newPage();
    photoPage.push(pages.length);
    const m = p.meta, ex = m.exif || {};
    text(`Photograph ${p.n} of ${photos.length}`, M, y, 11, bold, BLUE);
    if (p.seq) { const s2 = `Document ${p.seq} of the case index`; text(s2, A4[0] - M - font.widthOfTextAtSize(s2, 8.5), y + 1, 8.5, font, GREY); }
    y -= 15;
    if (m.caption || arts[`c${p.id}`]) value(`c${p.id}`, m.caption, M, A4[0] - 2 * M, 10);
    y -= 4;
    // the photo, the right way up (EXIF orientation), in a box
    const bytes = fs.readFileSync(p.file);
    let img = null;
    try { img = p.mime === 'image/png' ? await out.embedPng(bytes) : await out.embedJpg(bytes); } catch { img = null; }
    const boxTop = y, boxH = 340, boxW = A4[0] - 2 * M;
    if (img) {
      const at = placeUpright(page, img, ex.orientation, { x: M, y: boxTop - boxH, w: boxW, h: boxH });
      page.drawRectangle({ x: at.x, y: at.y, width: at.w, height: at.h, borderColor: LINE, borderWidth: 0.6 });
    } else {
      text('(the photograph could not be placed in the PDF; see the original file)', M, boxTop - 20, 9, font, GREY);
    }
    y = boxTop - boxH - 14;
    const lw = 128, size = 8.3;
    const det = (label, v) => row(label, null, v, { lw, size });
    const utc = (min) => `UTC${min >= 0 ? '+' : '-'}${String(Math.floor(Math.abs(min) / 60)).padStart(2, '0')}:${String(Math.abs(min) % 60).padStart(2, '0')}`;
    // three clocks: the camera's shutter (in the file), the phone when the photo came back to the app, the server on receipt
    const tzNote = m.tz ? ` (phone set to ${m.tz}${Number.isFinite(m.tz_offset) ? `, ${utc(m.tz_offset)}` : ''})` : '';
    const shut = shutterAt(ex);
    const after = (iso, from) => { const s2 = Math.round((Date.parse(iso) - from) / 1000); return Number.isFinite(s2) && s2 >= 0 && s2 < 7200 ? (s2 < 120 ? `${s2} s` : `${Math.round(s2 / 60)} min`) : null; };
    if (shut) {
      det('Shutter (camera clock)', `${exifTime(ex.taken, ex.offset, ex.subsec)} - as the camera wrote it into the file`);
      const back = m.at ? after(m.at, shut) : null;
      det('Back in the app (phone clock)', `${IST(m.at)}${tzNote}${back ? ` - ${back} after the shutter` : ''}; ${TAKEN}`);
    } else {
      det('Taken (phone clock)', `${IST(m.at)}${tzNote} - ${TAKEN}`);
    }
    if (m.received) {
      const lag = after(m.received, shut || Date.parse(m.at));
      det('Received by the server', `${IST(m.received)}${lag ? ` (${lag} after ${shut ? 'the shutter' : 'it was taken'}; the server's clock is independent of the phone)` : ''}`);
    }
    if (Number.isFinite(m.clock_s)) {
      det('Phone clock check', Math.abs(m.clock_s) <= 5 ? `the phone's clock agreed with the server's to within ${Math.max(1, Math.abs(m.clock_s))} s when it sent the photo`
        : `the phone's clock was ${Math.abs(m.clock_s)} s ${m.clock_s > 0 ? 'behind' : 'ahead of'} the server's when it sent the photo (including the time the upload took)`);
    }
    det('Location', hasPos(m) ? [`${m.lat.toFixed(6)}, ${m.lng.toFixed(6)}${Number.isFinite(m.acc) ? ` (+/- ${Math.round(m.acc)} m)` : ''}`,
      Number.isFinite(m.alt) ? `altitude ${Math.round(m.alt)} m${Number.isFinite(m.alt_acc) ? ` (+/- ${Math.round(m.alt_acc)} m)` : ''}` : null,
      m.fix_at ? `GPS fix at ${IST(m.fix_at)}` : Number.isFinite(m.pos_age) && m.pos_age > 30 ? `position fixed ${Math.round(m.pos_age)} s before the photo` : null,
      Number.isFinite(m.gps_speed) && m.gps_speed > 0.5 ? `moving at ${(m.gps_speed * 3.6).toFixed(1)} km/h` : null].filter(Boolean).join('; ')
      : 'not recorded (location was off or not allowed)');
    if (hasPos(m) && hasPos(sp)) {
      const d = distBearing(sp, m);
      det('From the place', d.m < 3 ? 'at the recorded location of the place' : `${d.m < 1000 ? `${Math.round(d.m)} m` : `${(d.m / 1000).toFixed(2)} km`} ${compass(d.deg)} of its recorded location`);
    }
    // the compass: as the photo came back, or else as the camera was opened (the page sleeps while the camera app is in front)
    const aim = m.aim || {};
    const accTxt = (a) => (Number.isFinite(a) ? ` (+/- ${Math.round(a)} degrees)` : '');
    if (Number.isFinite(m.heading)) det('Camera facing', `about ${Math.round(m.heading)} degrees (${compass(m.heading)}), from the phone's compass${accTxt(m.heading_acc)}`);
    else if (Number.isFinite(aim.heading)) det('Camera facing', `about ${Math.round(aim.heading)} degrees (${compass(aim.heading)}), from the phone's compass when the camera was opened${aim.at ? ` at ${IST(aim.at)}` : ''}${accTxt(aim.heading_acc)}`);
    if (hasPos(aim) && hasPos(m)) {
      const moved = distBearing(aim, m).m;
      if (moved > 15) det('Moved while shooting', `${metres(moved)} between opening the camera and the photo coming back`);
    }
    const cam = camName(ex);
    if (cam || ex.taken || ex.settings) {
      det('Camera (from the file)', [cam || null, ex.lens ? `lens ${ex.lens.replace(/\s*(?:2147483647|4294967295)\s*mm/g, '')}` : null, ex.settings || null, ex.software ? `software ${ex.software}` : null].filter(Boolean).join('; '));
    }
    if (ex.gps) det('Camera GPS (from the file)', `${ex.gps.lat.toFixed(6)}, ${ex.gps.lng.toFixed(6)}${Number.isFinite(ex.gps.alt) ? `, altitude ${ex.gps.alt} m` : ''}`);
    const phone = [devName(m.device), m.screen ? `screen ${m.screen}` : null, m.lang ? `language ${m.lang}` : null, m.net ? `network ${m.net}` : null, m.app ? `app version ${m.app}` : null].filter(Boolean);
    if (phone.length) det('Phone and app', phone.join('; '));
    det('File', `${p.fileName}${m.file && m.file.name ? ` (made by the camera as ${m.file.name}${m.file.time ? `, ${IST(m.file.time)}` : ''})` : ''} - ${ex.w && ex.h ? `${ex.w} x ${ex.h} pixels, ` : ''}${fmtBytes(p.size)}, ${p.mime === 'image/png' ? 'PNG' : 'JPEG'}`);
    hashLine('SHA-256', p.sha, 8.2);
    hashLine('SHA-1', m.sha1, 8.2);
    hashLine('MD5', m.md5, 8.2);
    if (m.device_sha) {
      need(12);
      const okHash = m.device_sha === p.sha;
      text(okHash ? 'Checked: the SHA-256 worked out on the phone when the photo was taken is the same as that of the file received and kept.'
        : 'The SHA-256 worked out on the phone does not match the file received.', M, y, 8, bold, okHash ? GREEN : rgb(0.7, 0.1, 0.1));
      y -= 13;
    }
    if (m.notes || arts[`n${p.id}`]) {
      need(30);
      text('Notes', M, y, 9.5, bold, BLUE);
      if (m.notes_by) { const w = `written by ${m.notes_by}${m.notes_at ? `, ${IST(m.notes_at)}` : ''}`; text(w, A4[0] - M - font.widthOfTextAtSize(latin(w), 7.6), y + 1, 7.6, font, GREY); }
      y -= 13;
      value(`n${p.id}`, m.notes, M, A4[0] - 2 * M, 9);
    }
  }

  /* ------------------------------------------------------------ hash report --- */
  newPage();
  const hashPage = pages.length;
  centred('HASH REPORT', 13, bold);
  centred(law === 'iea' ? '(enclosed with the certificate under Section 65B(4) of the Indian Evidence Act, 1872)' : '(enclosed with the certificate under Section 63(4) of the Bharatiya Sakshya Adhiniyam, 2023 - see the Schedule)', 8.5, font, GREY);
  y -= 4;
  para(`${kase.independent ? `Independent capture${kase.ref ? ` (reference ${kase.ref})` : ''}` : `Case ${kase.case_no}`}. Spot photographs of: ${set.title}. SHA-256 is the primary value: it was worked out on the phone at the moment each photograph was taken and again by the server when the file was received, and the two agree for every file marked "checked". SHA-1 and MD5 values, worked out by the server, are given as well.`, { size: 9 });
  y -= 6; rule();
  for (const p of photos) {
    need(52);
    text(`${p.n}.  ${p.fileName}`, M, y, 9, bold);
    const r = `${fmtBytes(p.size)}  |  taken ${IST(p.meta.at)}${p.meta.device_sha === p.sha ? '  |  checked' : ''}`;
    text(r, A4[0] - M - font.widthOfTextAtSize(latin(r), 8), y, 8, font, GREY);
    y -= 12;
    hashLine('SHA-256', p.sha, 8.4, M + 14);
    hashLine('SHA-1', p.meta.sha1, 8.4, M + 14);
    hashLine('MD5', p.meta.md5, 8.4, M + 14);
    y -= 5;
  }
  rule();
  para('How to check a file: on Windows, certutil -hashfile <file> SHA256 (or SHA1, MD5); on Linux, sha256sum <file>; on a Mac, shasum -a 256 <file>. The value printed must be the same as the one above. The original files are given with SHA256SUMS, SHA1SUMS and MD5SUMS, which "sha256sum -c SHA256SUMS" (and sha1sum, md5sum) check in one step, and METADATA.json with every detail recorded.', { size: 8.5, color: GREY });
  para('The SHA-256 value of this report itself is recorded in the document index, where the file can be checked at any time.', { size: 8.5, color: GREY });

  /* --------------------------------------------- the camera's own data (EXIF) of each photo, in full --- */
  const withExif = photos.filter((p) => p.meta.exif && Array.isArray(p.meta.exif.all) && p.meta.exif.all.length);
  let exifPage = null;
  if (withExif.length) {
    newPage();
    exifPage = pages.length;
    centred('CAMERA DATA (EXIF) OF EACH PHOTOGRAPH', 12, bold);
    para('As written into each file by the phone\'s camera, read without changing the file (maker notes and thumbnails left out).', { size: 8.5, color: GREY });
    y -= 4;
    const colW = (A4[0] - 2 * M - 14) / 2;
    for (const p of withExif) {
      need(30);
      text(`${p.n}.  ${p.fileName}`, M, y, 9.5, bold);
      y -= 13;
      const items = p.meta.exif.all;
      for (let k = 0; k < items.length; k += 2) {
        need(10);
        [items[k], items[k + 1]].forEach((it, c) => {
          if (!it) return;
          let l = latin(`${it.name}: ${it.value}`);
          while (font.widthOfTextAtSize(l, 7.2) > colW && l.length > 12) l = `${l.slice(0, -4)}...`;
          page.drawText(l, { x: M + c * (colW + 14), y, size: 7.2, font, color: INK });
        });
        y -= 9.6;
      }
      y -= 8;
    }
  }

  /* ------------------------------------------------------------ certificate --- */
  newPage();
  const certPage = pages.length;
  const camList = devices.join('; ');
  const hashes = photos.map((p) => `${p.n}. ${p.fileName}: ${p.sha}`);
  if (law === 'iea') {
    centred('CERTIFICATE UNDER SECTION 65B(4) OF THE INDIAN EVIDENCE ACT, 1872', 11.5, bold);
    centred(`(${kase.case_no} - ${kase.petitioner} v. ${kase.respondent})`, 9, font, GREY);
    y -= 6;
    const paras = [
      'I, ______________________________, son/daughter/spouse of ______________________________, residing at ______________________________, do hereby certify as under:-',
      `1. That the electronic records produced are ${photos.length} digital photograph(s) of ${set.title}, taken on ${times.length ? IST(times[0]).replace(/ IST$/, '') : '__________'} with the mobile phone ${camList}, details of which are given in the spot evidence report to which this certificate is attached.`,
      '2. That I was in lawful control of the said mobile phone, which was used regularly by me to create and store information, and the photographs were taken by me / under my supervision in the ordinary course of that use.',
      '3. That throughout the material period the phone was operating properly, and at no time was it out of operation in a manner that could affect the electronic records or the accuracy of their contents.',
      '4. That the prints and the copies produced reproduce the photographs as they were taken; the original files are kept unaltered.',
      '5. That the SHA-256 hash values of the electronic records are:',
    ];
    for (const s of paras) { para(s, { size: 9.5 }); y -= 4; }
    for (const h of hashes) { need(12); page.drawText(latin(h), { x: M + 14, y, size: 7.6, font: mono, color: INK }); y -= 11; }
    y -= 4;
    para('6. That the statements made above are true to the best of my knowledge and belief.', { size: 9.5 });
    y -= 30;
    text('(Name and signature)', A4[0] - M - 150, y, 9.5, bold);
    y -= 14;
    text('Place: ______________          Date: ______________', M, y, 9.5);
  } else {
    centred('THE SCHEDULE', 11.5, bold);
    centred('[See section 63(4)(c)]', 9);
    centred('CERTIFICATE', 11.5, bold);
    y -= 2;
    centred('PART A', 10.5, bold);
    centred('(To be filled by the Party)', 9, font, GREY);
    const tick = (on) => (on ? '[X]' : '[  ]');
    const A = [
      'I, ____________________ (Name), Son/daughter/spouse of ____________________ residing/employed at ______________________________ do hereby solemnly affirm and sincerely state and submit as follows:-',
      'I have produced electronic record/output of the digital record taken from the following device/digital record source (tick mark):-',
      `${tick(false)} Computer / Storage Media   ${tick(false)} DVR   ${tick(true)} Mobile   ${tick(false)} Flash Drive   ${tick(false)} CD/DVD   ${tick(false)} Server   ${tick(false)} Cloud   ${tick(false)} Other`,
      `Other: ____________  Make & Model: ${camList || '____________'}  Color: ____________  Serial Number: ____________  IMEI/UIN/UID/MAC/Cloud ID ____________________ (as applicable) and any other relevant information, if any, about the device/digital record: ${photos.length} photograph(s) of ${set.title} taken on ${times.length ? IST(times[0]).replace(/ IST$/, '') : '________'} with the phone's camera through The Lawyer's Diary app, as described in the enclosed spot evidence report; the SHA-1 and MD5 values of each file are also given in the enclosed hash report (specify).`,
      'The digital device or the digital record source was under the lawful control for regularly creating, storing or processing information for the purposes of carrying out regular activities and during this period, the computer or the communication device was working properly and the relevant information was regularly fed into the computer during the ordinary course of business. If the computer/digital device at any point of time was not working properly or out of operation, then it has not affected the electronic/digital record or its accuracy.',
      `The digital device or the source of the digital record is:-  ${tick(false)} Owned   ${tick(false)} Maintained   ${tick(false)} Managed   ${tick(false)} Operated by me (select as applicable).`,
      'I state that the HASH value/s of the electronic/digital record/s is:',
    ];
    for (const s of A) { para(s, { size: 9 }); y -= 3; }
    for (const h of hashes) { need(11); page.drawText(latin(h), { x: M + 14, y, size: 7.4, font: mono, color: INK }); y -= 10.5; }
    y -= 2;
    para(`obtained through the following algorithm:-  ${tick(false)} SHA1   ${tick(true)} SHA256   ${tick(false)} MD5   ${tick(false)} Other ____________ (Legally acceptable standard)`, { size: 9 });
    para('(Hash report to be enclosed with the certificate) - enclosed.', { size: 9 });
    y -= 22;
    text('(Name and signature)', A4[0] - M - 150, y, 9.5, bold);
    y -= 14;
    para('Date (DD/MM/YYYY): __________   Time (IST): ________ hours (In 24 hours format)   Place: ______________', { size: 9 });
    y -= 10;
    need(260);
    centred('PART B', 10.5, bold);
    centred('(To be filled by the Expert)', 9, font, GREY);
    const B = [
      'I, ____________________ (Name), Son/daughter/spouse of ____________________ residing/employed at ______________________________ do hereby solemnly affirm and sincerely state and submit as follows:-',
      `The produced electronic record/output of the digital record are obtained from the following device/digital record source (tick mark):-  ${tick(false)} Computer / Storage Media  ${tick(false)} DVR  ${tick(false)} Mobile  ${tick(false)} Flash Drive  ${tick(false)} CD/DVD  ${tick(false)} Server  ${tick(false)} Cloud  ${tick(false)} Other`,
      'Other: ____________  Make & Model: ____________  Color: ____________  Serial Number: ____________  IMEI/UIN/UID/MAC/Cloud ID ____________________ (as applicable) and any other relevant information, if any, about the device/digital record ____________ (specify).',
      'I state that the HASH value/s of the electronic/digital record/s is ________________________________, obtained through the following algorithm:-',
      `${tick(false)} SHA1   ${tick(false)} SHA256   ${tick(false)} MD5   ${tick(false)} Other ____________ (Legally acceptable standard)`,
      '(Hash report to be enclosed with the certificate)',
    ];
    for (const s of B) { para(s, { size: 9 }); y -= 3; }
    y -= 22;
    text('(Name, designation and signature)', A4[0] - M - 190, y, 9.5, bold);
    y -= 14;
    para('Date (DD/MM/YYYY): __________   Time (IST): ________ hours (In 24 hours format)   Place: ______________', { size: 9 });
    y -= 6;
    para('Form as in the Schedule to the Bharatiya Sakshya Adhiniyam, 2023 (Act No. 47 of 2023; Gazette of India, 25 December 2023). Part A is signed by the person in charge of the phone; Part B is given by an expert after checking the hash values. Filled-in particulars are from the app and must be checked before signing.', { size: 7.8, color: GREY });
  }

  // contents on the cover, now that the page numbers are known
  {
    let cy = contentsAt.y;
    const cp = contentsAt.page;
    const entry = (s, n) => {
      const l = latin(s).slice(0, 95);
      cp.drawText(l, { x: M + 8, y: cy, size: 9, font, color: INK });
      const pn = `page ${n}`;
      cp.drawText(pn, { x: A4[0] - M - font.widthOfTextAtSize(pn, 9), y: cy, size: 9, font, color: GREY });
      cy -= 12;
    };
    photos.forEach((p, i) => entry(`Photograph ${p.n}${p.meta.caption && !arts[`c${p.id}`] ? ` - ${p.meta.caption}` : ''}`, photoPage[i]));
    entry('Hash report (SHA-256, SHA-1, MD5)', hashPage);
    if (exifPage) entry('Camera data (EXIF) of each photograph', exifPage);
    entry(law === 'iea' ? 'Certificate under Section 65B(4), Indian Evidence Act' : 'Certificate in the Schedule, Section 63(4) BSA (Part A and Part B)', certPage);
  }
  // footer on every page
  const total = pages.length;
  pages.forEach((pg, i) => {
    pg.drawLine({ start: { x: M, y: FOOT - 4 }, end: { x: A4[0] - M, y: FOOT - 4 }, thickness: 0.4, color: LINE });
    let head = `${kase.case_no}  |  Spot photographs: ${set.title}  |  Page ${i + 1} of ${total}`;
    while (bold.widthOfTextAtSize(latin(head), 6.6) > A4[0] - 2 * M && head.length > 30) head = head.replace(/Spot photographs: (.*?)(\S)\s*\|/, (mm, t1) => `Spot photographs: ${t1.slice(0, -4)}... |`);
    pg.drawText(latin(head), { x: M, y: FOOT - 13, size: 6.6, font: bold, color: GREY });
    let f = L.foot;
    while (font.widthOfTextAtSize(f, 6.2) > A4[0] - 2 * M && f.length > 20) f = `${f.slice(0, -5)}...`;
    pg.drawText(f, { x: M, y: FOOT - 22, size: 6.2, font, color: GREY });
  });
  return { buffer: Buffer.from(await out.save()), pages: total };
}

/* --------------------------------------------- the originals as a ZIP (stored, not compressed) --- */
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (buf) => { let c = -1; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const dosTime = (d) => ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xffff;
const dosDate = (d) => (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xffff;

/** Write a ZIP of { name, data: Buffer } entries to a writable stream (one file in memory at a time is enough for photos). */
export async function writeZip(stream, entries) {
  const now = new Date(), central = [];
  let offset = 0;
  const put = (b) => new Promise((ok) => { if (stream.write(b)) ok(); else stream.once('drain', ok); });
  for (const e of entries) {
    const data = typeof e.data === 'function' ? await e.data() : e.data;
    const name = Buffer.from(e.name, 'utf8');
    const crc = crc32(data);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(0, 8);
    h.writeUInt16LE(dosTime(now), 10); h.writeUInt16LE(dosDate(now), 12); h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(name.length, 26); h.writeUInt16LE(0, 28);
    await put(h); await put(name); await put(data);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(0, 10);
    c.writeUInt16LE(dosTime(now), 12); c.writeUInt16LE(dosDate(now), 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20);
    c.writeUInt32LE(data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(offset, 42);
    central.push(Buffer.concat([c, name]));
    offset += 30 + name.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  await put(cd); await put(end);
  stream.end();
}
