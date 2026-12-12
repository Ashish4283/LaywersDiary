import { degrees } from 'pdf-lib';

/**
 * What a photo file says about itself: pixel size, and for a JPEG the camera's EXIF data (make, model, the camera's
 * own date and time, orientation, GPS if the camera recorded it). Read only; the file is never changed.
 */

const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

function readIfd(view, tiff, off, le) {
  const out = {};
  if (off + 2 > view.byteLength) return out;
  const n = view.getUint16(off, le);
  for (let i = 0; i < n; i++) {
    const e = off + 2 + i * 12;
    if (e + 12 > view.byteLength) break;
    const tag = view.getUint16(e, le), type = view.getUint16(e + 2, le), count = view.getUint32(e + 4, le);
    const size = (TYPE_SIZE[type] || 1) * count;
    const at = size > 4 ? tiff + view.getUint32(e + 8, le) : e + 8;
    if (at + size > view.byteLength) continue;
    let v;
    if (type === 2) v = String.fromCharCode(...new Uint8Array(view.buffer, view.byteOffset + at, count)).replace(/\0+$/, '').trim();
    else if (type === 3) v = count === 1 ? view.getUint16(at, le) : Array.from({ length: count }, (_, k) => view.getUint16(at + k * 2, le));
    else if (type === 4) v = count === 1 ? view.getUint32(at, le) : Array.from({ length: count }, (_, k) => view.getUint32(at + k * 4, le));
    else if (type === 5 || type === 10) {
      const rat = (k) => { const a = type === 5 ? view.getUint32(at + k * 8, le) : view.getInt32(at + k * 8, le); const b = type === 5 ? view.getUint32(at + k * 8 + 4, le) : view.getInt32(at + k * 8 + 4, le); return b ? a / b : 0; };
      v = count === 1 ? rat(0) : Array.from({ length: count }, (_, k) => rat(k));
    } else if (type === 1 || type === 7) v = count === 1 ? view.getUint8(at) : Array.from(new Uint8Array(view.buffer, view.byteOffset + at, Math.min(count, 64)));
    out[tag] = v;
  }
  return out;
}

const dms = (v, ref) => (Array.isArray(v) && v.length === 3 ? (v[0] + v[1] / 60 + v[2] / 3600) * (/[SW]/.test(ref || '') ? -1 : 1) : null);

/** Width and height of a JPEG (from its SOF marker) or a PNG (IHDR). */
function pixelSize(buf, mime) {
  if (mime === 'image/png' && buf.length > 24) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const m = buf[i + 1];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
}

/**
 * Draw an embedded photo the right way up (EXIF orientation 1, 3, 6 or 8; mirrored ones as their turned twin), as large as
 * fits in the box { x, y, w, h } (y = bottom), centred. Returns where it landed: { x, y, w, h }.
 */
export function placeUpright(page, img, orientation, box, maxScale = Infinity) {
  const o = Number(orientation) || 1;
  const turn = [5, 6, 7, 8].includes(o);
  const showW = turn ? img.height : img.width, showH = turn ? img.width : img.height;
  const sc = Math.min(box.w / showW, box.h / showH, maxScale);
  const dw = img.width * sc, dh = img.height * sc, w = showW * sc, h = showH * sc;
  const x = box.x + (box.w - w) / 2, y = box.y + (box.h - h) / 2;
  if (o === 6 || o === 5) page.drawImage(img, { x, y: y + dw, width: dw, height: dh, rotate: degrees(-90) });
  else if (o === 8 || o === 7) page.drawImage(img, { x: x + dh, y, width: dw, height: dh, rotate: degrees(90) });
  else if (o === 3 || o === 4) page.drawImage(img, { x: x + dw, y: y + dh, width: dw, height: dh, rotate: degrees(180) });
  else page.drawImage(img, { x, y, width: dw, height: dh });
  return { x, y, w, h };
}

