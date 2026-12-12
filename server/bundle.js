/**
 * Exhibit stamps and paper books.
 *
 * A stamp ("Ex. P-1 · CS 245/2025") is drawn on a copy, never on the stored file, so the original keeps its
 * fingerprint. A paper book merges the chosen documents (PDFs and photos) into one PDF: an index page with
 * page ranges, continuous page numbers on every page, the exhibit stamp on each document's first page and a
 * bookmark per document. Word and other files cannot be merged and are reported back.
 */
import fs from 'node:fs';
import { PDFDocument, StandardFonts, rgb, PDFName, PDFHexString } from 'pdf-lib';
import { latin } from './scan.js';
import { photoInfo, placeUpright } from './exif.js';

const A4 = [595.28, 841.89];
const INK = rgb(0.08, 0.2, 0.55);

/** "P-1" -> "Ex. P-1"; anything the advocate wrote in full ("Annexure P-3", "Mark A") is kept as written. */
export const markText = (m) => {
  const s = String(m || '').trim();
  return /^[pdcx]\s*-?\s*\d+[a-z]?$/i.test(s) ? `Ex. ${s.toUpperCase().replace(/\s+/g, '').replace(/^([PDCX])(\d)/, '$1-$2')}` : s;
};

/** Load a stored document as PDF pages (a photo becomes a page of its own). */
async function asPdf(file, mime) {
  const bytes = fs.readFileSync(file);
  if (mime === 'application/pdf') return PDFDocument.load(bytes, { ignoreEncryption: true });
  if (mime === 'image/jpeg' || mime === 'image/png') {
    const doc = await PDFDocument.create();
    const img = mime === 'image/png' ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
    const page = doc.addPage(A4);
    const m = 36;
    placeUpright(page, img, photoInfo(bytes, mime).orientation, { x: m, y: m, w: A4[0] - 2 * m, h: A4[1] - 2 * m }, 1.5);   // a phone photo the right way up
    return doc;
  }
  return null;
}
export const mergeable = (mime) => ['application/pdf', 'image/jpeg', 'image/png'].includes(mime);

function drawStamp(page, font, bold, mark, caseNo, below = 0) {
  const { width, height } = page.getSize();
  const text = latin(markText(mark));
  const sub = latin(caseNo);
  const size = 11, subSize = 7.5;
  const w = Math.max(bold.widthOfTextAtSize(text, size), font.widthOfTextAtSize(sub, subSize)) + 18;
  const h = 32;
  const x = width - w - 28, y = height - h - 24 - below;
  page.drawRectangle({ x, y, width: w, height: h, color: rgb(1, 1, 1), opacity: 0.88, borderColor: INK, borderWidth: 1.2 });
  page.drawText(text, { x: x + 9, y: y + 15, size, font: bold, color: INK });
  page.drawText(sub, { x: x + 9, y: y + 6, size: subSize, font, color: INK });
}

/** "SHA-256 of the original file: ..." in small type, at the top right of a page (under the stamp when there is one). */
function drawHash(page, font, mono, sha, below) {
  const { width, height } = page.getSize();
  const label = 'SHA-256 of the original file: ', size = 6.4;
  const w = font.widthOfTextAtSize(label, size) + mono.widthOfTextAtSize(sha, size);
  const x = width - w - 28, y = height - 24 - below - 9;
  page.drawRectangle({ x: x - 3, y: y - 2.5, width: w + 6, height: size + 4, color: rgb(1, 1, 1), opacity: 0.88 });
  page.drawText(label, { x, y, size, font, color: INK });
  page.drawText(sha, { x: x + font.widthOfTextAtSize(label, size), y, size, font: mono, color: INK });
}

/** A copy of one document with its exhibit stamp on the first page, and the SHA-256 of the file it was made from. */
export async function stampedCopy(file, mime, mark, caseNo, sha = null) {
  const src = await asPdf(file, mime);
  if (!src) return null;
  const font = await src.embedFont(StandardFonts.Helvetica);
  const bold = await src.embedFont(StandardFonts.HelveticaBold);
  const mono = await src.embedFont(StandardFonts.Courier);
  if (mark) drawStamp(src.getPage(0), font, bold, mark, caseNo);
  if (sha) drawHash(src.getPage(0), font, mono, sha, mark ? 32 : 0);
  return Buffer.from(await src.save());
}

