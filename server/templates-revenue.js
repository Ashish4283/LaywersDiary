/**
 * Templates for the revenue courts of Chhattisgarh under the Chhattisgarh Land Revenue Code, 1959:
 * mutation, partition, demarcation, restoration of possession (before the Tahsildar), appeal (SDO,
 * Collector, Commissioner, Board of Revenue), revision, stay and restoration after default.
 * Same shape as templates.js. Section numbers and periods are those of the Code as in the library
 * (copy with amendments up to 4 November 2019). Drafts for an advocate to settle; Hindi wording is a draft.
 */
const L = (en, hi) => (hi === undefined ? { en } : { en, hi });
const BONA_FIDE = L('That this application is made bona fide and in the interest of justice.', 'यह कि यह आवेदन सद्भावपूर्वक एवं न्यायहित में प्रस्तुत है।');
const LAND = { key: 'land', type: 'textarea', label: L('The land (village, patwari halka, khasra numbers, area)', 'भूमि (ग्राम, प.ह.नं., खसरा क्रमांक, रकबा)'), default: 'ctx:property',
  placeholder: L('Village Tekari, Patwari Halka No. 17, Tahsil Raipur, District Raipur — Khasra No. 412/3, area 0.405 hectare',
    'ग्राम टेकारी, प.ह.नं. 17, तहसील रायपुर, जिला रायपुर — खसरा क्रमांक 412/3, रकबा 0.405 हेक्टेयर') };
const ORDER_BY = { key: 'order_by', type: 'text', label: L('Order passed by (officer and case number)', 'आदेश किसके द्वारा (अधिकारी एवं प्रकरण क्रमांक)'),
  placeholder: L('the Tahsildar, Raipur in Case No. 214/A-6/2025-26', 'तहसीलदार, रायपुर द्वारा प्रकरण क्रमांक 214/अ-6/2025-26 में') };
const ORDER_DATE = { key: 'order_date', type: 'date', label: L('Date of the order', 'आदेश दिनांक') };
const COPY = [
  { key: 'copy_applied', type: 'date', label: L('Certified copy applied for on', 'प्रमाणित प्रति हेतु आवेदन दिनांक') },
  { key: 'copy_ready', type: 'date', label: L('Certified copy ready on', 'प्रमाणित प्रति प्राप्ति दिनांक') },
];
const GROUNDS = { key: 'grounds', type: 'textarea', label: L('Grounds (one per line is fine)', 'आधार (प्रत्येक पंक्ति में एक)'),
  placeholder: L('the order was passed without hearing the appellant, who was never served; the learned officer ignored the registered sale deed on record; the finding on possession is against the patwari\'s report',
    'अपीलार्थी को सुनवाई का अवसर दिए बिना आदेश पारित किया गया, उस पर सूचना की तामील ही नहीं हुई; अभिलेख पर उपलब्ध पंजीकृत विक्रय पत्र की अनदेखी की गई; कब्जे संबंधी निष्कर्ष पटवारी प्रतिवेदन के विपरीत है') };

export const REVENUE_CATEGORIES = [
  { key: 'revenue', label: L('Revenue courts (CG Land Revenue Code)', 'राजस्व न्यायालय (छ.ग. भू-राजस्व संहिता)') },
];