// names of the EXIF tags worth showing; every other tag is listed by its number
const NAMES = {
  IFD0: { 0x0100: 'ImageWidth', 0x0101: 'ImageLength', 0x0103: 'Compression', 0x010e: 'ImageDescription', 0x010f: 'Make', 0x0110: 'Model', 0x0112: 'Orientation', 0x011a: 'XResolution', 0x011b: 'YResolution', 0x0128: 'ResolutionUnit',
    0x0131: 'Software', 0x0132: 'DateTime', 0x013b: 'Artist', 0x0213: 'YCbCrPositioning', 0x8298: 'Copyright' },
  Exif: { 0x0001: 'InteroperabilityIndex', 0x0002: 'InteroperabilityVersion', 0x829a: 'ExposureTime', 0x829d: 'FNumber', 0x8822: 'ExposureProgram', 0x8827: 'ISOSpeedRatings', 0x8830: 'SensitivityType', 0x9000: 'ExifVersion',
    0x9003: 'DateTimeOriginal', 0x9004: 'DateTimeDigitized', 0x9010: 'OffsetTime', 0x9011: 'OffsetTimeOriginal', 0x9012: 'OffsetTimeDigitized',
    0x9101: 'ComponentsConfiguration', 0x9201: 'ShutterSpeedValue', 0x9202: 'ApertureValue', 0x9203: 'BrightnessValue', 0x9204: 'ExposureBiasValue',
    0x9205: 'MaxApertureValue', 0x9206: 'SubjectDistance', 0x9207: 'MeteringMode', 0x9208: 'LightSource', 0x9209: 'Flash', 0x920a: 'FocalLength',
    0x9290: 'SubSecTime', 0x9291: 'SubSecTimeOriginal', 0x9292: 'SubSecTimeDigitized', 0xa000: 'FlashpixVersion', 0xa001: 'ColorSpace',
    0xa002: 'PixelXDimension', 0xa003: 'PixelYDimension', 0xa217: 'SensingMethod', 0xa300: 'FileSource', 0xa301: 'SceneType', 0xa401: 'CustomRendered', 0xa402: 'ExposureMode', 0xa403: 'WhiteBalance',
    0xa404: 'DigitalZoomRatio', 0xa405: 'FocalLengthIn35mmFilm', 0xa406: 'SceneCaptureType', 0xa420: 'ImageUniqueID', 0xa431: 'BodySerialNumber',
    0xa432: 'LensSpecification', 0xa433: 'LensMake', 0xa434: 'LensModel' },
  GPS: { 0x00: 'GPSVersionID', 0x01: 'GPSLatitudeRef', 0x02: 'GPSLatitude', 0x03: 'GPSLongitudeRef', 0x04: 'GPSLongitude', 0x05: 'GPSAltitudeRef',
    0x06: 'GPSAltitude', 0x07: 'GPSTimeStamp', 0x0b: 'GPSDOP', 0x0c: 'GPSSpeedRef', 0x0d: 'GPSSpeed', 0x10: 'GPSImgDirectionRef', 0x11: 'GPSImgDirection',
    0x12: 'GPSMapDatum', 0x1b: 'GPSProcessingMethod', 0x1d: 'GPSDateStamp', 0x1f: 'GPSHPositioningError' },
};
const SKIP = new Set([0x8769, 0x8825, 0xa005, 0x927c, 0x9286, 0x0201, 0x0202, 0xc4a5]);   // pointers, maker notes, thumbnails, print data
// byte values that are really text (versions, a processing method), per directory: the same number means other things elsewhere
const TEXTY = { IFD0: new Set(), Exif: new Set([0x0002, 0x9000, 0xa000]), GPS: new Set([0x1b, 0x1c]) };
const DOTTED = { IFD0: new Set(), Exif: new Set([0x9101]), GPS: new Set([0x00]) };
function show(ifd, tag, v) {
  if (Array.isArray(v)) {
    const bytes = v.every((b) => Number.isInteger(b) && b >= 0 && b < 256);
    if (bytes && TEXTY[ifd].has(tag)) return String.fromCharCode(...v.filter((b) => b >= 32 && b < 127)).trim() || v.join('.');
    if (bytes && DOTTED[ifd].has(tag)) return v.join('.');
    return v.map((x) => (typeof x === 'number' && !Number.isInteger(x) ? Number(x.toFixed(6)) : x)).join(', ');
  }
  return typeof v === 'number' && !Number.isInteger(v) ? String(Number(v.toFixed(6))) : String(v);
}
const listOf = (ifd, tags) => Object.entries(tags).filter(([k]) => !SKIP.has(Number(k)))
  .map(([k, v]) => ({ ifd, name: NAMES[ifd][Number(k)] || `0x${Number(k).toString(16).padStart(4, '0')}`, value: show(ifd, Number(k), v).slice(0, 160) }));