function wrapText(font, text, size, width) {
  const out = [];
  let line = '';
  for (const w of String(text).split(/\s+/)) {
    const next = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(next, size) > width && line) { out.push(line); line = w; } else line = next;
  }
  if (line) out.push(line);
  return out.length ? out : [''];
}

function addOutline(doc, entries) {
  if (!entries.length) return;
  const ctx = doc.context;
  const root = ctx.nextRef();
  const refs = entries.map(() => ctx.nextRef());
  entries.forEach((e, i) => {
    const page = doc.getPage(e.pageIndex);
    ctx.assign(refs[i], ctx.obj({
      Title: PDFHexString.fromText(e.title), Parent: root, Dest: [page.ref, 'XYZ', null, null, null],
      ...(i > 0 ? { Prev: refs[i - 1] } : {}), ...(i < refs.length - 1 ? { Next: refs[i + 1] } : {}),
    }));
  });
  ctx.assign(root, ctx.obj({ Type: 'Outlines', First: refs[0], Last: refs[refs.length - 1], Count: refs.length }));
  doc.catalog.set(PDFName.of('Outlines'), root);
  doc.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
}

/**
 * docs: [{ title, exhibit, doc_date, file, mime }] in the order chosen.
 * info: { caseNo, parties, court, title, position: 'bottom' | 'top', stamp: bool, by }.
 * Returns { buffer, pages, rows: [{ title, from, to }], skipped: [title] }.
 */