export const REVENUE_TEMPLATES = [
  {
    id: 'mutation', category: 'revenue', side: 'either', affidavit: true, langs: ['en', 'hi'], kind: 'petition',
    titleWord: L('APPLICATION', 'आवेदन पत्र'), docWord: L('application', 'आवेदन पत्र'),
    provisions: ['cglrc:s-110', 'cglrc:s-109'],
    title: L('Application for mutation in the land records', 'नामांतरण हेतु आवेदन पत्र'),
    under: L('Sections 109 and 110 of the Chhattisgarh Land Revenue Code, 1959', 'धारा 109 एवं 110 छत्तीसगढ़ भू-राजस्व संहिता, 1959'),
    purpose: L('mutation of the applicant\'s name in the khasra and the other land records', 'खसरा एवं अन्य भू-अभिलेखों में आवेदक का नाम नामांतरित किए जाने'),
    hint: L('A person who acquires a right in land reports it to the patwari, or in writing to the Tahsildar, within six months (Section 109). The Tahsildar publishes it in the village, gives notice to everyone interested, hears them and then makes the entry (Section 110). File the sale deed or death certificate, the B-1 and khasra, and the family tree in a succession case.',
      'भूमि में अधिकार अर्जित करने वाला व्यक्ति छह माह के भीतर पटवारी को, या लिखित में तहसीलदार को, सूचना देता है (धारा 109)। तहसीलदार ग्राम में उद्घोषणा कराकर हितबद्ध व्यक्तियों को सूचना देता है, उन्हें सुनकर प्रविष्टि करता है (धारा 110)। विक्रय पत्र या मृत्यु प्रमाण पत्र, बी-1 एवं खसरा, तथा उत्तराधिकार में वंशवृक्ष संलग्न करें।'),
    fields: [
      LAND,
      { key: 'from_whom', type: 'text', label: L('Recorded holder / transferor', 'अभिलिखित भूमिस्वामी / अंतरणकर्ता'), placeholder: L('Gordon Wells, S/o Albert Wells', 'गॉर्डन वेल्स, पुत्र अल्बर्ट वेल्स') },
      { key: 'how', type: 'select', label: L('How the right was acquired', 'अधिकार किस प्रकार अर्जित हुआ'), default: 'sale', options: [
        { value: 'sale', label: L('Registered sale deed', 'पंजीकृत विक्रय पत्र'),
          text: L('by a registered sale deed dated {{deed_date}} (registration No. {{deed_no}}) executed by {{from_whom}}', '{{from_whom}} द्वारा निष्पादित पंजीकृत विक्रय पत्र दिनांक {{deed_date}} (पंजीयन क्रमांक {{deed_no}}) द्वारा') },
        { value: 'inheritance', label: L('Inheritance on death (fauti)', 'मृत्यु पर उत्तराधिकार (फौती)'),
          text: L('by inheritance on the death of {{from_whom}}, the recorded bhumiswami, on {{death_date}}', 'अभिलिखित भूमिस्वामी {{from_whom}} की दिनांक {{death_date}} को मृत्यु होने पर उत्तराधिकार द्वारा') },
        { value: 'gift', label: L('Registered gift deed', 'पंजीकृत दान पत्र'),
          text: L('by a registered gift deed dated {{deed_date}} (registration No. {{deed_no}}) executed by {{from_whom}}', '{{from_whom}} द्वारा निष्पादित पंजीकृत दान पत्र दिनांक {{deed_date}} (पंजीयन क्रमांक {{deed_no}}) द्वारा') },
        { value: 'will', label: L('Will', 'वसीयत'), text: L('under the will of {{from_whom}} dated {{deed_date}}', '{{from_whom}} की वसीयत दिनांक {{deed_date}} के अधीन') },
        { value: 'decree', label: L('Decree or order of a court', 'न्यायालय की डिक्री या आदेश'),
          text: L('under the decree / order dated {{deed_date}} passed in {{deed_no}}', '{{deed_no}} में पारित डिक्री / आदेश दिनांक {{deed_date}} के अधीन') },
      ] },
      { key: 'deed_date', type: 'date', label: L('Date of the deed / will / decree', 'विलेख / वसीयत / डिक्री का दिनांक'), showIf: 'how=sale|gift|will|decree' },
      { key: 'deed_no', type: 'text', label: L('Registration No. / case number', 'पंजीयन क्रमांक / प्रकरण क्रमांक'), showIf: 'how=sale|gift|decree' },
      { key: 'death_date', type: 'date', label: L('Date of death', 'मृत्यु दिनांक'), showIf: 'how=inheritance' },
      { key: 'heirs', type: 'textarea', label: L('All the legal heirs (name, relation, share)', 'सभी वैध वारिस (नाम, संबंध, अंश)'), showIf: 'how=inheritance',
        placeholder: L('(i) the applicant, son — 1/3; (ii) Linda Turner, daughter — 1/3; (iii) Ruth Turner, widow — 1/3', '(1) आवेदक, पुत्र — 1/3; (2) लिंडा टर्नर, पुत्री — 1/3; (3) रूथ टर्नर, विधवा — 1/3') },
      { key: 'share', type: 'text', label: L('What the applicant acquired', 'आवेदक ने क्या अर्जित किया'), default: L('the whole of the said land', 'उक्त संपूर्ण भूमि') },
      { key: 'reported', type: 'select', label: L('Reported earlier?', 'पूर्व में सूचना दी गई?'), default: 'tahsildar', options: [
        { value: 'tahsildar', label: L('Reported by this application (Section 109(2))', 'इसी आवेदन द्वारा (धारा 109(2))'),
          text: L('reports the acquisition in writing to this Hon\'ble Court by this application, within six months of it, as Section 109(2) of the Code permits',
            'संहिता की धारा 109(2) के अनुसार अधिकार अर्जन के छह माह के भीतर इस आवेदन द्वारा माननीय न्यायालय को लिखित सूचना दे रहा है') },
        { value: 'patwari', label: L('Reported to the patwari (Section 109(1))', 'पटवारी को सूचना दी गई (धारा 109(1))'),
          text: L('reported the acquisition to the patwari of the halka on {{report_date}} under Section 109(1) of the Code, but the mutation has not yet been made',
            'संहिता की धारा 109(1) के अंतर्गत दिनांक {{report_date}} को हल्का पटवारी को अधिकार अर्जन की सूचना दी थी, किंतु अब तक नामांतरण नहीं हुआ है') },
      ] },
      { key: 'report_date', type: 'date', label: L('Reported to the patwari on', 'पटवारी को सूचना का दिनांक'), showIf: 'reported=patwari' },
      { key: 'docs', type: 'textarea', label: L('Documents filed', 'संलग्न दस्तावेज़'),
        default: L('certified copy of the deed, copies of the B-1 and khasra for the current year, the patwari\'s map', 'विलेख की प्रमाणित प्रति, चालू वर्ष के बी-1 एवं खसरा की प्रतियाँ, पटवारी नक्शा') },
    ],
    body: {
      en: [
        'That the following land is recorded in the khasra and the other land records in the name of {{from_whom}}: {{land}}.',
        'That the {{applicant_short}} has lawfully acquired {{share}} {{how}}.',
        { if: 'how=inheritance', text: 'That the legal heirs of the deceased are: {{heirs}}. There is no dispute among them about the succession.' },
        'That the {{applicant_short}} {{reported}}.',
        'That the {{applicant_short}} is in possession of the land. The following documents are filed with this application: {{docs}}.',
        'That under Section 110 of the Code the acquisition is to be published in the village and notice given to every person interested, and after hearing them the necessary entry is to be made in the Field Book (khasra) and the other land records.',
        BONA_FIDE.en,
      ],
      hi: [
        'यह कि निम्नलिखित भूमि खसरा एवं अन्य भू-अभिलेखों में {{from_whom}} के नाम पर दर्ज है: {{land}}।',
        'यह कि {{how}} {{applicant_short}} ने {{share}} पर विधिपूर्वक अधिकार अर्जित किया है।',
        { if: 'how=inheritance', text: 'यह कि मृतक के वैध वारिस निम्नानुसार हैं: {{heirs}}। उत्तराधिकार को लेकर उनमें कोई विवाद नहीं है।' },
        'यह कि {{applicant_short}} {{reported}}।',
        'यह कि भूमि पर {{applicant_short}} का कब्जा है। इस आवेदन के साथ निम्नलिखित दस्तावेज़ प्रस्तुत हैं: {{docs}}।',
        'यह कि संहिता की धारा 110 के अनुसार अधिकार अर्जन की ग्राम में उद्घोषणा कराकर प्रत्येक हितबद्ध व्यक्ति को सूचना दी जानी है तथा उन्हें सुनने के पश्चात् खसरा एवं अन्य भू-अभिलेखों में आवश्यक प्रविष्टि की जानी है।',
        BONA_FIDE.hi,
      ],
    },
    prayer: {
      en: ['have the acquisition published in the village and notice given to the persons interested under Section 110(3) of the Code;',
        'after hearing the persons interested, order the name of the {{applicant_short}} to be entered in the khasra and the other land records for the said land in place of {{from_whom}};'],
      hi: ['संहिता की धारा 110(3) के अंतर्गत ग्राम में उद्घोषणा कराकर हितबद्ध व्यक्तियों को सूचना दी जावे;',
        'हितबद्ध व्यक्तियों को सुनने के पश्चात् उक्त भूमि पर {{from_whom}} के स्थान पर {{applicant_short}} का नाम खसरा एवं अन्य भू-अभिलेखों में दर्ज किए जाने का आदेश दिया जावे;'],
    },
  },

  {
    id: 'partition_holding', category: 'revenue', side: 'either', affidavit: true, langs: ['en', 'hi'], kind: 'petition',
    titleWord: L('APPLICATION', 'आवेदन पत्र'), docWord: L('application', 'आवेदन पत्र'),
    provisions: ['cglrc:s-178', 'cglrc:s-178a'],
    title: L('Application for partition of a holding (batwara)', 'खाते के बंटवारे हेतु आवेदन पत्र'),
    under: L('Section 178 of the Chhattisgarh Land Revenue Code, 1959', 'धारा 178 छत्तीसगढ़ भू-राजस्व संहिता, 1959'),
    purpose: L('partition of the applicant\'s share in the holding', 'खाते में आवेदक के अंश के बंटवारे'),
    hint: L('Any one of several bhumiswamis of a holding assessed for agriculture may apply to the Tahsildar (Section 178(1)). If a question of title is raised, the Tahsildar stays the case for three months for a civil suit; if none is filed he partitions by the record of rights (Section 178(1-A)). Join every co-sharer as a non-applicant.',
      'कृषि हेतु निर्धारित खाते का कोई भी सह-भूमिस्वामी तहसीलदार को आवेदन कर सकता है (धारा 178(1))। स्वत्व का प्रश्न उठने पर तहसीलदार सिविल वाद हेतु तीन माह के लिए कार्यवाही रोकता है; वाद न होने पर अधिकार अभिलेख के अनुसार बंटवारा करता है (धारा 178(1-क))। प्रत्येक सह-अंशधारी को अनावेदक बनाएँ।'),
    fields: [
      LAND,
      { key: 'cosharers', type: 'textarea', label: L('Co-bhumiswamis and their shares', 'सह-भूमिस्वामी एवं उनके अंश'),
        placeholder: L('(i) the applicant — 1/2; (ii) Raymond Hale — 1/4; (iii) Doris Hale — 1/4', '(1) आवेदक — 1/2; (2) रेमंड हेल — 1/4; (3) डोरिस हेल — 1/4') },
      { key: 'basis', type: 'text', label: L('How the shares arise', 'अंश किस आधार पर'), default: L('as recorded in the record of rights', 'अधिकार अभिलेख में दर्ज अनुसार') },
      { key: 'proposal', type: 'textarea', label: L('How the applicant proposes the land be divided', 'आवेदक द्वारा प्रस्तावित विभाजन'),
        placeholder: L('the eastern half of Khasra No. 412/3, adjoining the village road, to the applicant', 'खसरा क्रमांक 412/3 का ग्राम मार्ग से लगा पूर्वी आधा भाग आवेदक को') },
    ],
    body: {
      en: [
        'That the following holding is assessed for the purpose of agriculture under Section 59 of the Code and is recorded jointly in the names of more than one bhumiswami: {{land}}.',
        'That the co-bhumiswamis and their shares, {{basis}}, are: {{cosharers}}.',
        'That the {{applicant_short}} no longer wishes to hold the land jointly and seeks the partition of the {{applicant_short}}\'s share. No question of title arises: the shares are as recorded.',
        'That the {{applicant_short}} proposes that the land be divided as follows: {{proposal}}. The proposal is fair, keeps each part accessible and is open to any objection of the co-sharers.',
        BONA_FIDE.en,
      ],
      hi: [
        'यह कि निम्नलिखित खाता संहिता की धारा 59 के अंतर्गत कृषि प्रयोजन हेतु निर्धारित है तथा एक से अधिक भूमिस्वामियों के नाम पर संयुक्त रूप से दर्ज है: {{land}}।',
        'यह कि {{basis}} सह-भूमिस्वामी एवं उनके अंश निम्नानुसार हैं: {{cosharers}}।',
        'यह कि {{applicant_short}} अब भूमि संयुक्त रूप से धारित नहीं रखना चाहता तथा अपने अंश का बंटवारा चाहता है। स्वत्व का कोई प्रश्न नहीं है: अंश अभिलेख अनुसार हैं।',
        'यह कि {{applicant_short}} भूमि का विभाजन इस प्रकार प्रस्तावित करता है: {{proposal}}। प्रस्ताव उचित है, प्रत्येक भाग तक पहुँच बनी रहती है तथा सह-अंशधारियों की आपत्ति हेतु खुला है।',
        BONA_FIDE.hi,
      ],
    },
    prayer: {
      en: ['issue notice to the co-bhumiswamis and, after hearing them, divide the holding and apportion its assessment under Section 178(2) of the Code;',
        'direct the land records to be corrected and separate entries to be made for the share of the {{applicant_short}};'],
      hi: ['सह-भूमिस्वामियों को सूचना देकर तथा उन्हें सुनकर संहिता की धारा 178(2) के अंतर्गत खाते का विभाजन कर लगान का प्रभाजन किया जावे;',
        'भू-अभिलेख सुधार कर {{applicant_short}} के अंश की पृथक प्रविष्टि किए जाने का आदेश दिया जावे;'],
    },
  },

  {
    id: 'demarcation', category: 'revenue', side: 'either', affidavit: false, langs: ['en', 'hi'], kind: 'petition',
    titleWord: L('APPLICATION', 'आवेदन पत्र'), docWord: L('application', 'आवेदन पत्र'),
    provisions: ['cglrc:s-129', 'cglrc:s-125'],
    title: L('Application for demarcation (seemankan)', 'सीमांकन हेतु आवेदन पत्र'),
    under: L('Section 129 of the Chhattisgarh Land Revenue Code, 1959', 'धारा 129 छत्तीसगढ़ भू-राजस्व संहिता, 1959'),
    purpose: L('demarcation of the boundaries of the applicant\'s land', 'आवेदक की भूमि की सीमाओं के सीमांकन'),
    hint: L('The Tahsildar, or another Revenue Officer empowered, demarcates a survey number, sub-division or plot on the application of a party interested and puts up boundary marks (Section 129(1)); the fee is under the rules (Section 129(2)). Name the holders of the adjoining numbers so they are noticed.',
      'तहसीलदार या सशक्त अन्य राजस्व अधिकारी हितबद्ध पक्षकार के आवेदन पर सर्वे नंबर, उपखंड या प्लॉट का सीमांकन कर सीमा चिह्न लगाता है (धारा 129(1)); शुल्क नियमों के अनुसार (धारा 129(2))। लगे हुए नंबरों के धारकों के नाम दें ताकि उन्हें सूचना दी जा सके।'),
    fields: [
      LAND,
      { key: 'adjoining', type: 'textarea', label: L('Adjoining land and its holders', 'लगी हुई भूमि एवं उनके धारक'),
        placeholder: L('North: Khasra No. 411, Raymond Hale; South: village road; East: Khasra No. 413, Douglas Turner; West: nala', 'उत्तर: खसरा 411, रेमंड हेल; दक्षिण: ग्राम मार्ग; पूर्व: खसरा 413, डगलस टर्नर; पश्चिम: नाला') },
      { key: 'reason', type: 'textarea', label: L('Why demarcation is needed', 'सीमांकन की आवश्यकता क्यों'),
        placeholder: L('the holder of Khasra No. 413 has moved the bund about three metres into the applicant\'s field', 'खसरा 413 के धारक ने मेड़ लगभग तीन मीटर आवेदक के खेत में खिसका दी है') },
    ],
    body: {
      en: [
        'That the {{applicant_short}} is the recorded bhumiswami in possession of the following land: {{land}}.',
        'That the land adjoins: {{adjoining}}.',
        'That demarcation is needed because {{reason}}.',
        'That the {{applicant_short}} is ready to deposit the fee fixed under the rules and to assist the demarcation on the spot.',
        BONA_FIDE.en,
      ],
      hi: [
        'यह कि {{applicant_short}} निम्नलिखित भूमि का अभिलिखित भूमिस्वामी है तथा उस पर काबिज है: {{land}}।',
        'यह कि उक्त भूमि से लगी हुई भूमि: {{adjoining}}।',
        'यह कि सीमांकन इसलिए आवश्यक है क्योंकि {{reason}}।',
        'यह कि {{applicant_short}} नियमानुसार निर्धारित शुल्क जमा करने तथा मौके पर सीमांकन में सहयोग करने को तैयार है।',
        BONA_FIDE.hi,
      ],
    },
    prayer: {
      en: ['after notice to the holders of the adjoining land, demarcate the boundaries of the said land and construct boundary marks under Section 129 of the Code;',
        'supply the {{applicant_short}} with a copy of the demarcation report, the panchnama and the map;'],
      hi: ['लगी हुई भूमि के धारकों को सूचना देकर संहिता की धारा 129 के अंतर्गत उक्त भूमि की सीमाओं का सीमांकन कर सीमा चिह्न स्थापित किए जावें;',
        '{{applicant_short}} को सीमांकन प्रतिवेदन, पंचनामा एवं नक्शे की प्रति प्रदान की जावे;'],
    },
  },

  {
    id: 'restore_possession', category: 'revenue', side: 'either', affidavit: true, langs: ['en', 'hi'], kind: 'petition',
    titleWord: L('APPLICATION', 'आवेदन पत्र'), docWord: L('application', 'आवेदन पत्र'),
    provisions: ['cglrc:s-250', 'cglrc:s-250a'],
    title: L('Application for restoration of possession', 'कब्जा वापसी हेतु आवेदन पत्र'),
    under: L('Section 250 of the Chhattisgarh Land Revenue Code, 1959', 'धारा 250 छत्तीसगढ़ भू-राजस्व संहिता, 1959'),
    purpose: L('restoration of possession of the applicant\'s land', 'आवेदक की भूमि का कब्जा वापस दिलाए जाने'),
    hint: L('A bhumiswami dispossessed otherwise than in due course of law applies to the Tahsildar within two years (five years for a member of an aboriginal tribe) (Section 250(1-a)). If the dispossession was within six months of the application, the Tahsildar may restore possession at once by an interim order (Section 250(3)). On success, compensation of Rs 1,000 per hectare per year is awarded (Section 250(6)).',
      'विधि की सम्यक् प्रक्रिया के बिना बेदखल भूमिस्वामी दो वर्ष के भीतर (आदिवासी भूमिस्वामी पाँच वर्ष के भीतर) तहसीलदार को आवेदन करता है (धारा 250(1-क))। आवेदन से छह माह के भीतर बेदखली होने पर तहसीलदार अंतरिम आदेश से तत्काल कब्जा दिला सकता है (धारा 250(3))। सफल होने पर रु. 1,000 प्रति हेक्टेयर प्रति वर्ष प्रतिकर (धारा 250(6))।'),
    fields: [
      LAND,
      { key: 'dispossessed_on', type: 'date', label: L('Dispossessed on', 'बेदखली का दिनांक') },
      { key: 'how_dispossessed', type: 'textarea', label: L('What happened', 'क्या हुआ'),
        placeholder: L('the non-applicant entered the field with his men, ploughed it and sowed paddy, and threatened the applicant when he objected', 'अनावेदक ने अपने साथियों के साथ खेत में घुसकर जुताई कर धान बो दिया तथा आपत्ति करने पर आवेदक को धमकाया') },
      { key: 'tribe', type: 'select', label: L('Is the applicant a member of an aboriginal tribe (Section 165(6))?', 'क्या आवेदक आदिवासी जनजाति (धारा 165(6)) का सदस्य है?'), default: 'no', options: [
        { value: 'no', label: L('No — two years', 'नहीं — दो वर्ष'), text: L('within two years of the dispossession, as Section 250(1-a)(b) of the Code requires', 'संहिता की धारा 250(1-क)(ख) के अनुसार बेदखली के दो वर्ष के भीतर') },
        { value: 'yes', label: L('Yes — five years', 'हाँ — पाँच वर्ष'), text: L('within five years of the dispossession, as Section 250(1-a)(a)(ii) of the Code allows', 'संहिता की धारा 250(1-क)(क)(दो) के अनुसार बेदखली के पाँच वर्ष के भीतर') },
      ] },
      { key: 'interim', type: 'select', label: L('Ask for possession at once (dispossessed within six months)?', 'तत्काल कब्जा (छह माह के भीतर बेदखली)?'), default: 'yes', options: [
        { value: 'yes', label: L('Yes — Section 250(3)', 'हाँ — धारा 250(3)') }, { value: 'no', label: L('No', 'नहीं') } ] },
    ],
    body: {
      en: [
        'That the {{applicant_short}} is the recorded bhumiswami of the following land and was in peaceful possession of it: {{land}}.',
        'That on {{dispossessed_on}} the {{opponent_short}} dispossessed the {{applicant_short}} otherwise than in due course of law: {{how_dispossessed}}.',
        'That the {{opponent_short}} has no right, title or interest in the land and his possession is wholly unauthorised.',
        'That this application is made {{tribe}}.',
        { if: 'interim=yes', text: 'That the dispossession took place within six months before this application, and the {{applicant_short}} is entitled to an interim order handing back possession under Section 250(3) of the Code.' },
        BONA_FIDE.en,
      ],
      hi: [
        'यह कि {{applicant_short}} निम्नलिखित भूमि का अभिलिखित भूमिस्वामी है तथा उस पर शांतिपूर्ण कब्जे में था: {{land}}।',
        'यह कि दिनांक {{dispossessed_on}} को {{opponent_short}} ने विधि की सम्यक् प्रक्रिया के बिना {{applicant_short}} को बेदखल कर दिया: {{how_dispossessed}}।',
        'यह कि भूमि में {{opponent_short}} का कोई स्वत्व, अधिकार या हित नहीं है तथा उसका कब्जा पूर्णतः अप्राधिकृत है।',
        'यह कि यह आवेदन {{tribe}} प्रस्तुत किया जा रहा है।',
        { if: 'interim=yes', text: 'यह कि बेदखली इस आवेदन से छह माह के भीतर हुई है, अतः {{applicant_short}} संहिता की धारा 250(3) के अंतर्गत अंतरिम आदेश द्वारा कब्जा वापस पाने का अधिकारी है।' },
        BONA_FIDE.hi,
      ],
    },
    prayer: {
      en: [{ if: 'interim=yes', text: 'pending the enquiry, hand over possession of the land to the {{applicant_short}} by an interim order under Section 250(3) of the Code and require the {{opponent_short}} to execute a bond under Section 250(4);' },
        'after enquiry, order the restoration of possession to the {{applicant_short}} and put the {{applicant_short}} in possession under Section 250(2) of the Code;',
        'award compensation to the {{applicant_short}} under Section 250(6) of the Code, recoverable as an arrear of land revenue;'],
      hi: [{ if: 'interim=yes', text: 'जाँच लंबित रहने तक संहिता की धारा 250(3) के अंतर्गत अंतरिम आदेश द्वारा भूमि का कब्जा {{applicant_short}} को सौंपा जावे तथा धारा 250(4) के अंतर्गत {{opponent_short}} से बंधपत्र लिया जावे;' },
        'जाँच के पश्चात् संहिता की धारा 250(2) के अंतर्गत {{applicant_short}} को कब्जा वापस दिलाकर उसे कब्जे में दिया जावे;',
        'संहिता की धारा 250(6) के अंतर्गत {{applicant_short}} को प्रतिकर दिलाया जावे, जो भू-राजस्व के बकाया के रूप में वसूलनीय हो;'],
    },
  },

  {
    id: 'revenue_appeal', category: 'revenue', side: 'either', affidavit: false, langs: ['en', 'hi'], kind: 'petition',
    titleWord: L('MEMO OF APPEAL', 'अपील ज्ञापन'), docWord: L('memo of appeal', 'अपील ज्ञापन'),
    provisions: ['cglrc:s-44', 'cglrc:s-47', 'cglrc:s-48', 'cglrc:s-49'],
    title: L('Memo of appeal against a revenue order', 'राजस्व आदेश के विरुद्ध अपील ज्ञापन'),
    under: L('Section {{ap_sec}} of the Chhattisgarh Land Revenue Code, 1959', 'धारा {{ap_sec}} छत्तीसगढ़ भू-राजस्व संहिता, 1959'),
    purpose: L('setting aside the order dated {{order_date}}', 'आदेश दिनांक {{order_date}} को अपास्त किए जाने'),
    hint: L('Appeal from a Tahsildar or Naib Tahsildar lies to the SDO, from an original order of the SDO to the Collector — 45 days; second appeal to the Commissioner — 60 days; to the Board of Revenue — 90 days (Sections 44 and 47). File the certified copy (Section 48); copying time is excluded (Section 53 with Section 12 of the Limitation Act). The appellate authority cannot remand to a subordinate officer (Section 49(3)), so ask for the final order you want. No appeal lies from interim orders or stay orders (Section 46).',
      'तहसीलदार या नायब तहसीलदार के आदेश की अपील अनुविभागीय अधिकारी को, अनुविभागीय अधिकारी के मूल आदेश की अपील कलेक्टर को — 45 दिन; द्वितीय अपील आयुक्त को — 60 दिन; राजस्व मंडल को — 90 दिन (धारा 44 एवं 47)। प्रमाणित प्रति संलग्न करें (धारा 48); प्रति प्राप्ति का समय छोड़ा जाता है (धारा 53 सहपठित परिसीमा अधिनियम धारा 12)। अपील प्राधिकारी अधीनस्थ अधिकारी को प्रकरण प्रतिप्रेषित नहीं कर सकता (धारा 49(3)), अतः अंतिम आदेश ही माँगें। अंतरिम या स्थगन आदेशों की अपील नहीं होती (धारा 46)।'),
    fields: [
      { key: 'forum', type: 'select', label: L('Appeal to', 'अपील किसे'), default: 'sdo', options: [
        { value: 'sdo', label: L('Sub-Divisional Officer — against a Tahsildar\'s order (s. 44(1)(a))', 'अनुविभागीय अधिकारी — तहसीलदार के आदेश के विरुद्ध (धारा 44(1)(क))'),
          vars: { ap_sec: L('44(1)(a)', '44(1)(क)'), ap_days: L('forty-five', 'पैंतालीस'), ap_lim: L('47(a)', '47(क)'), ap_kind: L('appeal', 'अपील') } },
        { value: 'collector', label: L('Collector — against an original order of the SDO (s. 44(1)(b))', 'कलेक्टर — अनुविभागीय अधिकारी के मूल आदेश के विरुद्ध (धारा 44(1)(ख))'),
          vars: { ap_sec: L('44(1)(b)', '44(1)(ख)'), ap_days: L('forty-five', 'पैंतालीस'), ap_lim: L('47(a)', '47(क)'), ap_kind: L('appeal', 'अपील') } },
        { value: 'commissioner', label: L('Commissioner — second appeal (s. 44(2)(i))', 'आयुक्त — द्वितीय अपील (धारा 44(2)(एक))'),
          vars: { ap_sec: L('44(2)(i)', '44(2)(एक)'), ap_days: L('sixty', 'साठ'), ap_lim: L('47(b)', '47(ख)'), ap_kind: L('second appeal', 'द्वितीय अपील') } },
        { value: 'board', label: L('Board of Revenue — second appeal from the Commissioner (s. 44(2)(iii))', 'राजस्व मंडल — आयुक्त के आदेश के विरुद्ध द्वितीय अपील (धारा 44(2)(तीन))'),
          vars: { ap_sec: L('44(2)(iii)', '44(2)(तीन)'), ap_days: L('ninety', 'नब्बे'), ap_lim: L('47(c)', '47(ग)'), ap_kind: L('second appeal', 'द्वितीय अपील') } },
        { value: 'board_original', label: L('Board of Revenue — against an original order of the Commissioner (s. 44(1)(g))', 'राजस्व मंडल — आयुक्त के मूल आदेश के विरुद्ध (धारा 44(1)(छ))'),
          vars: { ap_sec: L('44(1)(g)', '44(1)(छ)'), ap_days: L('ninety', 'नब्बे'), ap_lim: L('47(c)', '47(ग)'), ap_kind: L('appeal', 'अपील') } },
      ] },
      ORDER_BY, ORDER_DATE,
      { key: 'order_effect', type: 'text', label: L('What the order did', 'आदेश द्वारा क्या किया गया'),
        placeholder: L('rejected the appellant\'s application for mutation', 'अपीलार्थी का नामांतरण आवेदन निरस्त कर दिया') },
      GROUNDS, ...COPY,
      { key: 'relief', type: 'text', label: L('Final order sought', 'चाहा गया अंतिम आदेश'),
        placeholder: L('allow the application for mutation and direct the entry of the appellant\'s name in the land records', 'नामांतरण आवेदन स्वीकार कर भू-अभिलेख में अपीलार्थी का नाम दर्ज करने का आदेश दिया जावे') },
    ],
    body: {
      en: [
        'That this {{ap_kind}} is filed against the order dated {{order_date}} passed by {{order_by}}, by which the learned officer {{order_effect}}.',
        'That the order is contrary to law and to the record, and is liable to be set aside on the following among other grounds: {{grounds}}.',
        { if: 'forum=board', text: 'That the second appeal lies to this Hon\'ble Board under Section 44(2)(iii) of the Code because the order under appeal is contrary to law, has failed to determine material issues and suffers from a substantial defect of procedure, as set out above.' },
        'That a certified copy of the order is filed with this memo, as Section 48 of the Code requires. The certified copy was applied for on {{copy_applied}} and was ready on {{copy_ready}}.',
        'That the {{ap_kind}} is within the period of {{ap_days}} days prescribed by Section {{ap_lim}} of the Code, excluding the time taken to obtain the certified copy (Section 53 of the Code read with Section 12 of the Limitation Act, 1963).',
        'That the appellant has not filed any other appeal or revision against the same order.',
      ],
      hi: [
        'यह कि यह {{ap_kind}} {{order_by}} द्वारा पारित आदेश दिनांक {{order_date}} के विरुद्ध प्रस्तुत है, जिसके द्वारा विद्वान अधिकारी ने {{order_effect}}।',
        'यह कि आदेश विधि एवं अभिलेख के विपरीत है तथा अन्य आधारों के साथ निम्नलिखित आधारों पर अपास्त किए जाने योग्य है: {{grounds}}।',
        { if: 'forum=board', text: 'यह कि यह द्वितीय अपील संहिता की धारा 44(2)(तीन) के अंतर्गत माननीय मंडल के समक्ष प्रचलन योग्य है, क्योंकि अपीलाधीन आदेश विधि के विपरीत है, उसमें सारवान विवाद्यकों का निर्धारण नहीं किया गया है तथा प्रक्रिया में सारवान त्रुटि है, जैसा ऊपर वर्णित है।' },
        'यह कि संहिता की धारा 48 के अनुसार आदेश की प्रमाणित प्रति इस ज्ञापन के साथ संलग्न है। प्रमाणित प्रति हेतु दिनांक {{copy_applied}} को आवेदन किया गया तथा वह दिनांक {{copy_ready}} को प्राप्त हुई।',
        'यह कि प्रमाणित प्रति प्राप्त करने में लगा समय छोड़ते हुए (संहिता की धारा 53 सहपठित परिसीमा अधिनियम, 1963 की धारा 12) यह {{ap_kind}} संहिता की धारा {{ap_lim}} में विहित {{ap_days}} दिवस की अवधि के भीतर है।',
        'यह कि अपीलार्थी ने उसी आदेश के विरुद्ध कोई अन्य अपील या पुनरीक्षण प्रस्तुत नहीं किया है।',
      ],
    },
    prayer: {
      en: ['call for the record of the case from the officer below;', 'set aside the order dated {{order_date}} passed by {{order_by}};', '{{relief}};'],
      hi: ['अधीनस्थ अधिकारी से प्रकरण का अभिलेख आहूत किया जावे;', '{{order_by}} द्वारा पारित आदेश दिनांक {{order_date}} अपास्त किया जावे;', '{{relief}};'],
    },
  },

  {
    id: 'revenue_revision', category: 'revenue', side: 'either', affidavit: false, langs: ['en', 'hi'], kind: 'petition',
    titleWord: L('REVISION PETITION', 'पुनरीक्षण याचिका'), docWord: L('revision petition', 'पुनरीक्षण याचिका'),
    provisions: ['cglrc:s-50'],
    title: L('Revision petition against a revenue order', 'राजस्व आदेश के विरुद्ध पुनरीक्षण याचिका'),
    under: L('Section 50 of the Chhattisgarh Land Revenue Code, 1959', 'धारा 50 छत्तीसगढ़ भू-राजस्व संहिता, 1959'),
    purpose: L('examination of the legality and propriety of the order dated {{order_date}}', 'आदेश दिनांक {{order_date}} की वैधता एवं औचित्य के परीक्षण'),
    hint: L('Revision lies to the Collector or the Commissioner within 60 days, or to the Board of Revenue within 90 days, excluding the time to obtain a copy (Section 50, proviso (ii)). It does not lie against an appealable order (proviso (i)(a)). Notice to the other side is required before an order is varied (proviso (iii)).',
      'पुनरीक्षण कलेक्टर या आयुक्त के समक्ष 60 दिन में, या राजस्व मंडल के समक्ष 90 दिन में, प्रति प्राप्ति का समय छोड़कर (धारा 50, परंतुक (दो))। अपील योग्य आदेश के विरुद्ध पुनरीक्षण नहीं (परंतुक (एक)(क))। आदेश बदलने से पूर्व दूसरे पक्ष को सूचना आवश्यक (परंतुक (तीन))।'),
    fields: [
      { key: 'forum', type: 'select', label: L('Revision to', 'पुनरीक्षण किसके समक्ष'), default: 'collector', options: [
        { value: 'collector', label: L('Collector — 60 days', 'कलेक्टर — 60 दिन'), vars: { rv_days: L('sixty', 'साठ') } },
        { value: 'commissioner', label: L('Commissioner — 60 days', 'आयुक्त — 60 दिन'), vars: { rv_days: L('sixty', 'साठ') } },
        { value: 'board', label: L('Board of Revenue — 90 days', 'राजस्व मंडल — 90 दिन'), vars: { rv_days: L('ninety', 'नब्बे') } },
      ] },
      ORDER_BY, ORDER_DATE,
      { key: 'order_effect', type: 'text', label: L('What the order did', 'आदेश द्वारा क्या किया गया'),
        placeholder: L('closed the applicant\'s evidence and fixed the case for orders', 'आवेदक की साक्ष्य बंद कर प्रकरण आदेश हेतु नियत कर दिया') },
      GROUNDS, ...COPY,
      { key: 'relief', type: 'text', label: L('Order sought', 'चाहा गया आदेश'),
        placeholder: L('set aside the order and direct the officer below to give the applicant an opportunity to lead evidence', 'आदेश अपास्त कर आवेदक को साक्ष्य का अवसर दिए जाने का निर्देश दिया जावे') },
    ],
    body: {
      en: [
        'That by the order dated {{order_date}}, {{order_by}} {{order_effect}}.',
        'That the order is not appealable under the Code, and this revision is therefore maintainable under Section 50.',
        'That the order is illegal and improper, and the proceedings below are irregular, for the following reasons: {{grounds}}.',
        'That the certified copy of the order was applied for on {{copy_applied}} and was ready on {{copy_ready}}. Excluding that time, this petition is within the {{rv_days}} days allowed by proviso (ii) to Section 50 of the Code.',
      ],
      hi: [
        'यह कि आदेश दिनांक {{order_date}} द्वारा {{order_by}} ने {{order_effect}}।',
        'यह कि उक्त आदेश संहिता के अंतर्गत अपील योग्य नहीं है, अतः धारा 50 के अंतर्गत यह पुनरीक्षण प्रचलन योग्य है।',
        'यह कि आदेश अवैध एवं अनुचित है तथा अधीनस्थ कार्यवाही अनियमित है, निम्नलिखित कारणों से: {{grounds}}।',
        'यह कि आदेश की प्रमाणित प्रति हेतु दिनांक {{copy_applied}} को आवेदन किया गया तथा वह दिनांक {{copy_ready}} को प्राप्त हुई। उक्त समय छोड़ते हुए यह याचिका संहिता की धारा 50 के परंतुक (दो) में अनुज्ञात {{rv_days}} दिवस के भीतर है।',
      ],
    },
    prayer: {
      en: ['call for and examine the record of the case;', 'set aside or modify the order dated {{order_date}} passed by {{order_by}};', '{{relief}};'],
      hi: ['प्रकरण का अभिलेख आहूत कर उसका परीक्षण किया जावे;', '{{order_by}} द्वारा पारित आदेश दिनांक {{order_date}} अपास्त या संशोधित किया जावे;', '{{relief}};'],
    },
  },

  {
    id: 'revenue_stay', category: 'revenue', side: 'either', affidavit: true, langs: ['en', 'hi'], kind: 'application',
    provisions: ['cglrc:s-52'],
    title: L('Application for stay of the order under appeal or revision', 'अपीलाधीन / पुनरीक्षणाधीन आदेश के क्रियान्वयन पर स्थगन हेतु आवेदन'),
    under: L('Section 52 of the Chhattisgarh Land Revenue Code, 1959', 'धारा 52 छत्तीसगढ़ भू-राजस्व संहिता, 1959'),
    purpose: L('stay of execution of the order dated {{order_date}}', 'आदेश दिनांक {{order_date}} के क्रियान्वयन पर स्थगन'),
    hint: L('The appellate or revisional authority may stay the order (Section 52(2) and (3)), but not for more than three months at a time or beyond the next date of hearing, whichever is earlier; it may impose conditions or ask for security (Section 52(4)). Ask for a fresh stay at each hearing.',
      'अपील या पुनरीक्षण प्राधिकारी आदेश का क्रियान्वयन स्थगित कर सकता है (धारा 52(2) एवं (3)), किंतु एक बार में तीन माह से अधिक या आगामी सुनवाई तिथि तक, जो पहले हो, से अधिक नहीं; शर्तें या प्रतिभूति माँगी जा सकती है (धारा 52(4))। प्रत्येक पेशी पर स्थगन बढ़वाएँ।'),
    fields: [
      ORDER_BY, ORDER_DATE,
      { key: 'harm', type: 'textarea', label: L('What will happen if the order is carried out', 'आदेश के क्रियान्वयन से क्या हानि होगी'),
        placeholder: L('the entries in the land records will be changed and the respondent will sell the land to a third party, making the appeal infructuous', 'भू-अभिलेख की प्रविष्टियाँ बदल दी जाएँगी तथा उत्तरवादी भूमि किसी तृतीय पक्ष को बेच देगा, जिससे अपील निष्फल हो जाएगी') },
    ],
    body: {
      en: [
        'That the {{applicant_short}} has challenged the order dated {{order_date}} passed by {{order_by}} in the above matter, which is pending before this Hon\'ble Court.',
        'That the {{applicant_short}} has a good case on merits, as set out in the main petition.',
        'That if the order is carried out before the matter is decided, {{harm}}. The loss cannot be made good later.',
        'That the balance of convenience is in favour of the {{applicant_short}}, and the {{applicant_short}} will abide by any condition this Hon\'ble Court imposes under Section 52(4) of the Code.',
        BONA_FIDE.en,
      ],
      hi: [
        'यह कि {{applicant_short}} ने उपरोक्त प्रकरण में {{order_by}} द्वारा पारित आदेश दिनांक {{order_date}} को चुनौती दी है, जो माननीय न्यायालय के समक्ष लंबित है।',
        'यह कि जैसा मुख्य याचिका में वर्णित है, {{applicant_short}} का प्रकरण गुण-दोष पर सुदृढ़ है।',
        'यह कि यदि प्रकरण के निराकरण से पूर्व आदेश क्रियान्वित किया गया तो {{harm}}। ऐसी हानि की बाद में पूर्ति नहीं हो सकेगी।',
        'यह कि सुविधा का संतुलन {{applicant_short}} के पक्ष में है तथा {{applicant_short}} संहिता की धारा 52(4) के अंतर्गत माननीय न्यायालय द्वारा लगाई जाने वाली प्रत्येक शर्त का पालन करेगा।',
        BONA_FIDE.hi,
      ],
    },
    prayer: {
      en: ['stay the execution of the order dated {{order_date}} passed by {{order_by}} until the next date of hearing, and extend the stay from time to time until the matter is decided;'],
      hi: ['{{order_by}} द्वारा पारित आदेश दिनांक {{order_date}} का क्रियान्वयन आगामी सुनवाई तिथि तक स्थगित किया जावे तथा प्रकरण के निराकरण तक समय-समय पर स्थगन बढ़ाया जावे;'],
    },
  },

  {
    id: 'revenue_restore', category: 'revenue', side: 'either', affidavit: true, langs: ['en', 'hi'], kind: 'application',
    provisions: ['cglrc:s-35'],
    title: L('Application to set aside a dismissal in default or an ex parte order', 'अदम पैरवी / एकपक्षीय आदेश अपास्त करने हेतु आवेदन'),
    under: L('Section 35(3) of the Chhattisgarh Land Revenue Code, 1959', 'धारा 35(3) छत्तीसगढ़ भू-राजस्व संहिता, 1959'),
    purpose: L('setting aside the order dated {{order_date}} and restoring the case', 'आदेश दिनांक {{order_date}} अपास्त कर प्रकरण पुनर्स्थापित किए जाने'),
    hint: L('Apply with an affidavit within thirty days of the order, or of knowing of it if the notice was not duly served (Section 35(3)). If the application is rejected, an appeal lies to the authority that hears appeals from that officer (Section 35(4)).',
      'आदेश से, या सूचना की विधिवत तामील न होने पर आदेश की जानकारी से, तीस दिन के भीतर शपथ पत्र सहित आवेदन करें (धारा 35(3))। आवेदन निरस्त होने पर उस अधिकारी के आदेश की अपील सुनने वाले प्राधिकारी को अपील होती है (धारा 35(4))।'),
    fields: [
      ORDER_DATE,
      { key: 'order_kind', type: 'select', label: L('The order', 'आदेश'), default: 'dismissed', options: [
        { value: 'dismissed', label: L('Case dismissed in default', 'प्रकरण अदम पैरवी में खारिज'), text: L('the case was dismissed in default', 'प्रकरण अदम पैरवी में खारिज कर दिया गया') },
        { value: 'exparte', label: L('Decided ex parte', 'एकपक्षीय निराकृत'), text: L('the case was heard and decided in the absence of the {{applicant_short}}', '{{applicant_short}} की अनुपस्थिति में प्रकरण सुनकर निराकृत कर दिया गया') },
      ] },
      { key: 'cause', type: 'textarea', label: L('Why the applicant could not appear', 'आवेदक उपस्थित क्यों नहीं हो सका'),
        placeholder: L('the applicant was admitted to the District Hospital, Raipur from 3 to 9 September with dengue; the discharge summary is filed', 'आवेदक डेंगू के कारण दिनांक 3 से 9 सितंबर तक जिला चिकित्सालय, रायपुर में भर्ती था; डिस्चार्ज समरी संलग्न है') },
      { key: 'knew_on', type: 'date', label: L('Came to know of the order on', 'आदेश की जानकारी का दिनांक') },
    ],
    body: {
      en: [
        'That on {{order_date}} {{order_kind}}.',
        'That the {{applicant_short}} was prevented by sufficient cause from appearing: {{cause}}.',
        'That the {{applicant_short}} came to know of the order on {{knew_on}}, and this application, supported by an affidavit, is made within thirty days as Section 35(3) of the Code requires.',
        'That the {{applicant_short}} has always been diligent and will suffer grave loss if the matter is not heard on merits.',
        BONA_FIDE.en,
      ],
      hi: [
        'यह कि दिनांक {{order_date}} को {{order_kind}}।',
        'यह कि {{applicant_short}} पर्याप्त कारण से उपस्थित नहीं हो सका: {{cause}}।',
        'यह कि {{applicant_short}} को आदेश की जानकारी दिनांक {{knew_on}} को हुई तथा यह शपथ पत्र समर्थित आवेदन संहिता की धारा 35(3) के अनुसार तीस दिन के भीतर प्रस्तुत है।',
        'यह कि {{applicant_short}} सदैव तत्पर रहा है तथा प्रकरण का गुण-दोष पर निराकरण न होने से उसे गंभीर हानि होगी।',
        BONA_FIDE.hi,
      ],
    },
    prayer: {
      en: ['set aside the order dated {{order_date}} and restore the case to its original number, to be heard and decided on merits;'],
      hi: ['आदेश दिनांक {{order_date}} अपास्त कर प्रकरण को मूल क्रमांक पर पुनर्स्थापित किया जावे तथा गुण-दोष पर सुनकर निराकृत किया जावे;'],
    },
  },
];

