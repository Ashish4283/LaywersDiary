/**
 * Drafting templates for applications under the Code of Civil Procedure, 1908 (the templates under the
 * other Acts are in templates-more.js and are listed here too).
 *
 * The court heading, cause title, next date, verification, signature block and supporting
 * affidavit are filled from the case, the client's profile, the advocate and the calendar;
 * a template supplies only what is specific to the application: its title, the provisions it is
 * made under, the questions to ask and the paragraphs and prayers.
 *
 * Placeholders: {{name}} is a field of the template or a value from the case (applicant,
 * opponent, applicant_short, opponent_short, case_kind, next_date, next_purpose, free_dates,
 * away_reason, advocate, today). A paragraph or prayer may be { if: 'field' | 'field=value', text }.
 * These are drafts for an advocate to settle, not final pleadings.
 */
import { MORE_TEMPLATES, MORE_CATEGORIES } from './templates-more.js';
import { CRIMINAL_TEMPLATES } from './templates-criminal.js';
import { REVENUE_TEMPLATES, REVENUE_CATEGORIES } from './templates-revenue.js';

const L = (en, hi) => (hi === undefined ? { en } : { en, hi });

const PENDING = L('That the above matter is pending before this Hon\'ble Court and is fixed for {{next_purpose}} on {{next_date}}.',
  'यह कि उपरोक्त प्रकरण माननीय न्यायालय के समक्ष विचाराधीन है तथा दिनांक {{next_date}} को {{next_purpose}} हेतु नियत है।');
const BONA_FIDE = L('That this application is made bona fide and in the interest of justice.',
  'यह कि यह आवेदन सद्भावपूर्वक एवं न्यायहित में प्रस्तुत है।');
const COSTS = L('award the costs of this application to the {{applicant_short}};', 'इस आवेदन का व्यय {{applicant_short}} को दिलाया जावे;');
const yesNo = [{ value: 'no', label: L('No', 'नहीं') }, { value: 'yes', label: L('Yes', 'हाँ') }];

export const CATEGORIES = [
  { key: 'interim', label: L('Interim relief', 'अंतरिम अनुतोष') },
  { key: 'pleadings', label: L('Pleadings and parties', 'अभिवचन एवं पक्षकार') },
  { key: 'hearing', label: L('Hearing and evidence', 'सुनवाई एवं साक्ष्य') },
  { key: 'default', label: L('Delay, default and restoration', 'विलंब, अनुपस्थिति एवं पुनर्स्थापना') },
  ...MORE_CATEGORIES,
  ...REVENUE_CATEGORIES,
  { key: 'other', label: L('Other applications', 'अन्य आवेदन') },
];