export async function paperBook(docs, info) {
  const out = await PDFDocument.create();
  const font = await out.embedFont(StandardFonts.Helvetica);
  const bold = await out.embedFont(StandardFonts.HelveticaBold);
  const mono = await out.embedFont(StandardFonts.Courier);
  out.setTitle(latin(info.title));
  out.setAuthor(latin(info.by || ''));
  out.setProducer('The Lawyer\'s Diary');
  out.setCreationDate(new Date());

  // load first, to know every document's length for the index
  const parts = [];
  const skipped = [];
  for (const d of docs) {
    let src = null;
    try { src = mergeable(d.mime) && fs.existsSync(d.file) ? await asPdf(d.file, d.mime) : null; } catch { src = null; }
    if (!src || !src.getPageCount()) { skipped.push(d.title); continue; }
    parts.push({ d, src, n: src.getPageCount() });
  }

  // the index is laid out twice: once to count its pages (the documents are numbered after it), once to draw it
  const colW = [34, 250, 98, 66, 58];
  const x0 = 46, tableW = colW.reduce((a, b) => a + b, 0);
  function layIndex(rows, pages) {
    let pi = 0, y = A4[1] - 60;
    const page = () => (pages ? pages[pi] : null);
    const text = (str, x, yy, f = font, size = 10) => { if (page()) page().drawText(latin(str), { x, y: yy, size, font: f, color: rgb(0.08, 0.08, 0.12) }); };
    const center = (str, yy, f, size) => text(str, (A4[0] - f.widthOfTextAtSize(latin(str), size)) / 2, yy, f, size);
    const line = (yy, th, c) => { if (page()) page().drawLine({ start: { x: x0, y: yy }, end: { x: x0 + tableW, y: yy }, thickness: th, color: c }); };
    const header = () => {
      let x = x0;
      ['S. No.', 'Particulars', 'Exhibit / Annexure', 'Date', 'Pages'].forEach((h, i) => { text(h, x + 4, y, bold, 9); x += colW[i]; });
      y -= 6; line(y, 0.8, rgb(0.3, 0.3, 0.3)); y -= 14;
    };
    if (info.court) { center(info.court.toUpperCase(), y, bold, 11); y -= 18; }
    center(info.caseNo, y, bold, 11); y -= 16;
    for (const l of wrapText(font, latin(info.parties), 10, A4[0] - 140)) { center(l, y, font, 10); y -= 13; }
    y -= 10; center('INDEX', y, bold, 14); y -= 26;
    header();
    rows.forEach((r, i) => {
      const lines = wrapText(font, latin(r.title), 9.5, colW[1] - 8);
      if (y - lines.length * 12 < 60) { pi += 1; y = A4[1] - 60; header(); }
      let x = x0;
      text(`${i + 1}.`, x + 4, y, font, 9.5); x += colW[0];
      lines.forEach((l, k) => text(l, x + 4, y - k * 12, font, 9.5)); x += colW[1];
      text(markText(r.exhibit) || '-', x + 4, y, font, 9.5); x += colW[2];
      text(r.date ? String(r.date).slice(0, 10).split('-').reverse().join('.') : '-', x + 4, y, font, 9.5); x += colW[3];
      text(r.from === undefined ? '' : r.from === r.to ? `${r.from}` : `${r.from} - ${r.to}`, x + 4, y, font, 9.5);
      const sep = y - (lines.length - 1) * 12 - 6;
      line(sep, 0.3, rgb(0.75, 0.75, 0.75));
      y = sep - 13;
    });
    // the SHA-256 of each document as kept in the case file, so every copy in the book can be checked against it
    const hashed = rows.filter((r) => r.sha);
    if (hashed.length) {
      if (y - 40 < 60) { pi += 1; y = A4[1] - 60; }
      y -= 6;
      text('SHA-256 values of the documents as kept in the case file', x0, y, bold, 9); y -= 13;
      rows.forEach((r, i) => {
        if (!r.sha) return;
        if (y < 60) { pi += 1; y = A4[1] - 60; }
        text(`${i + 1}.`, x0 + 4, y, font, 8.5);
        if (page()) page().drawText(r.sha, { x: x0 + 24, y, size: 8, font: mono, color: rgb(0.08, 0.08, 0.12) });
        y -= 11;
      });
    }
    if (skipped.length) {
      const note = wrapText(font, `Not included (only PDFs and photos can be merged): ${skipped.map(latin).join('; ')}`, 8.5, A4[0] - 92);
      if (y - note.length * 11 - 8 < 40) { pi += 1; y = A4[1] - 60; }
      y -= 8;
      for (const l of note) { text(l, x0, y, font, 8.5); y -= 11; }
    }
    return pi + 1;
  }
  const indexPages = layIndex(parts.map(({ d }) => ({ title: d.title, exhibit: d.exhibit, date: d.doc_date, sha: d.sha })), null);
  const idx = Array.from({ length: indexPages }, () => out.addPage(A4));

  // the documents, numbered from 1
  const rows = [];
  const outline = [];
  let pageNo = 0;
  for (const { d, src } of parts) {
    const copied = await out.copyPages(src, src.getPageIndices());
    const from = pageNo + 1;
    copied.forEach((p, i) => {
      out.addPage(p);
      pageNo += 1;
      if (i === 0 && info.stamp && d.exhibit) drawStamp(p, font, bold, d.exhibit, info.caseNo, info.position === 'top' ? 22 : 0);
      const { width, height } = p.getSize();
      const label = `${pageNo}`;
      const tw = bold.widthOfTextAtSize(label, 10);
      const px = info.position === 'top' ? width - tw - 30 : (width - tw) / 2;
      const py = info.position === 'top' ? height - 22 : 40;      // above a scan's footer band
      p.drawRectangle({ x: px - 6, y: py - 4, width: tw + 12, height: 16, color: rgb(1, 1, 1), opacity: 0.9 });
      p.drawText(label, { x: px, y: py, size: 10, font: bold, color: rgb(0.05, 0.05, 0.05) });
    });
    rows.push({ title: d.title, exhibit: d.exhibit || '', date: d.doc_date || '', sha: d.sha || null, from, to: pageNo });
    outline.push({ title: `${rows.length}. ${d.title}`, pageIndex: indexPages + from - 1 });
  }

  // write the index, now with the page ranges
  layIndex(rows, idx);
  idx.forEach((p) => p.drawText(`Index`, { x: A4[0] / 2 - 12, y: 14, size: 9, font, color: rgb(0.4, 0.4, 0.4) }));
  addOutline(out, [{ title: 'Index', pageIndex: 0 }, ...outline]);
  return { buffer: Buffer.from(await out.save()), pages: pageNo, indexPages, rows, skipped };
}
