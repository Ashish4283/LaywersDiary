/**
 * Paper to PDF: page photos taken in the app become one searchable PDF.
 *
 * Each page is read with Tesseract (English and/or Hindi) into a PDF page that carries the image and an
 * invisible text layer; without Tesseract (a developer machine) the image is placed as it is. Every page
 * gets a footer: the case, the document and page number, when and where the photo was taken and by whom,
 * the fingerprint (SHA-256) of the photo, and what the copy is in evidence. A last page records the
 * capture in full. The fingerprint of the finished PDF is kept in the database, so the file can later be
 * shown to be unchanged.
 *
 * Jobs run one at a time (the server has one processor); the app polls the document's status.
 */
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { tenantCtx } from './db.js';

const run = (cmd, args, opts = {}) => new Promise((resolve, reject) => {
  execFile(cmd, args, { timeout: 120_000, maxBuffer: 8 * 1024 * 1024, ...opts }, (err, stdout, stderr) => (err ? reject(Object.assign(err, { stderr })) : resolve(stdout)));
});
let HAS_OCR = null;
export async function ocrAvailable() {
  if (HAS_OCR === null) HAS_OCR = await run('tesseract', ['--version']).then(() => true, () => false);
  return HAS_OCR;
}

export const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// pdf-lib's standard fonts carry Latin text only: other scripts are named, not drawn
export const latin = (s) => String(s ?? '').replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .replace(/₹/g, 'Rs ').replace(/[ऀ-ॿ]+(?:[\sऀ-ॿ]*[ऀ-ॿ])?/g, '[Hindi]').replace(/[^\x20-\x7e -ÿ]/g, '');

export const IST = (iso) => {
  if (!iso) return 'not recorded';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'not recorded';
  return `${new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(d)} IST`;
};
const where = (p) => (p && Number.isFinite(p.lat) && Number.isFinite(p.lng)
  ? `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}${Number.isFinite(p.acc) ? ` (+/-${Math.round(p.acc)} m)` : ''}` : 'location not recorded');

// What the copy is in evidence, in the words of the two Acts (BSA for proceedings from 1 July 2024).
export const EVIDENCE_NOTE = [
  'This PDF is a copy of a paper document, made by photographing the original (a mechanical process).',
  'Under the Bharatiya Sakshya Adhiniyam, 2023, a copy made from the original by a mechanical process is secondary evidence (section 58(ii)), and a photograph of an original is secondary evidence of its contents if it is proved that the thing photographed was the original (section 58, Illustration (a)). The capture details on this page help prove that. Secondary evidence may be given in the cases listed in section 60.',
  'The PDF is also an electronic record (sections 61 to 63). To prove it, file the certificate under section 63(4).',
  'The paper original remains the primary evidence (section 57): keep it safe and produce it if required.',
  'For proceedings pending on 1 July 2024 the Indian Evidence Act, 1872 applies instead: sections 63(2), 65, 65A, 65B and 62 respectively.',
];
const FOOTER_NOTE = 'Scanned copy = secondary evidence: BSA s.58(ii) & Illus.(a) [IEA s.63(2)]; given where s.60 [s.65] applies; e-record s.63 [s.65B] certificate. Original = primary evidence (s.57 [s.62]).';

export function wrap(font, text, size, width) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const w of para.split(' ')) {
      const next = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(next, size) > width && line) { out.push(line); line = w; } else line = next;
    }
    out.push(line);
  }
  return out;
}

/** One page image (JPEG/PNG) -> a PDF (searchable when Tesseract is there) and its text. */
async function pagePdf(img, lang, dir, i) {
  if (await ocrAvailable()) {
    const base = path.join(dir, `p${i}`);
    await run('tesseract', [img, base, '-l', lang, '--dpi', '200', 'pdf', 'txt'], { env: { ...process.env, OMP_THREAD_LIMIT: '1' } });
    return { pdf: fs.readFileSync(`${base}.pdf`), text: fs.readFileSync(`${base}.txt`, 'utf8') };
  }
  return { pdf: null, text: '' };
}

/**
 * Build the PDF. pages: [{ file, mime, sha, at, lat, lng, acc }]; info: { caseNo, seq, title, by, device, lang }.
 * Returns { buffer, text, pages }.
 */
