/* Hindi typing for The Lawyer's Diary: type Hindi in Roman letters and each word turns into
   Devanagari when you press space or punctuation ("nyayalay" -> न्यायालय). Common court words come
   from a dictionary; other words follow phonetic rules (aa = ा, ee/ii = ी, oo/uu = ू, sh = श,
   Sh = ष, T/D/N = ट/ड/ण, M = ं, H = ः). Ctrl+Z undoes a conversion. */
(() => {
  'use strict';
  const DICT = {
    nyayalay: 'न्यायालय', nyayalaya: 'न्यायालय', nyaayaalay: 'न्यायालय', nyayadhish: 'न्यायाधीश', nyayadheesh: 'न्यायाधीश', nyay: 'न्याय', nyayik: 'न्यायिक',
    adalat: 'अदालत', avedan: 'आवेदन', aavedan: 'आवेदन', avedak: 'आवेदक', aavedak: 'आवेदक', anavedak: 'अनावेदक', vadi: 'वादी', prativadi: 'प्रतिवादी',
    vaad: 'वाद', vad: 'वाद', vadpatra: 'वादपत्र', vaadpatra: 'वादपत्र', yachika: 'याचिका', yachikakarta: 'याचिकाकर्ता', pratyarthi: 'प्रत्यर्थी', apil: 'अपील',
    apeel: 'अपील', apilarthi: 'अपीलार्थी', mukadma: 'मुकदमा', mukadama: 'मुकदमा', prakaran: 'प्रकरण', dhara: 'धारा', adesh: 'आदेश', aadesh: 'आदेश',
    niyam: 'नियम', sanhita: 'संहिता', vyavahar: 'व्यवहार', prakriya: 'प्रक्रिया', shapath: 'शपथ', shapathpatra: 'शपथपत्र', patra: 'पत्र',
    nishedhagya: 'निषेधाज्ञा', nishedhaagya: 'निषेधाज्ञा', asthayi: 'अस्थायी', sthayi: 'स्थायी', sthagan: 'स्थगन', ekpakshiya: 'एकपक्षीय',
    uttaradhikari: 'उत्तराधिकारी', vidhik: 'विधिक', pratinidhi: 'प्रतिनिधि', sanshodhan: 'संशोधन', abhivachan: 'अभिवचन', pakshkar: 'पक्षकार',
    paksh: 'पक्ष', vakil: 'वकील', adhivakta: 'अधिवक्ता', tarikh: 'तारीख', tithi: 'तिथि', dinank: 'दिनांक', sunvai: 'सुनवाई', sunwai: 'सुनवाई',
    nivedan: 'निवेदन', sadar: 'सादर', vinamra: 'विनम्र', prarthana: 'प्रार्थना', prarthna: 'प्रार्थना', kripya: 'कृपया', anurodh: 'अनुरोध',
    prastut: 'प्रस्तुत', hit: 'हित', maananiya: 'माननीय', mananiya: 'माननीय', shriman: 'श्रीमान', mahoday: 'महोदय', jila: 'जिला', zila: 'जिला',
    varishth: 'वरिष्ठ', kanishth: 'कनिष्ठ', khand: 'खंड', sampatti: 'संपत्ति', bhumi: 'भूमि', makan: 'मकान', kabza: 'कब्ज़ा', kabja: 'कब्जा',
    kiraya: 'किराया', rashi: 'राशि', rupaye: 'रुपये', sthan: 'स्थान', satyapan: 'सत्यापन', sakshi: 'साक्षी', gawah: 'गवाह', sakshya: 'साक्ष्य',
    saakshya: 'साक्ष्य', dastavez: 'दस्तावेज़', dastavej: 'दस्तावेज', praman: 'प्रमाण', nirnay: 'निर्णय', dikri: 'डिक्री', digri: 'डिक्री',
    nishpadan: 'निष्पादन', ijray: 'इजराय', kurki: 'कुर्की', nilami: 'नीलामी', samjhauta: 'समझौता', rajinama: 'राजीनामा', jamanat: 'जमानत',
    avashyak: 'आवश्यक', aavashyak: 'आवश्यक', karan: 'कारण', vivad: 'विवाद', vivadit: 'विवादित', vaadgrast: 'वादग्रस्त', vadgrast: 'वादग्रस्त',
    sanvida: 'संविदा', anubandh: 'अनुबंध', vikray: 'विक्रय', kray: 'क्रय', vasiyat: 'वसीयत', patni: 'पत्नी', putra: 'पुत्र', putri: 'पुत्री',
    pita: 'पिता', pati: 'पति', umra: 'उम्र', nivasi: 'निवासी', vyavsay: 'व्यवसाय', vyavasay: 'व्यवसाय', lagbhag: 'लगभग', varsh: 'वर्ष',
    aur: 'और', evam: 'एवं', tatha: 'तथा', athva: 'अथवा', athvaa: 'अथवा', ki: 'की', ka: 'का', ke: 'के', ko: 'को', se: 'से', me: 'में', mein: 'में',
    par: 'पर', hai: 'है', hain: 'हैं', tha: 'था', thi: 'थी', the: 'थे', kiya: 'किया', gaya: 'गया', gayi: 'गई', gai: 'गई', jave: 'जावे', jaave: 'जावे',
    diya: 'दिया', yah: 'यह', ye: 'ये', vah: 'वह', jo: 'जो', kyonki: 'क्योंकि', atah: 'अतः', uprokt: 'उपरोक्त', upar: 'ऊपर', nimn: 'निम्न',
    nimnalikhit: 'निम्नलिखित', anusar: 'अनुसार', antargat: 'अंतर्गत', sahpathit: 'सहपठित', hetu: 'हेतु', dwara: 'द्वारा', dvara: 'द्वारा',
    samaksh: 'समक्ष', vishay: 'विषय', bhopal: 'भोपाल', jabalpur: 'जबलपुर', raipur: 'रायपुर', bilaspur: 'बिलासपुर', durg: 'दुर्ग', bhilai: 'भिलाई', korba: 'कोरबा', rajnandgaon: 'राजनांदगांव', jagdalpur: 'जगदलपुर', ambikapur: 'अंबिकापुर', chhattisgarh: 'छत्तीसगढ़', tahsildar: 'तहसीलदार', tehsildar: 'तहसीलदार', namantaran: 'नामांतरण', seemankan: 'सीमांकन', batwara: 'बंटवारा', khasra: 'खसरा', patwari: 'पटवारी', bhumiswami: 'भूमिस्वामी', indore: 'इंदौर', gwalior: 'ग्वालियर', madhyapradesh: 'मध्यप्रदेश',
    bharat: 'भारत', sarkar: 'सरकार', shasan: 'शासन', rajya: 'राज्य', thana: 'थाना', police: 'पुलिस', karyalay: 'कार्यालय', karyavahi: 'कार्यवाही',
    karyawahi: 'कार्यवाही', aage: 'आगे', badhana: 'बढ़ाना', bimar: 'बीमार', asvasth: 'अस्वस्थ', anupasthit: 'अनुपस्थित', upasthit: 'उपस्थित',
    nirman: 'निर्माण', diwar: 'दीवार', deewar: 'दीवार', rasta: 'रास्ता', bhookhand: 'भूखंड', bhukhand: 'भूखंड', chaturseema: 'चतुर्सीमा',
    aapatti: 'आपत्ति', apatti: 'आपत्ति', jawab: 'जवाब', dawa: 'दावा', samay: 'समय', vilamb: 'विलंब', kshama: 'क्षमा', shulk: 'शुल्क',
    vyay: 'व्यय', kshati: 'क्षति', apurniya: 'अपूरणीय', pratham: 'प्रथम', drishtya: 'दृष्टया', suvidha: 'सुविधा', santulan: 'संतुलन',
  };
  const VOWELS = [['aa', 'आ', 'ा'], ['ai', 'ऐ', 'ै'], ['au', 'औ', 'ौ'], ['ee', 'ई', 'ी'], ['ii', 'ई', 'ी'], ['oo', 'ऊ', 'ू'], ['uu', 'ऊ', 'ू'],
    ['Ri', 'ऋ', 'ृ'], ['A', 'आ', 'ा'], ['I', 'ई', 'ी'], ['U', 'ऊ', 'ू'], ['a', 'अ', ''], ['i', 'इ', 'ि'], ['u', 'उ', 'ु'], ['e', 'ए', 'े'], ['o', 'ओ', 'ो']];
  const CONS = [['ksh', 'क्ष'], ['shh', 'ष'], ['chh', 'छ'], ['Sh', 'ष'], ['sh', 'श'], ['kh', 'ख'], ['gh', 'घ'], ['Ch', 'छ'], ['ch', 'च'], ['jh', 'झ'],
    ['Th', 'ठ'], ['Dh', 'ढ'], ['th', 'थ'], ['dh', 'ध'], ['ph', 'फ'], ['bh', 'भ'], ['gy', 'ज्ञ'], ['tr', 'त्र'], ['Rh', 'ढ़'], ['k', 'क'], ['g', 'ग'],
    ['c', 'क'], ['j', 'ज'], ['T', 'ट'], ['D', 'ड'], ['N', 'ण'], ['t', 'त'], ['d', 'द'], ['n', 'न'], ['p', 'प'], ['f', 'फ़'], ['b', 'ब'], ['m', 'म'],
    ['y', 'य'], ['r', 'र'], ['l', 'ल'], ['v', 'व'], ['w', 'व'], ['s', 'स'], ['h', 'ह'], ['x', 'क्ष'], ['q', 'क़'], ['z', 'ज़'], ['R', 'ड़'], ['L', 'ळ']];
  const NO_NASAL = new Set(['y', 'r', 'h', 'v', 'w', 'n', 'm', 'l', 's']);
  const startsCons = (s, i) => CONS.some(([k]) => s.startsWith(k, i));
  const startsVowel = (s, i) => VOWELS.some(([k]) => s.startsWith(k, i));

  function toHindi(word) {
    const key = word.toLowerCase();
    if (DICT[key]) return DICT[key];
    const s = word.charAt(0).toLowerCase() + word.slice(1);
    let out = '', i = 0, afterCons = false;
    while (i < s.length) {
      // "n" or "m" between a vowel and a consonant is written as anusvara: hindi -> हिंदी, sambandh -> संबंध
      if ((s[i] === 'n' || s[i] === 'm') && !afterCons && out && i + 1 < s.length && startsCons(s, i + 1) && !startsVowel(s, i + 1)
        && !NO_NASAL.has(s[i + 1]) && !(s[i] === 'm' && !/[pbm]/.test(s[i + 1]))) {
        out += 'ं'; i += 1; continue;
      }
      if (s[i] === 'M') { out += 'ं'; i += 1; afterCons = false; continue; }
      if (s[i] === 'H') { out += 'ः'; i += 1; afterCons = false; continue; }
      if (s[i] === '~') { out += 'ँ'; i += 1; continue; }
      const v = VOWELS.find(([k]) => s.startsWith(k, i));
      if (v) { out += afterCons ? v[2] : v[1]; afterCons = false; i += v[0].length; continue; }
      const c = CONS.find(([k]) => s.startsWith(k, i));
      if (c) { if (afterCons) out += '्'; out += c[1]; afterCons = true; i += c[0].length; continue; }
      out += s[i]; afterCons = false; i += 1;
    }
    return out;
  }

  const WORD = /[A-Za-z~]+$/;
  const BREAK = new Set([' ', 'Enter', ',', '.', ';', ':', '?', '!', ')', '-', '/']);
  function convert(el) {
    if (el.isContentEditable) {
      const sel = window.getSelection();
      if (!sel.rangeCount || !sel.isCollapsed) return;
      const node = sel.anchorNode, off = sel.anchorOffset;
      if (!node || node.nodeType !== 3) return;
      const m = node.data.slice(0, off).match(WORD);
      if (!m) return;
      const range = document.createRange();
      range.setStart(node, off - m[0].length);
      range.setEnd(node, off);
      sel.removeAllRanges();
      sel.addRange(range);
      if (!document.execCommand('insertText', false, toHindi(m[0]))) { range.deleteContents(); range.insertNode(document.createTextNode(toHindi(m[0]))); }
      return;
    }
    const pos = el.selectionStart;
    if (pos !== el.selectionEnd) return;
    const m = el.value.slice(0, pos).match(WORD);
    if (!m) return;
    el.setSelectionRange(pos - m[0].length, pos);
    if (!document.execCommand('insertText', false, toHindi(m[0]))) el.setRangeText(toHindi(m[0]), pos - m[0].length, pos, 'end');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  const Translit = {
    on: false,
    toHindi,
    /** Hindi typing for every field and editable area inside root (once per element). */
    attach(root) {
      root.querySelectorAll('input[type=text], input:not([type]), textarea, [contenteditable=true]').forEach((el) => {
        if (el.dataset.translit) return;
        el.dataset.translit = '1';
        el.addEventListener('keydown', (e) => {
          if (Translit.on && BREAK.has(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) convert(el);
        });
      });
    },
  };
  window.Translit = Translit;
})();
