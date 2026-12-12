/**
 * Shared text handling for the law library search: lower-casing, Devanagari digits, stop words
 * and a light English stemmer (the same for the index and the query).
 */
export const STOP = new Set(('a an and are as at be by for from has have he her his i if in into is it its may of on or our shall she so such that the their them '
  + 'then there these they this to under was we were when where which who will with within without any all can could should would than my me do does '
  + 'not no how what want wants need needs file filing make get court code civil procedure application apply about against act section sec article art '
  + 'u s us under').split(' '));

// construction / constructing / constructed -> construct, amendment / amended -> amend, witnesses -> witness
const SUFFIXES = ['ations', 'ation', 'ments', 'ment', 'ness', 'ings', 'ing', 'ions', 'ion', 'ers', 'er', 'edly', 'ed', 'ly', 'es', 's', 'e'];
export const stem = (w) => {
  if (/[ऀ-ॿ]/.test(w) || /\d/.test(w)) return w;
  for (let pass = 0; pass < 2; pass++) {
    if (w.length <= 4) break;
    if (w.endsWith('ies')) { w = `${w.slice(0, -3)}y`; continue; }
    const sfx = SUFFIXES.find((x) => w.endsWith(x) && w.length - x.length >= 4 && !(x === 's' && w.endsWith('ss')) && !(x === 'es' && !/(ss|sh|ch|x|z)es$/.test(w)));
    if (!sfx) break;
    w = w.slice(0, -sfx.length);
  }
  return w;
};

const DEVA_DIGITS = '०१२३४५६७८९';
export const normalise = (s) => String(s || '').toLowerCase()
  .replace(/[०-९]/g, (d) => String(DEVA_DIGITS.indexOf(d)))
  .replace(/[‘’'`]/g, '').replace(/[^a-z0-9ऀ-ॿ]+/g, ' ').replace(/\s+/g, ' ').trim();
export const tokens = (s) => normalise(s).split(' ').filter((w) => w && !STOP.has(w)).map(stem);
