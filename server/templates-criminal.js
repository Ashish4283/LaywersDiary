/**
 * Templates under the BNSS (bail, anticipatory bail), the Negotiable Instruments Act (cheque dishonour:
 * the demand notice and the complaint) and the Hindu Marriage Act (maintenance pending the case).
 * Same shape as templates.js / templates-more.js. 'notice' is a lawyer's letter (no cause title);
 * docWord names the document in the verification and affidavit. Drafts for an advocate to settle.
 */
const L = (en, hi) => (hi === undefined ? { en } : { en, hi });
const yesNo = [{ value: 'no', label: L('No', 'नहीं') }, { value: 'yes', label: L('Yes', 'हाँ') }];
const BONA_FIDE = L('That this application is made bona fide and in the interest of justice.', 'यह कि यह आवेदन सद्भावपूर्वक एवं न्यायहित में प्रस्तुत है।');

// Which procedure law: the BNSS for matters begun on or after 1 July 2024, else the CrPC (BNSS s. 531)
const CR_LAW = (bnss, crpc) => ({ key: 'law', type: 'select', label: L('Procedure law that applies', 'लागू प्रक्रिया विधि'), default: 'bnss', options: [
  { value: 'bnss', label: L('Bharatiya Nagarik Suraksha Sanhita, 2023', 'भारतीय नागरिक सुरक्षा संहिता, 2023'),
    vars: { cr_act: L('the Bharatiya Nagarik Suraksha Sanhita, 2023', 'भारतीय नागरिक सुरक्षा संहिता, 2023'), ...bnss } },
  { value: 'crpc', label: L('Code of Criminal Procedure, 1973 (matters pending on 1 July 2024)', 'दंड प्रक्रिया संहिता, 1973 (1 जुलाई 2024 को लंबित)'),
    vars: { cr_act: L('the Code of Criminal Procedure, 1973', 'दंड प्रक्रिया संहिता, 1973'), ...crpc } },
] });