export async function buildPdf(pages, info, workDir) {
  const out = await PDFDocument.create();
  const font = await out.embedFont(StandardFonts.Helvetica);
  const bold = await out.embedFont(StandardFonts.HelveticaBold);
  out.setTitle(latin(`${info.caseNo} - ${info.title}`));
  out.setAuthor(latin(info.by));
  out.setSubject('Scanned copy made with The Lawyer\'s Diary');
  out.setProducer('The Lawyer\'s Diary');
  out.setCreationDate(new Date());
  const texts = [];
  const n = pages.length;
  for (let i = 0; i < n; i++) {
    const p = pages[i];
    const { pdf, text } = await pagePdf(p.file, info.lang, workDir, i);
    texts.push(text.trim());
    // the photographed page sits above a white band for the footer; nothing of the photo is covered
    const band = 34;
    let page, width;
    if (pdf) {
      const [src] = await out.embedPdf(pdf, [0]);              // the picture with its invisible recognised text
      width = src.width;
      page = out.addPage([src.width, src.height + band]);
      page.drawPage(src, { x: 0, y: band });
    } else {
      const bytes = fs.readFileSync(p.file);
      const image = p.mime === 'image/png' ? await out.embedPng(bytes) : await out.embedJpg(bytes);
      const w = (image.width / 200) * 72, h = (image.height / 200) * 72;
      width = w;
      page = out.addPage([w, h + band]);
      page.drawImage(image, { x: 0, y: band, width: w, height: h });
    }
    page.drawRectangle({ x: 0, y: 0, width, height: band, color: rgb(1, 1, 1) });
    page.drawLine({ start: { x: 18, y: band - 2 }, end: { x: width - 18, y: band - 2 }, thickness: 0.4, color: rgb(0.6, 0.6, 0.6) });
    const size = Math.max(5.2, Math.min(6.6, width / 95));
    const lines = [
      `${latin(info.caseNo)}  |  Document ${info.seq}: ${latin(info.title)}  |  Page ${i + 1} of ${n}`,
      `Photographed ${IST(p.at)} at ${where(p)} by ${latin(info.by)}  |  photo SHA-256 ${p.sha.slice(0, 24)}...`,
      FOOTER_NOTE,
    ];
    lines.forEach((l, k) => {
      let s = l;
      while (font.widthOfTextAtSize(s, size) > width - 36 && s.length > 20) s = `${s.slice(0, -4)}...`;
      page.drawText(s, { x: 18, y: band - 11 - k * (size + 2.2), size, font: k === 0 ? bold : font, color: rgb(0.2, 0.2, 0.25) });
    });
  }

  // the capture record
  const rec = out.addPage([595.28, 841.89]);
  let y = 800;
  const line = (s, { f = font, size = 9.5, gap = 13, x = 50 } = {}) => {
    for (const l of wrap(f, latin(s), size, 495 - (x - 50))) {
      if (y < 60) return;
      rec.drawText(l, { x, y, size, font: f, color: rgb(0.1, 0.1, 0.15) });
      y -= gap;
    }
  };
  line('CAPTURE RECORD', { f: bold, size: 14, gap: 22 });
  line(`Case: ${info.caseNo}`);
  line(`Document ${info.seq}: ${info.title}`);
  if (info.docDate) line(`Date of the document: ${info.docDate}`);
  line(`Pages: ${n}   |   Text recognition: ${info.ocr ? `Tesseract (${info.lang.replace('+', ' and ').replace('eng', 'English').replace('hin', 'Hindi')})` : 'not run'}`);
  line(`Photographed by: ${info.by}   |   Saved: ${IST(new Date().toISOString())}`);
  line(`Device: ${info.device || 'not recorded'}`);
  y -= 6;
  line('Pages', { f: bold, size: 10.5, gap: 15 });
  pages.forEach((p, i) => {
    line(`${i + 1}.  ${IST(p.at)}  |  ${where(p)}`, { size: 8.6, gap: 11 });
    line(`photo SHA-256 ${p.sha}`, { size: 7.6, gap: 13, x: 66 });
  });
  y -= 6;
  line('What this copy is in evidence', { f: bold, size: 10.5, gap: 15 });
  for (const s of EVIDENCE_NOTE) { line(s, { size: 8.8, gap: 12 }); y -= 4; }
  y -= 6;
  line('The fingerprint (SHA-256) of this whole PDF is kept by The Lawyer\'s Diary when it is saved; the app can check at any time that the file has not been changed since.', { size: 8.4, gap: 11 });
  const buffer = Buffer.from(await out.save());
  return { buffer, text: texts.map((tx, i) => `--- page ${i + 1} ---\n${tx}`).join('\n\n'), pages: n };
}

/* -------------------------------------------------------------- the queue --- */
const QUEUE = [];
let busy = false;
export function enqueue(job) {
  // a job runs in the chamber that queued it (production: each chamber has its own database)
  const st = tenantCtx.getStore();
  QUEUE.push(st ? () => tenantCtx.run(st, job) : job);
  pump();
}
async function pump() {
  if (busy) return;
  const job = QUEUE.shift();
  if (!job) return;
  busy = true;
  try { await job(); } catch (e) { console.error('[scan]', e.message, e.stderr || ''); } finally { busy = false; setImmediate(pump); }
}
export const queueLength = () => QUEUE.length + (busy ? 1 : 0);