/**
 * What a photo file says about itself: { w, h, make, model, software, taken, offset, orientation, gps: { lat, lng, alt }, lens, settings,
 * all: [{ ifd, name, value }] } - fields only when present; "all" is every readable EXIF tag (maker notes and thumbnails left out).
 */
export function photoInfo(buf, mime) {
  const info = {};
  const px = pixelSize(buf, mime);
  if (px) { info.w = px.w; info.h = px.h; }
  if (mime !== 'image/jpeg') return info;
  let i = 2;
  while (i + 4 < buf.length && buf[i] === 0xff) {
    const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
    if (m === 0xe1 && buf.toString('latin1', i + 4, i + 10) === 'Exif\0\0') {
      try {
        const view = new DataView(buf.buffer, buf.byteOffset + i + 10, Math.min(len - 8, buf.length - i - 10));
        const le = view.getUint16(0) === 0x4949;
        const ifd0 = readIfd(view, 0, view.getUint32(4, le), le);
        const ex = ifd0[0x8769] ? readIfd(view, 0, ifd0[0x8769], le) : {};
        const gps = ifd0[0x8825] ? readIfd(view, 0, ifd0[0x8825], le) : {};
        if (ifd0[0x010f]) info.make = String(ifd0[0x010f]).slice(0, 60);
        if (ifd0[0x0110]) info.model = String(ifd0[0x0110]).slice(0, 80);
        if (ifd0[0x0131]) info.software = String(ifd0[0x0131]).slice(0, 80);
        if (ifd0[0x0112]) info.orientation = Number(ifd0[0x0112]) || 1;
        const taken = ex[0x9003] || ifd0[0x0132];
        if (taken) info.taken = String(taken).slice(0, 19);                      // "2026:10:18 10:42:13", the camera's own clock
        if (ex[0x9011]) info.offset = String(ex[0x9011]).slice(0, 6);           // "+05:30"
        if (/^\d+$/.test(String(ex[0x9291] ?? '').trim())) info.subsec = String(ex[0x9291]).trim().slice(0, 6);   // "951": the shutter at .951 s
        const lens = [ex[0xa433], ex[0xa434]].filter(Boolean).join(' ');
        if (lens) info.lens = lens.slice(0, 100);
        const exp = ex[0x829a];
        const settings = [ex[0x829d] ? `f/${Number(ex[0x829d]).toFixed(1)}` : null, exp ? (exp < 1 ? `1/${Math.round(1 / exp)} s` : `${exp} s`) : null,
          ex[0x8827] ? `ISO ${Array.isArray(ex[0x8827]) ? ex[0x8827][0] : ex[0x8827]}` : null, ex[0x920a] ? `${Number(ex[0x920a]).toFixed(1)} mm` : null,
          Number.isFinite(ex[0x9209]) ? ((ex[0x9209] & 1) ? 'flash fired' : 'no flash') : null].filter(Boolean);
        if (settings.length) info.settings = settings.join(', ');
        info.all = [...listOf('IFD0', ifd0), ...listOf('Exif', ex), ...listOf('GPS', gps)].slice(0, 120);
        const lat = dms(gps[2], gps[1]), lng = dms(gps[4], gps[3]);
        if (Number.isFinite(lat) && Number.isFinite(lng) && (lat || lng)) {
          info.gps = { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
          if (Number.isFinite(gps[6])) info.gps.alt = Math.round(gps[6] * (gps[5] === 1 ? -1 : 1));
        }
      } catch { /* unreadable EXIF: report the pixel size only */ }
      break;
    }
    if (m === 0xda) break;                                                       // start of the image data: no EXIF before it
    i += 2 + len;
  }
  return info;
}