const CPC_TEMPLATES = [
  {
    id: 'injunction', category: 'interim', side: 'plaintiff', affidavit: true, langs: ['en', 'hi'],
    provisions: ['o-39-r-1', 'o-39-r-2', 'o-39-r-3', 's-151'],
    title: L('Application for temporary injunction', 'अस्थायी निषेधाज्ञा हेतु आवेदन पत्र'),
    under: L('Order XXXIX Rules 1 and 2 read with Section 151 of the Code of Civil Procedure, 1908', 'आदेश 39 नियम 1 एवं 2 सहपठित धारा 151 सिविल प्रक्रिया संहिता, 1908'),
    purpose: L('grant of temporary injunction', 'अस्थायी निषेधाज्ञा प्रदान किए जाने'),
    hint: L('The Court must ordinarily give notice before granting an injunction (O. XXXIX R. 3) and should dispose of the application within thirty days (R. 3A). Keep the suit property description identical to the plaint.',
      'निषेधाज्ञा से पहले सामान्यतः विपक्ष को सूचना आवश्यक है (आदेश 39 नियम 3) तथा आवेदन का निराकरण तीस दिन में होना चाहिए (नियम 3A)। संपत्ति का विवरण वादपत्र के समान रखें।'),
    fields: [
      { key: 'suit_relief', type: 'text', label: L('Relief claimed in the suit', 'वाद में चाहा गया अनुतोष'), default: 'ctx:suit_relief',
        placeholder: L('declaration of title and permanent injunction', 'स्वत्व घोषणा एवं स्थायी निषेधाज्ञा') },
      { key: 'property', type: 'textarea', label: L('Suit property', 'वादग्रस्त संपत्ति'), default: 'ctx:property',
        placeholder: L('House No. 27, Ward No. 5, ... measuring ..., bounded on the North by ...', 'मकान क्रमांक 27, वार्ड क्रमांक 5, ... क्षेत्रफल ..., चतुर्सीमा ...') },
      { key: 'right', type: 'text', label: L('The applicant\'s right', 'आवेदक का अधिकार'),
        default: L('the owner and in settled possession', 'स्वामी एवं शांतिपूर्ण आधिपत्यधारी') },
      { key: 'threat', type: 'textarea', label: L('What the other side is doing or threatening', 'विपक्ष क्या कर रहा है / करने की धमकी दे रहा है'),
        placeholder: L('on 2 October 2026 the Defendant started digging a foundation on the suit property and threatens to raise a construction there', 'दिनांक 02.10.2026 को प्रतिवादी ने वादग्रस्त संपत्ति पर नींव खोदना प्रारंभ किया तथा निर्माण करने की धमकी दे रहा है') },
      { key: 'restrain', type: 'textarea', label: L('Restrain the other side from', 'विपक्ष को किस कार्य से रोका जाए'),
        default: L('raising any construction on, alienating, or interfering with the possession of the {{applicant_short}} over, the suit property',
          'वादग्रस्त संपत्ति पर कोई निर्माण करने, उसे अंतरित करने अथवा उस पर {{applicant_short}} के आधिपत्य में हस्तक्षेप करने') },
      { key: 'ex_parte', type: 'select', label: L('Also ask for an ex parte ad-interim order (urgent)?', 'क्या एकपक्षीय अंतरिम आदेश भी चाहिए (अत्यावश्यक)?'), options: yesNo, default: 'no' },
    ],
    body: {
      en: [
        'That the {{applicant_short}} has instituted the above suit against the {{opponent_short}} for {{suit_relief}} in respect of {{property}} (hereinafter "the suit property"). The suit is pending before this Hon\'ble Court and is fixed for {{next_purpose}} on {{next_date}}.',
        'That the {{applicant_short}} is {{right}} of the suit property, as is evident from the documents filed with the plaint, which may be read as part of this application.',
        'That {{threat}}.',
        'That the {{applicant_short}} has a strong prima facie case. The balance of convenience lies in favour of the {{applicant_short}}, and if the {{opponent_short}} is not restrained, the {{applicant_short}} shall suffer irreparable loss and injury which cannot be compensated in money, and the suit itself shall be rendered infructuous.',
        { if: 'ex_parte=yes', text: 'That the matter is urgent and the object of granting the injunction would be defeated by the delay in issuing notice to the {{opponent_short}}. The {{applicant_short}} undertakes to comply with the proviso to Order XXXIX Rule 3 of the Code.' },
        BONA_FIDE.en,
      ],
      hi: [
        'यह कि {{applicant_short}} ने {{opponent_short}} के विरुद्ध {{property}} (जिसे आगे "वादग्रस्त संपत्ति" कहा गया है) के संबंध में {{suit_relief}} हेतु उपरोक्त वाद प्रस्तुत किया है, जो माननीय न्यायालय के समक्ष विचाराधीन है तथा दिनांक {{next_date}} को {{next_purpose}} हेतु नियत है।',
        'यह कि {{applicant_short}} वादग्रस्त संपत्ति का {{right}} है, जो वादपत्र के साथ प्रस्तुत दस्तावेज़ों से स्पष्ट है, जिन्हें इस आवेदन का भाग माना जावे।',
        'यह कि {{threat}}।',
        'यह कि {{applicant_short}} के पक्ष में प्रबल प्रथम दृष्टया मामला है, सुविधा का संतुलन भी {{applicant_short}} के पक्ष में है तथा यदि {{opponent_short}} को रोका नहीं गया तो {{applicant_short}} को ऐसी अपूरणीय क्षति होगी जिसकी पूर्ति धन से संभव नहीं है और वाद निष्फल हो जाएगा।',
        { if: 'ex_parte=yes', text: 'यह कि मामला अत्यावश्यक है तथा {{opponent_short}} को सूचना देने में होने वाले विलंब से निषेधाज्ञा का उद्देश्य विफल हो जाएगा। {{applicant_short}} आदेश 39 नियम 3 के परंतुक का पालन करने का वचन देता है।' },
        BONA_FIDE.hi,
      ],
    },
    prayer: {
      en: [
        'grant a temporary injunction restraining the {{opponent_short}}, and all persons acting through or under the {{opponent_short}}, from {{restrain}}, during the pendency of the suit;',
        { if: 'ex_parte=yes', text: 'pending the hearing of this application, grant an ex parte ad-interim injunction in the above terms;' },
        COSTS.en,
      ],
      hi: [
        'वाद के निराकरण तक {{opponent_short}} एवं उसके माध्यम से कार्य करने वाले सभी व्यक्तियों को {{restrain}} से अस्थायी निषेधाज्ञा द्वारा रोका जावे;',
        { if: 'ex_parte=yes', text: 'इस आवेदन की सुनवाई तक उपरोक्त अनुसार एकपक्षीय अंतरिम निषेधाज्ञा प्रदान की जावे;' },
        COSTS.hi,
      ],
    },
  },

  {
    id: 'injunction_breach', category: 'interim', side: 'plaintiff', affidavit: true, langs: ['en'],
    provisions: ['o-39-r-2a'],
    title: L('Application for action on disobedience of an injunction'),
    under: L('Order XXXIX Rule 2A read with Section 151 of the Code of Civil Procedure, 1908'),
    purpose: L('attachment of property and detention for disobedience of the injunction order'),
    hint: L('Detention in civil prison under this rule cannot exceed three months, and an attachment cannot remain in force for more than one year.'),
    fields: [
      { key: 'order_date', type: 'date', label: L('Date of the injunction order') },
      { key: 'order_terms', type: 'textarea', label: L('What the order restrained'), placeholder: L('from raising any construction on the suit property') },
      { key: 'breach_date', type: 'date', label: L('Date of the breach') },
      { key: 'breach', type: 'textarea', label: L('What was done in breach'), placeholder: L('the Defendant, through his labourers, raised a boundary wall on the eastern side of the suit property') },
    ],
    body: { en: [
      'That by order dated {{order_date}}, this Hon\'ble Court restrained the {{opponent_short}} {{order_terms}}.',
      'That the said order was passed in the presence of, and is within the knowledge of, the {{opponent_short}}.',
      'That in wilful disobedience of the order, on {{breach_date}}, {{breach}}.',
      'That the conduct of the {{opponent_short}} defeats the order of this Hon\'ble Court and calls for action under Order XXXIX Rule 2A of the Code.',
      BONA_FIDE.en,
    ] },
    prayer: { en: [
      'order the attachment of the property of the {{opponent_short}} and the detention in civil prison of the persons responsible, for such term as this Hon\'ble Court thinks fit;',
      'direct the {{opponent_short}} to restore the position at the site as it stood on the date of the order;',
      COSTS.en,
    ] },
  },

  {
    id: 'adjournment', category: 'hearing', side: 'either', affidavit: false, langs: ['en', 'hi'],
    provisions: ['o-17-r-1', 's-151'],
    title: L('Application for adjournment', 'सुनवाई की तिथि आगे बढ़ाने हेतु आवेदन पत्र'),
    under: L('Order XVII Rule 1 read with Section 151 of the Code of Civil Procedure, 1908', 'आदेश 17 नियम 1 सहपठित धारा 151 सिविल प्रक्रिया संहिता, 1908'),
    purpose: L('adjournment of the hearing', 'सुनवाई की तिथि आगे बढ़ाए जाने'),
    hint: L('No adjournment shall be granted to a party more than three times during the hearing of a suit (proviso to O. XVII R. 1). The free dates of the advocate are filled in from the calendar.',
      'वाद की सुनवाई के दौरान किसी पक्षकार को तीन बार से अधिक स्थगन नहीं दिया जाएगा (आदेश 17 नियम 1 का परंतुक)। अधिवक्ता की खाली तिथियाँ कैलेंडर से भरी गई हैं।'),
    fields: [
      { key: 'reason', type: 'textarea', label: L('Reason', 'कारण'), default: 'ctx:away_reason',
        placeholder: L('the counsel for the applicant is required to appear before the High Court on that day', 'आवेदक के अधिवक्ता को उस दिन माननीय उच्च न्यायालय में उपस्थित होना है') },
      { key: 'earlier', type: 'select', label: L('Adjournments taken by this party so far', 'अब तक इस पक्ष द्वारा लिए गए स्थगन'), default: '0', options: [
        { value: '0', label: L('None', 'कोई नहीं'), text: L('This is the first adjournment sought by the {{applicant_short}}.', 'यह {{applicant_short}} द्वारा माँगा गया प्रथम स्थगन है।') },
        { value: '1', label: L('One', 'एक'), text: L('Only one adjournment has been taken by the {{applicant_short}} so far.', '{{applicant_short}} द्वारा अब तक केवल एक स्थगन लिया गया है।') },
        { value: '2', label: L('Two', 'दो'), text: L('Two adjournments have been taken by the {{applicant_short}} so far.', '{{applicant_short}} द्वारा अब तक दो स्थगन लिए गए हैं।') },
      ] },
      { key: 'costs', type: 'select', label: L('Offer to pay costs?', 'क्या व्यय वहन करने का प्रस्ताव दें?'), options: yesNo, default: 'yes' },
    ],
    body: {
      en: [
        'That the above matter is fixed for {{next_purpose}} on {{next_date}}.',
        'That {{reason}}.',
        'That the request is bona fide and is not made to delay the proceedings. {{earlier}}',
        'That no prejudice shall be caused to the {{opponent_short}} if the hearing is adjourned.',
        { if: 'costs=yes', text: 'That the {{applicant_short}} is willing to bear such costs as this Hon\'ble Court may impose.' },
      ],
      hi: [
        'यह कि उपरोक्त प्रकरण दिनांक {{next_date}} को {{next_purpose}} हेतु नियत है।',
        'यह कि {{reason}}।',
        'यह कि यह निवेदन सद्भावपूर्वक है तथा कार्यवाही में विलंब के उद्देश्य से नहीं किया जा रहा है। {{earlier}}',
        'यह कि सुनवाई की तिथि आगे बढ़ाए जाने से {{opponent_short}} को कोई हानि नहीं होगी।',
        { if: 'costs=yes', text: 'यह कि {{applicant_short}} माननीय न्यायालय द्वारा अधिरोपित व्यय वहन करने को तत्पर है।' },
      ],
    },
    prayer: {
      en: ['adjourn the hearing fixed for {{next_date}} to any other date convenient to this Hon\'ble Court{{free_dates_clause}};'],
      hi: ['दिनांक {{next_date}} की सुनवाई माननीय न्यायालय की सुविधानुसार किसी अन्य तिथि{{free_dates_clause}} हेतु आगे बढ़ाई जावे;'],
    },
  },

  {
    id: 'amendment', category: 'pleadings', side: 'either', affidavit: true, langs: ['en', 'hi'],
    provisions: ['o-6-r-17', 's-151'],
    title: L('Application for amendment of pleadings', 'अभिवचनों में संशोधन हेतु आवेदन पत्र'),
    under: L('Order VI Rule 17 read with Section 151 of the Code of Civil Procedure, 1908', 'आदेश 6 नियम 17 सहपठित धारा 151 सिविल प्रक्रिया संहिता, 1908'),
    purpose: L('amendment of the {{pleading}}', '{{pleading}} में संशोधन की अनुमति'),
    hint: L('After the trial has commenced, an amendment is allowed only if the party could not have raised the matter earlier in spite of due diligence (proviso to O. VI R. 17). Attach the proposed amendment as a schedule if it is long.',
      'विचारण प्रारंभ होने के पश्चात संशोधन तभी स्वीकार होगा जब सम्यक तत्परता के बावजूद विषय पहले नहीं उठाया जा सकता था (आदेश 6 नियम 17 का परंतुक)।'),
    fields: [
      { key: 'pleading', type: 'select', label: L('Pleading to amend', 'किस अभिवचन में संशोधन'), default: 'plaint', options: [
        { value: 'plaint', label: L('Plaint', 'वादपत्र'), text: L('plaint', 'वादपत्र') },
        { value: 'ws', label: L('Written statement', 'लिखित कथन'), text: L('written statement', 'लिखित कथन') },
      ] },
      { key: 'changes', type: 'textarea', label: L('The proposed amendment', 'प्रस्तावित संशोधन'),
        placeholder: L('after paragraph 7, the following paragraph 7A be inserted: "..."', 'कंडिका 7 के पश्चात निम्न कंडिका 7-अ जोड़ी जावे: "..."') },
      { key: 'reason', type: 'textarea', label: L('Why the amendment is needed', 'संशोधन क्यों आवश्यक है'),
        placeholder: L('the sale deed dated ... came to the knowledge of the applicant only after the defendant filed it on ...', 'दिनांक ... का विक्रय पत्र प्रतिवादी द्वारा प्रस्तुत किए जाने के पश्चात ही आवेदक के ज्ञान में आया') },
      { key: 'trial', type: 'select', label: L('Has the trial commenced?', 'क्या विचारण प्रारंभ हो चुका है?'), options: yesNo, default: 'no' },
      { key: 'diligence', type: 'textarea', label: L('Why it could not be raised earlier', 'पहले क्यों नहीं उठाया जा सका'), showIf: 'trial=yes' },
    ],
    body: {
      en: [
        'That the {{applicant_short}} has filed the {{pleading}} in the above {{case_kind}}, which is pending before this Hon\'ble Court and is fixed for {{next_purpose}} on {{next_date}}.',
        'That the {{applicant_short}} seeks to amend the {{pleading}} as follows: {{changes}}',
        'That the amendment has become necessary because {{reason}}.',
        'That the proposed amendment is necessary for determining the real questions in controversy between the parties. It does not change the nature of the {{case_kind}}, and the {{opponent_short}} will have full opportunity to reply to it.',
        { if: 'trial=yes', text: 'That although the trial has commenced, the {{applicant_short}} could not have raised the matter earlier in spite of due diligence, because {{diligence}}.' },
        BONA_FIDE.en,
      ],
      hi: [
        'यह कि {{applicant_short}} ने उपरोक्त {{case_kind}} में {{pleading}} प्रस्तुत किया है, जो माननीय न्यायालय के समक्ष विचाराधीन है तथा दिनांक {{next_date}} को {{next_purpose}} हेतु नियत है।',
        'यह कि {{applicant_short}} {{pleading}} में निम्नानुसार संशोधन करना चाहता है: {{changes}}',
        'यह कि संशोधन इस कारण आवश्यक हो गया है कि {{reason}}।',
        'यह कि प्रस्तावित संशोधन पक्षकारों के मध्य वास्तविक विवादित प्रश्नों के निर्धारण हेतु आवश्यक है, इससे {{case_kind}} की प्रकृति परिवर्तित नहीं होती तथा {{opponent_short}} को इसका उत्तर देने का पूर्ण अवसर रहेगा।',
        { if: 'trial=yes', text: 'यह कि यद्यपि विचारण प्रारंभ हो चुका है, किंतु सम्यक तत्परता के बावजूद {{applicant_short}} यह विषय पहले नहीं उठा सकता था, क्योंकि {{diligence}}।' },
        BONA_FIDE.hi,
      ],
    },
    prayer: {
      en: ['allow the {{applicant_short}} to amend the {{pleading}} as set out in paragraph 2 above;', 'permit the {{applicant_short}} to file the amended {{pleading}} within such time as this Hon\'ble Court may fix;'],
      hi: ['{{applicant_short}} को कंडिका 2 में वर्णित अनुसार {{pleading}} में संशोधन की अनुमति दी जावे;', 'संशोधित {{pleading}} प्रस्तुत करने हेतु माननीय न्यायालय द्वारा नियत समय दिया जावे;'],
    },
  },

  {
    id: 'impleadment', category: 'pleadings', side: 'either', affidavit: true, langs: ['en'],
    provisions: ['o-1-r-10', 's-151'],
    title: L('Application for impleadment of a party'),
    under: L('Order I Rule 10(2) read with Section 151 of the Code of Civil Procedure, 1908'),
    purpose: L('impleadment of a necessary and proper party'),
    fields: [
      { key: 'person', type: 'textarea', label: L('Person to be added (name and full description)'), placeholder: L('Northgate Builders Pvt Ltd, through its Director, Plot No. 9, ...') },
      { key: 'as_role', type: 'select', label: L('Add as'), default: 'defendant', options: [
        { value: 'defendant', label: L('Defendant'), text: L('a defendant') }, { value: 'plaintiff', label: L('Plaintiff'), text: L('a plaintiff') }] },
      { key: 'why', type: 'textarea', label: L('Why the person is a necessary or proper party'), placeholder: L('the said company has purchased a part of the suit property during the pendency of the suit') },
    ],
    body: { en: [
      PENDING.en,
      'That {{person}} is a necessary and proper party to the {{case_kind}}, because {{why}}.',
      'That the presence of the said person is necessary to enable this Hon\'ble Court effectually and completely to adjudicate upon and settle all the questions involved in the {{case_kind}}.',
      'That no prejudice shall be caused to any party if the said person is added.',
      BONA_FIDE.en,
    ] },
    prayer: { en: ['add {{person}} as {{as_role}} in the above {{case_kind}};', 'permit the {{applicant_short}} to file an amended memo of parties and direct notice to the party so added;'] },
  },

  {
    id: 'legal_heirs', category: 'pleadings', side: 'either', affidavit: true, langs: ['en', 'hi'],
    provisions: ['o-22-r-3', 'o-22-r-4', 'o-22-r-9', 's-151'],
    title: L('Application to bring legal representatives on record', 'विधिक प्रतिनिधियों को अभिलेख पर लाने हेतु आवेदन पत्र'),
    under: L('Order XXII {{rule}} read with Section 151 of the Code of Civil Procedure, 1908', 'आदेश 22 {{rule}} सहपठित धारा 151 सिविल प्रक्रिया संहिता, 1908'),
    purpose: L('bringing on record the legal representatives of the deceased {{deceased}}', 'मृतक {{deceased}} के विधिक प्रतिनिधियों को अभिलेख पर लाए जाने'),
    hint: L('Limitation: 90 days from the death to bring legal representatives on record (Art. 120, Limitation Act, 1963); 60 days from abatement to have it set aside (Art. 121).',
      'परिसीमा: मृत्यु से 90 दिन के भीतर विधिक प्रतिनिधियों को अभिलेख पर लाना (परिसीमा अधिनियम, 1963 अनुच्छेद 120); उपशमन अपास्त कराने हेतु 60 दिन (अनुच्छेद 121)।'),
    fields: [
      { key: 'side', type: 'select', label: L('The party who died is', 'मृत पक्षकार'), default: 'opponent', options: [
        { value: 'own', label: L('On our side', 'हमारी ओर का'), text: L('{{applicant_short}}', '{{applicant_short}}'), vars: { rule: L('Rule 3', 'नियम 3') } },
        { value: 'opponent', label: L('On the other side', 'विपक्ष का'), text: L('{{opponent_short}}', '{{opponent_short}}'), vars: { rule: L('Rule 4', 'नियम 4') } },
      ] },
      { key: 'deceased', type: 'text', label: L('Name of the deceased party', 'मृत पक्षकार का नाम') },
      { key: 'death_date', type: 'date', label: L('Date of death', 'मृत्यु दिनांक') },
      { key: 'heirs', type: 'textarea', label: L('Legal representatives (name, relationship, age, address)', 'विधिक प्रतिनिधि (नाम, संबंध, आयु, पता)'),
        placeholder: L('(i) Anne Wells, widow, aged about 58 years; (ii) Thomas Wells, son, aged about 34 years; both residing at ...', '(1) ..., पत्नी, आयु लगभग 58 वर्ष; (2) ..., पुत्र, आयु लगभग 34 वर्ष; दोनों निवासी ...') },
      { key: 'in_time', type: 'select', label: L('Filed within the limitation period?', 'क्या परिसीमा अवधि के भीतर?'), options: yesNo, default: 'yes' },
    ],
    body: {
      en: [
        PENDING.en,
        'That {{deceased}}, the {{side}} in the above {{case_kind}}, died on {{death_date}}, and the right to sue survives.',
        'That the deceased has left behind the following legal representatives, who are entitled to be brought on record in place of the deceased: {{heirs}}',
        { if: 'in_time=yes', text: 'That this application is filed within the period of limitation.' },
        { if: 'in_time=no', text: 'That this application could not be filed within the period of limitation for the reasons stated in the accompanying application for condonation of delay, and the {{applicant_short}} prays that the abatement, if any, be set aside under Order XXII Rule 9 of the Code.' },
        'That it is necessary in the interest of justice that the said legal representatives be brought on record.',
      ],
      hi: [
        PENDING.hi,
        'यह कि उपरोक्त {{case_kind}} के {{side}} {{deceased}} की मृत्यु दिनांक {{death_date}} को हो गई है तथा वाद का अधिकार शेष है।',
        'यह कि मृतक के निम्नलिखित विधिक प्रतिनिधि हैं, जो मृतक के स्थान पर अभिलेख पर लाए जाने के अधिकारी हैं: {{heirs}}',
        { if: 'in_time=yes', text: 'यह कि यह आवेदन परिसीमा अवधि के भीतर प्रस्तुत किया जा रहा है।' },
        { if: 'in_time=no', text: 'यह कि संलग्न विलंब क्षमा आवेदन में वर्णित कारणों से यह आवेदन परिसीमा अवधि में प्रस्तुत नहीं किया जा सका तथा {{applicant_short}} प्रार्थना करता है कि आदेश 22 नियम 9 के अंतर्गत उपशमन, यदि कोई हो, अपास्त किया जावे।' },
        'यह कि न्यायहित में उक्त विधिक प्रतिनिधियों को अभिलेख पर लाया जाना आवश्यक है।',
      ],
    },
    prayer: {
      en: ['bring on record the legal representatives of the deceased {{deceased}} named in paragraph 3 above;',
        { if: 'in_time=no', text: 'set aside the abatement, if any, and condone the delay in filing this application;' },
        'permit the filing of an amended memo of parties;'],
      hi: ['कंडिका 3 में वर्णित मृतक {{deceased}} के विधिक प्रतिनिधियों को अभिलेख पर लाया जावे;',
        { if: 'in_time=no', text: 'उपशमन, यदि कोई हो, अपास्त कर इस आवेदन में हुआ विलंब क्षमा किया जावे;' },
        'संशोधित पक्षकार सूची प्रस्तुत करने की अनुमति दी जावे;'],
    },
  },

  {
    id: 'setaside_exparte', category: 'default', side: 'defendant', affidavit: true, langs: ['en', 'hi'],
    provisions: ['o-9-r-13', 's-151'],
    title: L('Application to set aside an ex parte decree', 'एकपक्षीय डिक्री अपास्त करने हेतु आवेदन पत्र'),
    under: L('Order IX Rule 13 read with Section 151 of the Code of Civil Procedure, 1908', 'आदेश 9 नियम 13 सहपठित धारा 151 सिविल प्रक्रिया संहिता, 1908'),
    purpose: L('setting aside the ex parte decree dated {{decree_date}}', 'दिनांक {{decree_date}} की एकपक्षीय डिक्री अपास्त किए जाने'),
    hint: L('Limitation: 30 days from the decree or, where the summons was not duly served, from the date of knowledge of the decree (Art. 123, Limitation Act, 1963).',
      'परिसीमा: डिक्री दिनांक से 30 दिन, अथवा जहाँ समन की सम्यक तामील नहीं हुई, डिक्री की जानकारी के दिनांक से (परिसीमा अधिनियम अनुच्छेद 123)।'),
    fields: [
      { key: 'decree_date', type: 'date', label: L('Date of the ex parte decree', 'एकपक्षीय डिक्री का दिनांक') },
      { key: 'ground', type: 'select', label: L('Ground', 'आधार'), default: 'service', options: [
        { value: 'service', label: L('Summons was not duly served', 'समन की सम्यक तामील नहीं हुई'),
          text: L('That the summons was not duly served on the {{applicant_short}}.', 'यह कि {{applicant_short}} पर समन की सम्यक तामील नहीं हुई।') },
        { value: 'cause', label: L('Prevented by sufficient cause', 'पर्याप्त कारण से उपस्थित नहीं हो सका'),
          text: L('That the {{applicant_short}} was prevented by sufficient cause from appearing when the {{case_kind}} was called on for hearing.', 'यह कि {{applicant_short}} पर्याप्त कारणवश सुनवाई के समय उपस्थित नहीं हो सका।') },
      ] },
      { key: 'explanation', type: 'textarea', label: L('Facts in support', 'समर्थन में तथ्य'),
        placeholder: L('the applicant was admitted in hospital from ... to ... (certificate annexed)', 'आवेदक दिनांक ... से ... तक चिकित्सालय में भर्ती था (प्रमाण पत्र संलग्न)') },
      { key: 'knowledge_date', type: 'date', label: L('Date the applicant learnt of the decree', 'डिक्री की जानकारी का दिनांक') },
    ],
    body: {
      en: [
        'That the above {{case_kind}} was decided ex parte against the {{applicant_short}} by this Hon\'ble Court by judgment and decree dated {{decree_date}}.',
        '{{ground}} {{explanation}}',
        'That the {{applicant_short}} came to know of the ex parte decree on {{knowledge_date}}, and this application is filed within the period of limitation.',
        'That the {{applicant_short}} has a good defence on merits and shall suffer grave injustice if the decree is not set aside. The {{applicant_short}} is ready to deposit such costs as this Hon\'ble Court may direct.',
      ],
      hi: [
        'यह कि उपरोक्त {{case_kind}} में माननीय न्यायालय द्वारा दिनांक {{decree_date}} को {{applicant_short}} के विरुद्ध एकपक्षीय निर्णय एवं डिक्री पारित की गई है।',
        '{{ground}} {{explanation}}',
        'यह कि {{applicant_short}} को एकपक्षीय डिक्री की जानकारी दिनांक {{knowledge_date}} को हुई तथा यह आवेदन परिसीमा अवधि में प्रस्तुत है।',
        'यह कि {{applicant_short}} के पास गुण-दोष पर अच्छा प्रतिवाद है तथा डिक्री अपास्त न होने पर उसके साथ गंभीर अन्याय होगा। {{applicant_short}} माननीय न्यायालय द्वारा निर्देशित व्यय जमा करने को तत्पर है।',
      ],
    },
    prayer: {
      en: ['set aside the ex parte judgment and decree dated {{decree_date}};', 'restore the {{case_kind}} to its original number and permit the {{applicant_short}} to contest it on merits;'],
      hi: ['दिनांक {{decree_date}} का एकपक्षीय निर्णय एवं डिक्री अपास्त की जावे;', '{{case_kind}} को मूल क्रमांक पर पुनर्स्थापित कर {{applicant_short}} को गुण-दोष पर प्रतिवाद करने की अनुमति दी जावे;'],
    },
  },

  {
    id: 'restoration', category: 'default', side: 'plaintiff', affidavit: true, langs: ['en'],
    provisions: ['o-9-r-9', 'o-9-r-4', 's-151'],
    title: L('Application for restoration of a suit dismissed for default'),
    under: L('Order IX Rule 9 read with Section 151 of the Code of Civil Procedure, 1908'),
    purpose: L('setting aside the order of dismissal and restoration of the suit'),
    hint: L('Limitation: 30 days from the order of dismissal (Art. 122, Limitation Act, 1963). Under O. IX R. 4 the Court may also restore a suit dismissed under rule 2 or 3.'),
    fields: [
      { key: 'dismissal_date', type: 'date', label: L('Date of the order of dismissal') },
      { key: 'reason', type: 'textarea', label: L('Why the applicant could not appear'), placeholder: L('the counsel for the plaintiff was held up in another court where the matter was taken up out of turn') },
    ],
    body: { en: [
      'That the above suit was dismissed for default by order dated {{dismissal_date}}, as the {{applicant_short}} could not appear when the suit was called on for hearing.',
      'That the non-appearance was neither intentional nor deliberate: {{reason}}.',
      'That the {{applicant_short}} has a good case on merits and shall suffer irreparable loss if the suit is not restored. This application is filed within thirty days of the order of dismissal.',
      BONA_FIDE.en,
    ] },
    prayer: { en: ['set aside the order dated {{dismissal_date}} and restore the suit to its original number;'] },
  },

  {
    id: 'rejection_plaint', category: 'pleadings', side: 'defendant', affidavit: false, langs: ['en'],
    provisions: ['o-7-r-11'],
    title: L('Application for rejection of the plaint'),
    under: L('Order VII Rule 11 read with Section 151 of the Code of Civil Procedure, 1908'),
    purpose: L('rejection of the plaint'),
    hint: L('Decided on the plaint and the documents filed with it; the defence is not looked at. Usually filed by the defendant before the written statement.'),
    fields: [
      { key: 'ground', type: 'select', label: L('Ground under Order VII Rule 11'), default: 'a', options: [
        { value: 'a', label: L('(a) No cause of action'), text: L('clause (a), as it does not disclose a cause of action') },
        { value: 'b', label: L('(b) Relief undervalued'), text: L('clause (b), as the relief claimed is undervalued and the plaintiff has failed to correct the valuation within the time fixed') },
        { value: 'c', label: L('(c) Insufficiently stamped'), text: L('clause (c), as the plaint is written upon paper insufficiently stamped and the requisite stamp-paper has not been supplied within the time fixed') },
        { value: 'd', label: L('(d) Barred by law'), text: L('clause (d), as the suit appears from the statement in the plaint to be barred by law') },
        { value: 'e', label: L('(e) Not filed in duplicate'), text: L('clause (e), as the plaint has not been filed in duplicate') },
        { value: 'f', label: L('(f) Rule 9 not complied with'), text: L('clause (f), as the plaintiff has failed to comply with the provisions of rule 9') },
      ] },
      { key: 'explanation', type: 'textarea', label: L('Explanation'), placeholder: L('the cause of action pleaded arose on ... and the suit filed on ... is barred by Article ... of the Limitation Act, 1963') },
    ],
    body: { en: [
      'That the {{opponent_short}} has filed the above suit, which is fixed for {{next_purpose}} on {{next_date}}.',
      'That the plaint is liable to be rejected under {{ground}} of Order VII Rule 11 of the Code.',
      'That {{explanation}}.',
      'That the question can be decided on a reading of the plaint and the documents filed with it, and the {{applicant_short}} raises it at the threshold so that the parties are not put to an unnecessary trial.',
    ] },
    prayer: { en: ['reject the plaint under Order VII Rule 11 of the Code;', COSTS.en] },
  },

  {
    id: 'local_commission', category: 'hearing', side: 'either', affidavit: true, langs: ['en', 'hi'],
    provisions: ['o-26-r-9', 'o-26-r-10', 's-151'],
    title: L('Application for appointment of a local commissioner', 'स्थानीय कमिश्नर की नियुक्ति हेतु आवेदन पत्र'),
    under: L('Order XXVI Rule 9 read with Section 151 of the Code of Civil Procedure, 1908', 'आदेश 26 नियम 9 सहपठित धारा 151 सिविल प्रक्रिया संहिता, 1908'),
    purpose: L('appointment of a local commissioner for local investigation', 'स्थानीय जाँच हेतु स्थानीय कमिश्नर की नियुक्ति'),
    hint: L('The commissioner\'s report and evidence become part of the record (O. XXVI R. 10). Where the State Government has made rules on who may be appointed, the Court follows them.',
      'कमिश्नर का प्रतिवेदन अभिलेख का भाग होगा (आदेश 26 नियम 10)। राज्य सरकार के नियम हों तो उनके अनुसार नियुक्ति होगी।'),
    fields: [
      { key: 'property', type: 'textarea', label: L('Site / property', 'स्थल / संपत्ति'), default: 'ctx:property' },
      { key: 'purpose', type: 'textarea', label: L('Why a local investigation is needed', 'स्थानीय जाँच क्यों आवश्यक है'),
        placeholder: L('whether the Defendant has raised a construction on the suit property after the filing of the suit', 'क्या वाद प्रस्तुति के पश्चात प्रतिवादी ने वादग्रस्त संपत्ति पर निर्माण किया है') },
      { key: 'points', type: 'textarea', label: L('Points for the commissioner\'s report', 'कमिश्नर के प्रतिवेदन हेतु बिंदु'),
        placeholder: L('(i) the present position of the site; (ii) the extent and age of any new construction; (iii) photographs and a site plan', '(1) स्थल की वर्तमान स्थिति; (2) नए निर्माण का माप एवं अवधि; (3) फोटोग्राफ एवं नक्शा मौका') },
      { key: 'commissioner', type: 'select', label: L('Commissioner', 'कमिश्नर'), default: 'advocate', options: [
        { value: 'advocate', label: L('An advocate', 'एक अधिवक्ता'), text: L('an advocate of this Court', 'इस न्यायालय के किसी अधिवक्ता') },
        { value: 'revenue', label: L('A revenue officer', 'राजस्व अधिकारी'), text: L('a revenue officer of the area', 'क्षेत्र के राजस्व अधिकारी') },
        { value: 'engineer', label: L('A civil engineer', 'सिविल अभियंता'), text: L('a qualified civil engineer', 'किसी योग्य सिविल अभियंता') },
      ] },
    ],
    body: {
      en: [
        PENDING.en,
        'That the dispute between the parties relates to {{property}}.',
        'That a local investigation is requisite and proper for elucidating the matter in dispute, namely {{purpose}}.',
        'That the facts at the site can best be ascertained by a local commissioner, whose report will assist this Hon\'ble Court in deciding the real controversy. The {{applicant_short}} is ready to bear the fee and expenses of the commission as fixed.',
        'That the commissioner may be directed to report on the following points: {{points}}',
      ],
      hi: [
        PENDING.hi,
        'यह कि पक्षकारों के मध्य विवाद {{property}} से संबंधित है।',
        'यह कि विवादित विषय के स्पष्टीकरण हेतु स्थानीय जाँच आवश्यक एवं उचित है, अर्थात {{purpose}}।',
        'यह कि स्थल की वास्तविक स्थिति स्थानीय कमिश्नर द्वारा ही भली-भाँति ज्ञात की जा सकती है, जिसका प्रतिवेदन वास्तविक विवाद के निराकरण में माननीय न्यायालय की सहायता करेगा। {{applicant_short}} कमीशन का निर्धारित शुल्क एवं व्यय वहन करने को तत्पर है।',
        'यह कि कमिश्नर को निम्नलिखित बिंदुओं पर प्रतिवेदन देने का निर्देश दिया जावे: {{points}}',
      ],
    },
    prayer: {
      en: ['appoint {{commissioner}} as local commissioner to inspect the site after notice to the parties and to report on the points in paragraph 5;'],
      hi: ['{{commissioner}} को स्थानीय कमिश्नर नियुक्त कर पक्षकारों को सूचना देकर स्थल निरीक्षण करवाया जावे तथा कंडिका 5 के बिंदुओं पर प्रतिवेदन मँगाया जावे;'],
    },
  },

  {
    id: 'summon_witness', category: 'hearing', side: 'either', affidavit: false, langs: ['en'],
    provisions: ['o-16-r-1', 'o-16-r-2'],
    title: L('Application to summon witnesses'),
    under: L('Order XVI Rule 1 read with Section 151 of the Code of Civil Procedure, 1908'),
    purpose: L('issue of summons to witnesses'),
    hint: L('The party must pay the witnesses\' expenses into Court within the time fixed (O. XVI R. 2). Witnesses not in the list filed earlier need leave of the Court (R. 1(3)).'),
    fields: [
      { key: 'witnesses', type: 'textarea', label: L('Witnesses (name, address, why each is needed)'), placeholder: L('(i) Branch Manager, ... Bank, ... Branch, Raipur — to prove the bank statement of account no. ...') },
      { key: 'documents', type: 'textarea', label: L('Documents they should bring (optional)') },
    ],
    body: { en: [
      'That the above matter is fixed for {{next_purpose}} on {{next_date}}.',
      'That the following witnesses are material for proving the case of the {{applicant_short}} and are not likely to appear without summons: {{witnesses}}',
      { if: 'documents', text: 'That the said witnesses be also directed to produce the following documents: {{documents}}' },
      'That the {{applicant_short}} undertakes to pay into Court the expenses of the witnesses as directed under Order XVI Rule 2 of the Code.',
    ] },
    prayer: { en: ['issue summons to the witnesses named above to appear and give evidence on the date fixed;', { if: 'documents', text: 'direct the said witnesses to produce the documents mentioned above;' }] },
  },

  {
    id: 'recall_witness', category: 'hearing', side: 'either', affidavit: false, langs: ['en'],
    provisions: ['o-18-r-17', 's-151'],
    title: L('Application to recall a witness'),
    under: L('Order XVIII Rule 17 read with Section 151 of the Code of Civil Procedure, 1908'),
    purpose: L('recall of a witness for further examination'),
    fields: [
      { key: 'witness', type: 'text', label: L('Witness'), placeholder: L('PW-1 Claire Whitmore') },
      { key: 'examined_on', type: 'date', label: L('Date the witness was examined') },
      { key: 'points', type: 'textarea', label: L('Points on which the witness is to be examined'), placeholder: L('the receipt dated ... (Exhibit P-4) which was not put to the witness') },
      { key: 'reason', type: 'textarea', label: L('Why they were not covered earlier') },
    ],
    body: { en: [
      'That {{witness}} was examined in the above {{case_kind}} on {{examined_on}}.',
      'That the following material points could not be put to the witness: {{points}}',
      'That {{reason}}.',
      'That the recall is sought only on the limited points above, will not cause prejudice to the {{opponent_short}}, and the {{applicant_short}} is ready to bear the costs.',
    ] },
    prayer: { en: ['recall {{witness}} for further examination on the points mentioned in paragraph 2;'] },
  },

  {
    id: 'extension_time', category: 'hearing', side: 'either', affidavit: true, langs: ['en'],
    provisions: ['s-148', 's-151'],
    title: L('Application for enlargement of time'),
    under: L('Section 148 read with Section 151 of the Code of Civil Procedure, 1908'),
    purpose: L('enlargement of time'),
    hint: L('Under Section 148 the Court may enlarge a period it fixed by not more than thirty days in total, even after it has expired. Time fixed by a statute is not covered.'),
    fields: [
      { key: 'act', type: 'text', label: L('What has to be done'), placeholder: L('deposit the process fee') },
      { key: 'order_date', type: 'date', label: L('Date of the order fixing the time') },
      { key: 'period', type: 'text', label: L('Time originally allowed'), placeholder: L('seven days') },
      { key: 'reason', type: 'textarea', label: L('Why it could not be done in time') },
      { key: 'extend_by', type: 'text', label: L('Extra time sought'), placeholder: L('ten days') },
    ],
    body: { en: [
      'That by order dated {{order_date}}, this Hon\'ble Court allowed the {{applicant_short}} {{period}} to {{act}}.',
      'That the {{applicant_short}} could not do so within that time because {{reason}}.',
      'That the delay is bona fide, and the enlargement sought, {{extend_by}}, is within the limit of thirty days in total under Section 148 of the Code.',
    ] },
    prayer: { en: ['enlarge the time to {{act}} by {{extend_by}};'] },
  },

  {
    id: 'withdraw_liberty', category: 'other', side: 'plaintiff', affidavit: false, langs: ['en'],
    provisions: ['o-23-r-1'],
    title: L('Application to withdraw the suit with liberty to file a fresh suit'),
    under: L('Order XXIII Rule 1(3) of the Code of Civil Procedure, 1908'),
    purpose: L('permission to withdraw the suit with liberty to institute a fresh suit'),
    hint: L('Without this permission, a plaintiff who withdraws is barred from a fresh suit on the same subject-matter (O. XXIII R. 1(4)).'),
    fields: [
      { key: 'ground', type: 'select', label: L('Ground'), default: 'formal', options: [
        { value: 'formal', label: L('Formal defect'), text: L('That the suit must fail by reason of a formal defect, namely') },
        { value: 'other', label: L('Other sufficient grounds'), text: L('That there are sufficient grounds for allowing the {{applicant_short}} to institute a fresh suit, namely') },
      ] },
      { key: 'explanation', type: 'textarea', label: L('Explanation'), placeholder: L('the suit property has been described without its survey number and the boundaries given are incomplete') },
    ],
    body: { en: [
      'That the {{applicant_short}} instituted the above suit, which is fixed for {{next_purpose}} on {{next_date}}.',
      '{{ground}} {{explanation}}.',
      'That the {{applicant_short}} therefore seeks permission to withdraw the suit with liberty to institute a fresh suit in respect of the same subject-matter.',
    ] },
    prayer: { en: ['permit the {{applicant_short}} to withdraw the suit with liberty to institute a fresh suit in respect of the subject-matter of the suit;'] },
  },

  {
    id: 'attachment_before_judgment', category: 'interim', side: 'plaintiff', affidavit: true, langs: ['en'],
    provisions: ['o-38-r-5', 'o-38-r-6'],
    title: L('Application for attachment before judgment'),
    under: L('Order XXXVIII Rule 5 read with Section 151 of the Code of Civil Procedure, 1908'),
    purpose: L('furnishing of security and attachment before judgment'),
    hint: L('Specify the property and its estimated value (O. XXXVIII R. 5(2)). An attachment made without complying with sub-rule (1) is void (R. 5(4)).'),
    fields: [
      { key: 'claim', type: 'text', label: L('Claim in the suit'), placeholder: L('recovery of Rs 18,40,000 with interest') },
      { key: 'conduct', type: 'textarea', label: L('What shows the defendant intends to defeat a decree'), placeholder: L('the Defendant has advertised its only office premises for sale and is winding up its business in Raipur') },
      { key: 'property', type: 'textarea', label: L('Property to be attached, with estimated value'), placeholder: L('office premises at Plot No. 4, Jail Road, Raipur, estimated value Rs 60,00,000') },
    ],
    body: { en: [
      'That the {{applicant_short}} has filed the above suit for {{claim}}, which is pending before this Hon\'ble Court.',
      'That the {{opponent_short}}, with intent to obstruct or delay the execution of any decree that may be passed, is about to dispose of the whole or part of its property, or to remove it from the local limits of the jurisdiction of this Hon\'ble Court: {{conduct}}.',
      'That the property proposed to be attached, with its estimated value, is: {{property}}.',
      'That unless the {{opponent_short}} is directed to furnish security, any decree passed in favour of the {{applicant_short}} is likely to be rendered infructuous.',
    ] },
    prayer: { en: [
      'direct the {{opponent_short}} to furnish security in such sum as may be specified, to produce and place at the disposal of this Hon\'ble Court the property described in paragraph 3, or to appear and show cause why security should not be furnished;',
      'order the conditional attachment of the said property in the meantime;',
    ] },
  },

  {
    id: 'caveat', category: 'other', side: 'either', affidavit: false, langs: ['en'], kind: 'caveat',
    provisions: ['s-148a'],
    title: L('Caveat'),
    under: L('Section 148A of the Code of Civil Procedure, 1908'),
    purpose: L('notice to the caveator before any order is passed'),
    hint: L('Serve notice of the caveat on the expected applicant by speed post with proof of delivery (S. 148A(2)). A caveat lapses after ninety days unless the application is made within that time (S. 148A(5)).'),
    fields: [
      { key: 'expected', type: 'textarea', label: L('Expected application or proceeding'), placeholder: L('a suit for injunction concerning the suit property, with an application for ad-interim injunction') },
    ],
    body: { en: [
      'That the {{opponent_short}} is expected to file {{expected}} before this Hon\'ble Court and to seek an interim order against the Caveator.',
      'That the Caveator claims a right to appear and be heard before any order is passed on such application.',
      'That notice of this caveat has been served on the {{opponent_short}} by speed post with proof of delivery, as required by Section 148A(2) of the Code.',
    ] },
    prayer: { en: ['that no order be passed on any application of the {{opponent_short}} without notice to the Caveator through the counsel named below;'] },
  },

  {
    id: 'general', category: 'other', side: 'either', affidavit: true, langs: ['en', 'hi'], generic: true,
    provisions: ['s-151'],
    title: L('Application under {{provision_cite}}', '{{provision_cite_hi}} के अंतर्गत आवेदन पत्र'),
    under: L('{{provision_under}}', '{{provision_under_hi}}'),
    purpose: L('{{relief_short}}', '{{relief_short}}'),
    fields: [
      { key: 'relief_short', type: 'text', label: L('What the application is for (one line)', 'आवेदन किस हेतु (एक पंक्ति)'), default: 'ctx:provision_title' },
      { key: 'grounds', type: 'textarea', label: L('Facts and grounds', 'तथ्य एवं आधार') },
      { key: 'relief', type: 'textarea', label: L('Order sought', 'चाहा गया आदेश') },
    ],
    body: {
      en: [PENDING.en, 'That {{grounds}}.', 'That the order sought is necessary for the ends of justice and to prevent abuse of the process of the Court.', BONA_FIDE.en],
      hi: [PENDING.hi, 'यह कि {{grounds}}।', 'यह कि चाहा गया आदेश न्याय के उद्देश्यों की पूर्ति एवं न्यायालय की प्रक्रिया के दुरुपयोग को रोकने हेतु आवश्यक है।', BONA_FIDE.hi],
    },
    prayer: { en: ['{{relief}};'], hi: ['{{relief}};'] },
  },
];

// the generic template stays last
export const TEMPLATES = [...CPC_TEMPLATES.filter((t) => !t.generic), ...MORE_TEMPLATES, ...CRIMINAL_TEMPLATES, ...REVENUE_TEMPLATES, ...CPC_TEMPLATES.filter((t) => t.generic)];

/** Which templates draft something under a provision (for search results and the library reader). */
export function templatesFor(provisionId) {
  return TEMPLATES.filter((t) => !t.generic && (t.provisions.includes(provisionId) || (t.actWide && String(provisionId).startsWith(`${t.actWide}:`))))
    .map((t) => ({ id: t.id, title: t.title }));
}