export const CRIMINAL_TEMPLATES = [
  {
    id: 'bail', category: 'criminal', side: 'either', affidavit: true, langs: ['en', 'hi'], kind: 'petition',
    titleWord: L('APPLICATION', 'आवेदन पत्र'), docWord: L('application', 'आवेदन पत्र'),
    provisions: ['bnss:s-483', 'bnss:s-480', 'bnss:s-478'],
    title: L('Application for regular bail', 'नियमित जमानत हेतु आवेदन पत्र'),
    under: L('Section {{bail_sec}} of {{cr_act}}', 'धारा {{bail_sec}} {{cr_act}}'),
    purpose: L('grant of bail', 'जमानत पर रिहा किए जाने'),
    hint: L('A Court of Session or the High Court grants bail under Section 483 of the BNSS (Section 439 CrPC); a Magistrate under Section 480 (Section 437 CrPC). State the earlier bail applications truthfully. Attach the FIR, the arrest memo and the custody warrant.',
      'सत्र न्यायालय या उच्च न्यायालय भा.ना.सु.सं. की धारा 483 (दं.प्र.सं. धारा 439) तथा मजिस्ट्रेट धारा 480 (दं.प्र.सं. धारा 437) के अंतर्गत जमानत देते हैं। पूर्व जमानत आवेदनों का सही उल्लेख करें। प्राथमिकी, गिरफ्तारी पत्रक एवं अभिरक्षा वारंट संलग्न करें।'),
    fields: [
      { key: 'section', type: 'select', label: L('Bail sought from', 'जमानत किससे'), default: 'sessions', options: [
        { value: 'sessions', label: L('Sessions Court / High Court — BNSS s. 483', 'सत्र / उच्च न्यायालय — भा.ना.सु.सं. धारा 483'),
          vars: { bail_sec: L('483'), cr_act: L('the Bharatiya Nagarik Suraksha Sanhita, 2023', 'भारतीय नागरिक सुरक्षा संहिता, 2023') } },
        { value: 'magistrate', label: L('Magistrate — BNSS s. 480', 'मजिस्ट्रेट — भा.ना.सु.सं. धारा 480'),
          vars: { bail_sec: L('480'), cr_act: L('the Bharatiya Nagarik Suraksha Sanhita, 2023', 'भारतीय नागरिक सुरक्षा संहिता, 2023') } },
        { value: 'sessions_old', label: L('Sessions Court / High Court — CrPC s. 439 (case pending on 1 July 2024)', 'सत्र / उच्च न्यायालय — दं.प्र.सं. धारा 439 (1.7.2024 को लंबित)'),
          vars: { bail_sec: L('439'), cr_act: L('the Code of Criminal Procedure, 1973', 'दंड प्रक्रिया संहिता, 1973') } },
        { value: 'magistrate_old', label: L('Magistrate — CrPC s. 437 (case pending on 1 July 2024)', 'मजिस्ट्रेट — दं.प्र.सं. धारा 437 (1.7.2024 को लंबित)'),
          vars: { bail_sec: L('437'), cr_act: L('the Code of Criminal Procedure, 1973', 'दंड प्रक्रिया संहिता, 1973') } },
      ] },
      { key: 'fir', type: 'text', label: L('FIR / crime number', 'प्राथमिकी / अपराध क्रमांक'),
        placeholder: L('FIR No. 412/2026 of Police Station Civil Lines, Raipur under Sections 318(4) and 316(2) of the Bharatiya Nyaya Sanhita, 2023', 'थाना सिविल लाइन, रायपुर की प्राथमिकी क्रमांक 412/2026, धारा 318(4) एवं 316(2) भारतीय न्याय संहिता, 2023') },
      { key: 'arrest_date', type: 'date', label: L('Arrested on', 'गिरफ्तारी दिनांक') },
      { key: 'custody', type: 'text', label: L('Now held at', 'वर्तमान में कहाँ निरुद्ध'), default: L('Central Jail, Raipur', 'केंद्रीय जेल, रायपुर') },
      { key: 'grounds', type: 'textarea', label: L('Grounds (one per line is fine)', 'आधार'),
        placeholder: L('the dispute is purely civil and arises out of a business transaction; the alleged amount is fully documented in the books of account; no recovery is to be effected from the applicant',
          'विवाद पूर्णतः व्यवहारिक प्रकृति का है एवं व्यापारिक लेन-देन से उत्पन्न हुआ है; कथित राशि लेखा पुस्तकों में दर्ज है; आवेदक से कोई जप्ती शेष नहीं है') },
      { key: 'chargesheet', type: 'select', label: L('Charge-sheet', 'अभियोग पत्र'), default: 'no', options: [
        { value: 'no', label: L('Not yet filed', 'अभी प्रस्तुत नहीं'), text: L('the investigation is substantially complete and the custody of the {{applicant_short}} is no longer required for it', 'विवेचना लगभग पूर्ण है तथा उसके लिए {{applicant_short}} की अभिरक्षा आवश्यक नहीं है') },
        { value: 'yes', label: L('Filed', 'प्रस्तुत हो चुका'), text: L('the charge-sheet has been filed, the investigation is complete and the trial is likely to take long', 'अभियोग पत्र प्रस्तुत हो चुका है, विवेचना पूर्ण है तथा विचारण में लंबा समय लगने की संभावना है') },
      ] },
      { key: 'previous', type: 'select', label: L('Earlier bail applications in this case', 'इस प्रकरण में पूर्व जमानत आवेदन'), default: 'none', options: [
        { value: 'none', label: L('None', 'कोई नहीं'), text: L('no other application for bail of the {{applicant_short}} in this case is pending before, or has been decided by, any court', 'इस प्रकरण में {{applicant_short}} का कोई अन्य जमानत आवेदन किसी न्यायालय में न तो लंबित है और न ही निराकृत हुआ है') },
        { value: 'rejected', label: L('One was rejected', 'एक निरस्त हुआ'), text: L('an earlier application for bail was rejected on {{previous_date}}, and the circumstances have since changed as stated above', 'पूर्व जमानत आवेदन दिनांक {{previous_date}} को निरस्त हुआ था तथा तत्पश्चात परिस्थितियाँ उपरोक्तानुसार परिवर्तित हुई हैं') },
      ] },
      { key: 'previous_date', type: 'date', label: L('Rejected on', 'निरस्ती दिनांक'), showIf: 'previous=rejected' },
    ],
    body: {
      en: [
        'That the {{applicant_short}} was arrested on {{arrest_date}} in connection with {{fir}} and is in judicial custody at {{custody}}.',
        'That the {{applicant_short}} is innocent and has been falsely implicated. {{grounds}}.',
        'That {{chargesheet}}.',
        'That the {{applicant_short}} is a permanent resident of {{place}}, has deep roots in society and there is no likelihood of absconding or of tampering with the evidence or influencing the witnesses.',
        'That the {{applicant_short}} undertakes to abide by every condition this Hon\'ble Court may impose and is ready to furnish sound surety.',
        'That {{previous}}.',
        BONA_FIDE.en,
      ],
      hi: [
        'यह कि {{applicant_short}} को {{fir}} के संबंध में दिनांक {{arrest_date}} को गिरफ्तार किया गया है तथा वह {{custody}} में न्यायिक अभिरक्षा में है।',
        'यह कि {{applicant_short}} निर्दोष है तथा उसे झूठा फँसाया गया है। {{grounds}}।',
        'यह कि {{chargesheet}}।',
        'यह कि {{applicant_short}} {{place}} का स्थायी निवासी है, समाज में उसकी गहरी जड़ें हैं तथा उसके फरार होने, साक्ष्य से छेड़छाड़ करने अथवा साक्षियों को प्रभावित करने की कोई संभावना नहीं है।',
        'यह कि {{applicant_short}} माननीय न्यायालय द्वारा लगाई जाने वाली प्रत्येक शर्त का पालन करने का वचन देता है तथा सक्षम जमानतदार प्रस्तुत करने को तैयार है।',
        'यह कि {{previous}}।',
        BONA_FIDE.hi,
      ],
    },
    prayer: {
      en: ['release the {{applicant_short}} on bail in {{fir}}, on such terms and conditions as this Hon\'ble Court deems fit;'],
      hi: ['{{applicant_short}} को {{fir}} में माननीय न्यायालय द्वारा उचित समझी जाने वाली शर्तों पर जमानत पर रिहा किया जावे;'],
    },
  },

  {
    id: 'anticipatory_bail', category: 'criminal', side: 'either', affidavit: true, langs: ['en', 'hi'], kind: 'petition',
    titleWord: L('APPLICATION', 'आवेदन पत्र'), docWord: L('application', 'आवेदन पत्र'),
    provisions: ['bnss:s-482'],
    title: L('Application for anticipatory bail', 'अग्रिम जमानत हेतु आवेदन पत्र'),
    under: L('Section {{ab_sec}} of {{cr_act}}', 'धारा {{ab_sec}} {{cr_act}}'),
    purpose: L('a direction for release on bail in the event of arrest', 'गिरफ्तारी की स्थिति में जमानत पर रिहा किए जाने के निर्देश'),
    hint: L('Filed before the Court of Session or the High Court (Section 482 of the BNSS; Section 438 CrPC). Show the specific reason to apprehend arrest and offer to join the investigation.',
      'सत्र न्यायालय या उच्च न्यायालय में प्रस्तुत किया जाता है (भा.ना.सु.सं. धारा 482; दं.प्र.सं. धारा 438)। गिरफ्तारी की आशंका का ठोस कारण बताएँ तथा विवेचना में सहयोग का प्रस्ताव दें।'),
    fields: [
      { key: 'law', ...CR_LAW({ ab_sec: L('482') }, { ab_sec: L('438') }) },
      { key: 'fir', type: 'text', label: L('FIR / complaint', 'प्राथमिकी / शिकायत'),
        placeholder: L('FIR No. 233/2026 of Police Station Kotwali, Raipur under Sections 115(2) and 351(2) of the Bharatiya Nyaya Sanhita, 2023', 'थाना कोतवाली, रायपुर की प्राथमिकी क्रमांक 233/2026, धारा 115(2) एवं 351(2) भारतीय न्याय संहिता, 2023') },
      { key: 'apprehension', type: 'textarea', label: L('Why arrest is feared', 'गिरफ्तारी की आशंका का कारण'),
        placeholder: L('the police visited the applicant\'s house on 8 October 2026 and told his family that he would be arrested', 'दिनांक 08.10.2026 को पुलिस ने आवेदक के घर आकर परिजनों से कहा कि उसे गिरफ्तार किया जाएगा') },
      { key: 'grounds', type: 'textarea', label: L('Grounds', 'आधार'),
        placeholder: L('the FIR was lodged after a delay of 20 days and is a counterblast to the civil suit filed by the applicant', 'प्राथमिकी 20 दिन विलंब से दर्ज कराई गई है तथा आवेदक द्वारा प्रस्तुत व्यवहार वाद के प्रत्युत्तर में है') },
    ],
    body: {
      en: [
        'That {{fir}} has been registered, in which the {{applicant_short}} is named as an accused.',
        'That the {{applicant_short}} has reason to believe that he or she may be arrested, because {{apprehension}}.',
        'That the {{applicant_short}} is innocent and has been falsely implicated: {{grounds}}.',
        'That the {{applicant_short}} is a law-abiding person with a fixed abode at {{place}}, there is no likelihood of absconding, and the {{applicant_short}} undertakes to join and co-operate with the investigation whenever required.',
        'That no other application for anticipatory bail of the {{applicant_short}} in this case is pending before, or has been decided by, any court.',
        BONA_FIDE.en,
      ],
      hi: [
        'यह कि {{fir}} दर्ज की गई है, जिसमें {{applicant_short}} को अभियुक्त बनाया गया है।',
        'यह कि {{applicant_short}} को गिरफ्तार किए जाने की आशंका है, क्योंकि {{apprehension}}।',
        'यह कि {{applicant_short}} निर्दोष है तथा उसे झूठा फँसाया गया है: {{grounds}}।',
        'यह कि {{applicant_short}} विधि का पालन करने वाला व्यक्ति है, {{place}} में स्थायी निवास है, उसके फरार होने की कोई संभावना नहीं है तथा {{applicant_short}} आवश्यकता पड़ने पर विवेचना में सम्मिलित होकर सहयोग करने का वचन देता है।',
        'यह कि इस प्रकरण में {{applicant_short}} का कोई अन्य अग्रिम जमानत आवेदन किसी न्यायालय में न तो लंबित है और न ही निराकृत हुआ है।',
        BONA_FIDE.hi,
      ],
    },
    prayer: {
      en: ['direct that in the event of arrest in {{fir}}, the {{applicant_short}} be released on bail on such terms and conditions as this Hon\'ble Court deems fit;'],
      hi: ['निर्देशित किया जावे कि {{fir}} में गिरफ्तारी की स्थिति में {{applicant_short}} को माननीय न्यायालय द्वारा उचित समझी जाने वाली शर्तों पर जमानत पर रिहा किया जावे;'],
    },
  },

  /* ------------------------------------------------------ cheque dishonour (NI Act) --- */
  {
    id: 'cheque_notice', category: 'criminal', side: 'plaintiff', affidavit: false, langs: ['en', 'hi'], kind: 'notice',
    provisions: ['nia:s-138'],
    title: L('Legal notice for a dishonoured cheque', 'चेक अनादरण हेतु विधिक सूचना पत्र'),
    under: L('Section 138 of the Negotiable Instruments Act, 1881', 'धारा 138 परक्राम्य लिखत अधिनियम, 1881'),
    purpose: L('payment of the cheque amount', 'चेक राशि के भुगतान'),
    hint: L('Send the notice within thirty days of receiving the bank\'s return memo (Section 138(b)) by registered post or speed post, and keep the receipts. If the drawer does not pay within fifteen days of receiving it, the complaint must be filed within one month (Section 142(1)(b)). The cheque-dates calculator on Section 138 in the library works out these dates.',
      'बैंक का वापसी मेमो प्राप्त होने के तीस दिन के भीतर सूचना पंजीकृत डाक या स्पीड पोस्ट से भेजें (धारा 138(ख)) तथा रसीदें रखें। आहर्ता द्वारा प्राप्ति के पंद्रह दिन में भुगतान न करने पर एक माह के भीतर परिवाद प्रस्तुत करना होगा (धारा 142(1)(ख))। लाइब्रेरी में धारा 138 पर उपलब्ध गणक ये तिथियाँ बताता है।'),
    fields: [
      { key: 'drawer', type: 'textarea', label: L('Drawer (name and address)', 'आहर्ता (नाम एवं पता)'), default: 'ctx:case.respondent' },
      { key: 'liability', type: 'textarea', label: L('What the cheque was given for', 'चेक किस दायित्व हेतु दिया गया'),
        placeholder: L('Rs 3,40,000 towards the price of goods supplied under invoice No. 118 dated 2 June 2026', 'बीजक क्रमांक 118 दिनांक 02.06.2026 द्वारा प्रदाय माल की कीमत के रूप में रु. 3,40,000') },
      { key: 'cheque_no', type: 'text', label: L('Cheque number', 'चेक क्रमांक'), placeholder: L('004512', '004512') },
      { key: 'cheque_date', type: 'date', label: L('Cheque date', 'चेक दिनांक') },
      { key: 'amount', type: 'text', label: L('Amount', 'राशि'), placeholder: L('Rs 3,40,000', 'रु. 3,40,000') },
      { key: 'bank', type: 'text', label: L('Drawn on (bank and branch)', 'बैंक एवं शाखा'), placeholder: L('State Bank of India, Pandri branch, Raipur', 'भारतीय स्टेट बैंक, पंडरी शाखा, रायपुर') },
      { key: 'presented_on', type: 'date', label: L('Presented on', 'प्रस्तुत करने का दिनांक') },
      { key: 'reason', type: 'text', label: L('Return reason in the memo', 'मेमो में वापसी का कारण'), default: L('Funds Insufficient', 'अपर्याप्त निधि') },
      { key: 'memo_date', type: 'date', label: L('Return memo dated', 'वापसी मेमो दिनांक') },
      { key: 'info_date', type: 'date', label: L('Memo received by your client on', 'मुवक्किल को मेमो प्राप्त होने का दिनांक') },
    ],
    body: {
      en: [
        'That you are liable to pay my client {{liability}}.',
        'That in discharge of the said liability you issued cheque No. {{cheque_no}} dated {{cheque_date}} for {{amount}}, drawn on {{bank}}, in favour of my client.',
        'That my client presented the cheque for payment on {{presented_on}}, within its validity, but it was returned unpaid with the remark "{{reason}}" by memo dated {{memo_date}}, which my client received on {{info_date}}.',
        'That the cheque has thus been dishonoured for the reason stated, and you are liable for the offence punishable under Section 138 of the Negotiable Instruments Act, 1881.',
      ],
      hi: [
        'यह कि आप मेरे पक्षकार को {{liability}} अदा करने हेतु दायी हैं।',
        'यह कि उक्त दायित्व के निर्वहन में आपने मेरे पक्षकार के पक्ष में {{bank}} पर आहरित चेक क्रमांक {{cheque_no}} दिनांक {{cheque_date}} राशि {{amount}} जारी किया।',
        'यह कि मेरे पक्षकार ने चेक को उसकी वैधता अवधि में दिनांक {{presented_on}} को भुगतान हेतु प्रस्तुत किया, किंतु वह "{{reason}}" टिप्पणी के साथ मेमो दिनांक {{memo_date}} द्वारा बिना भुगतान लौटा दिया गया, जो मेरे पक्षकार को दिनांक {{info_date}} को प्राप्त हुआ।',
        'यह कि इस प्रकार चेक उक्त कारण से अनादृत हुआ है तथा आप परक्राम्य लिखत अधिनियम, 1881 की धारा 138 के अंतर्गत दंडनीय अपराध हेतु दायी हैं।',
      ],
    },
    prayer: {
      en: ['I therefore call upon you to pay the said amount of {{amount}} to my client within fifteen days of the receipt of this notice, failing which my client will file a complaint against you under Section 138 read with Section 142 of the Negotiable Instruments Act, 1881, besides taking civil proceedings for recovery, entirely at your risk as to costs and consequences.'],
      hi: ['अतः आपसे अपेक्षा है कि इस सूचना की प्राप्ति के पंद्रह दिन के भीतर उक्त राशि {{amount}} मेरे पक्षकार को अदा करें, अन्यथा मेरा पक्षकार आपके विरुद्ध परक्राम्य लिखत अधिनियम, 1881 की धारा 138 सहपठित धारा 142 के अंतर्गत परिवाद तथा वसूली हेतु व्यवहार कार्यवाही प्रस्तुत करेगा, जिसके व्यय एवं परिणामों के लिए आप स्वयं उत्तरदायी होंगे।'],
    },
  },

  {
    id: 'cheque_complaint', category: 'criminal', side: 'plaintiff', affidavit: true, langs: ['en', 'hi'], kind: 'petition',
    titleWord: L('COMPLAINT', 'परिवाद पत्र'), docWord: L('complaint', 'परिवाद पत्र'),
    provisions: ['nia:s-138', 'nia:s-142', 'nia:s-143a'],
    title: L('Complaint for dishonour of a cheque', 'चेक अनादरण का परिवाद'),
    under: L('Section 138 read with Section 142 of the Negotiable Instruments Act, 1881', 'धारा 138 सहपठित धारा 142 परक्राम्य लिखत अधिनियम, 1881'),
    purpose: L('punishment of the accused', 'अभियुक्त को दंडित किए जाने'),
    hint: L('File within one month of the day the fifteen days after service of the notice expired (Section 142(1)(b)), before the Magistrate where the payee\'s bank branch is (Section 142(2)). The complainant\'s evidence may be given on affidavit (Section 145). Interim compensation of up to twenty per cent may be sought under Section 143A.',
      'सूचना तामील के पंद्रह दिन बीतने के एक माह के भीतर (धारा 142(1)(ख)), उस मजिस्ट्रेट के समक्ष प्रस्तुत करें जहाँ आदाता की बैंक शाखा है (धारा 142(2))। परिवादी का साक्ष्य शपथ पत्र पर दिया जा सकता है (धारा 145)। धारा 143क के अंतर्गत बीस प्रतिशत तक अंतरिम प्रतिकर माँगा जा सकता है।'),
    fields: [
      { key: 'liability', type: 'textarea', label: L('What the cheque was given for', 'चेक किस दायित्व हेतु दिया गया'),
        placeholder: L('Rs 3,40,000 towards the price of goods supplied under invoice No. 118 dated 2 June 2026', 'बीजक क्रमांक 118 दिनांक 02.06.2026 द्वारा प्रदाय माल की कीमत के रूप में रु. 3,40,000') },
      { key: 'cheque_no', type: 'text', label: L('Cheque number', 'चेक क्रमांक') },
      { key: 'cheque_date', type: 'date', label: L('Cheque date', 'चेक दिनांक') },
      { key: 'amount', type: 'text', label: L('Amount', 'राशि') },
      { key: 'bank', type: 'text', label: L('Drawn on (bank and branch)', 'बैंक एवं शाखा') },
      { key: 'my_bank', type: 'text', label: L('Presented through (complainant\'s bank and branch)', 'परिवादी का बैंक एवं शाखा'),
        placeholder: L('HDFC Bank, Telibandha branch, Raipur', 'एचडीएफसी बैंक, तेलीबांधा शाखा, रायपुर') },
      { key: 'reason', type: 'text', label: L('Return reason', 'वापसी का कारण'), default: L('Funds Insufficient', 'अपर्याप्त निधि') },
      { key: 'memo_date', type: 'date', label: L('Return memo dated', 'वापसी मेमो दिनांक') },
      { key: 'notice_date', type: 'date', label: L('Notice sent on', 'सूचना भेजने का दिनांक') },
      { key: 'served_date', type: 'date', label: L('Notice served on', 'सूचना तामील दिनांक') },
    ],
    body: {
      en: [
        'That the accused is liable to pay the complainant {{liability}}.',
        'That in discharge of that liability the accused issued cheque No. {{cheque_no}} dated {{cheque_date}} for {{amount}}, drawn on {{bank}}, in favour of the complainant.',
        'That the complainant presented the cheque through {{my_bank}} within its validity, but it was returned unpaid with the remark "{{reason}}" by memo dated {{memo_date}}.',
        'That the complainant gave notice in writing to the accused on {{notice_date}}, within thirty days of receiving the information from the bank, demanding payment of the cheque amount. The notice was served on the accused on {{served_date}}.',
        'That the accused failed to pay the amount within fifteen days of receiving the notice, and thereby committed the offence punishable under Section 138 of the Negotiable Instruments Act, 1881.',
        'That this complaint is filed within one month of the date on which the cause of action arose, as required by Section 142(1)(b) of the Act, and this Hon\'ble Court has jurisdiction under Section 142(2) because the complainant\'s account, through which the cheque was presented, is maintained at a branch within its local limits.',
      ],
      hi: [
        'यह कि अभियुक्त परिवादी को {{liability}} अदा करने हेतु दायी है।',
        'यह कि उक्त दायित्व के निर्वहन में अभियुक्त ने परिवादी के पक्ष में {{bank}} पर आहरित चेक क्रमांक {{cheque_no}} दिनांक {{cheque_date}} राशि {{amount}} जारी किया।',
        'यह कि परिवादी ने चेक को उसकी वैधता अवधि में {{my_bank}} के माध्यम से प्रस्तुत किया, किंतु वह "{{reason}}" टिप्पणी के साथ मेमो दिनांक {{memo_date}} द्वारा बिना भुगतान लौटा दिया गया।',
        'यह कि परिवादी ने बैंक से सूचना प्राप्ति के तीस दिन के भीतर दिनांक {{notice_date}} को अभियुक्त को लिखित सूचना देकर चेक राशि की माँग की, जो अभियुक्त को दिनांक {{served_date}} को तामील हुई।',
        'यह कि अभियुक्त ने सूचना प्राप्ति के पंद्रह दिन के भीतर राशि का भुगतान नहीं किया तथा परक्राम्य लिखत अधिनियम, 1881 की धारा 138 के अंतर्गत दंडनीय अपराध किया है।',
        'यह कि यह परिवाद वाद-कारण उत्पन्न होने के एक माह के भीतर अधिनियम की धारा 142(1)(ख) के अनुसार प्रस्तुत है तथा धारा 142(2) के अंतर्गत माननीय न्यायालय को क्षेत्राधिकार है, क्योंकि जिस खाते से चेक प्रस्तुत किया गया वह न्यायालय की स्थानीय सीमा में स्थित शाखा में है।',
      ],
    },
    prayer: {
      en: ['take cognizance of the offence under Section 138 of the Negotiable Instruments Act, 1881, summon the accused, try and punish the accused according to law;',
        'direct the accused to pay interim compensation to the complainant under Section 143A of the Act;', 'direct that compensation be paid to the complainant out of any fine imposed;'],
      hi: ['परक्राम्य लिखत अधिनियम, 1881 की धारा 138 के अंतर्गत अपराध का संज्ञान लेकर अभियुक्त को आहूत कर विचारण उपरांत विधि अनुसार दंडित किया जावे;',
        'अधिनियम की धारा 143क के अंतर्गत अभियुक्त को परिवादी को अंतरिम प्रतिकर अदा करने का निर्देश दिया जावे;', 'अधिरोपित अर्थदंड में से परिवादी को प्रतिकर दिलाया जावे;'],
    },
  },

  /* ------------------------------------------------------------ Hindu Marriage Act --- */
  {
    id: 'hma_maintenance', category: 'other', side: 'either', affidavit: true, langs: ['en', 'hi'],
    provisions: ['hma:s-24'],
    title: L('Application for maintenance and expenses pending the case', 'वाद लंबन के दौरान भरण-पोषण एवं वाद व्यय हेतु आवेदन पत्र'),
    under: L('Section 24 of the Hindu Marriage Act, 1955', 'धारा 24 हिंदू विवाह अधिनियम, 1955'),
    purpose: L('maintenance pendente lite and expenses of the proceeding', 'अंतरिम भरण-पोषण एवं वाद व्यय दिलाए जाने'),
    hint: L('The application is to be disposed of, as far as possible, within sixty days of service of notice (proviso to Section 24). File an affidavit of assets and liabilities in the format the courts require.',
      'आवेदन का निराकरण यथासंभव सूचना तामील के साठ दिन के भीतर किया जाना है (धारा 24 का परंतुक)। न्यायालयों द्वारा निर्धारित प्रारूप में संपत्ति एवं दायित्वों का शपथ पत्र प्रस्तुत करें।'),
    fields: [
      { key: 'own_income', type: 'textarea', label: L('The applicant\'s own income', 'आवेदक की स्वयं की आय'),
        default: L('The {{applicant_short}} has no independent source of income', '{{applicant_short}} की कोई स्वतंत्र आय नहीं है') },
      { key: 'their_work', type: 'text', label: L('The other side\'s work and income', 'विपक्ष का कार्य एवं आय'),
        placeholder: L('a senior manager in a private company earning about Rs 1,20,000 per month', 'एक निजी कंपनी में वरिष्ठ प्रबंधक, मासिक आय लगभग रु. 1,20,000') },
      { key: 'needs', type: 'textarea', label: L('What the applicant needs', 'आवेदक की आवश्यकताएँ'),
        placeholder: L('food, rent, medical care and the school fees of the minor daughter who lives with the applicant', 'भोजन, किराया, चिकित्सा तथा आवेदक के साथ रह रही अवयस्क पुत्री की शाला फीस') },
      { key: 'monthly', type: 'text', label: L('Monthly amount sought', 'माँगी गई मासिक राशि'), placeholder: L('Rs 30,000', 'रु. 30,000') },
      { key: 'expenses', type: 'text', label: L('Expenses of the proceeding sought', 'माँगा गया वाद व्यय'), placeholder: L('Rs 25,000', 'रु. 25,000') },
    ],
    body: {
      en: [
        'That the above {{case_kind}} is pending before this Hon\'ble Court and is fixed for {{next_purpose}} on {{next_date}}.',
        'That {{own_income}}, sufficient for the {{applicant_short}}\'s support and the necessary expenses of this proceeding.',
        'That the {{opponent_short}} is {{their_work}}, and has the means to pay.',
        'That the {{applicant_short}} needs {{needs}}.',
        'That Section 24 of the Hindu Marriage Act, 1955 empowers this Hon\'ble Court to order the {{opponent_short}} to pay the expenses of the proceeding and a reasonable monthly sum during the proceeding, having regard to the income of both parties.',
        BONA_FIDE.en,
      ],
      hi: [
        'यह कि उपरोक्त {{case_kind}} माननीय न्यायालय के समक्ष विचाराधीन है तथा दिनांक {{next_date}} को {{next_purpose}} हेतु नियत है।',
        'यह कि {{own_income}}, जो {{applicant_short}} के भरण-पोषण एवं इस कार्यवाही के आवश्यक व्यय हेतु पर्याप्त हो।',
        'यह कि {{opponent_short}} {{their_work}} है तथा भुगतान करने में सक्षम है।',
        'यह कि {{applicant_short}} को {{needs}} हेतु राशि की आवश्यकता है।',
        'यह कि हिंदू विवाह अधिनियम, 1955 की धारा 24 माननीय न्यायालय को दोनों पक्षों की आय को ध्यान में रखते हुए {{opponent_short}} को वाद व्यय तथा कार्यवाही के दौरान युक्तियुक्त मासिक राशि अदा करने का आदेश देने की शक्ति प्रदान करती है।',
        BONA_FIDE.hi,
      ],
    },
    prayer: {
      en: ['direct the {{opponent_short}} to pay {{monthly}} per month to the {{applicant_short}} as maintenance during the pendency of the proceeding, from the date of this application;',
        'direct the {{opponent_short}} to pay {{expenses}} to the {{applicant_short}} towards the expenses of the proceeding;'],
      hi: ['{{opponent_short}} को निर्देशित किया जावे कि वह कार्यवाही लंबित रहने तक आवेदन दिनांक से {{applicant_short}} को {{monthly}} प्रतिमाह भरण-पोषण अदा करे;',
        '{{opponent_short}} को निर्देशित किया जावे कि वह {{applicant_short}} को वाद व्यय हेतु {{expenses}} अदा करे;'],
    },
  },
];
