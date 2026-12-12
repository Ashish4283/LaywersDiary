/*
 * Drafting templates for the United States (lawsap.com) and the United Kingdom (lawsap.online).
 * A template makes a first draft from the case (court, number, parties, client, the lawyer and the firm) and a few answers;
 * the draft then opens in the editor, goes through LawSap's checks and is approved by a lawyer of the firm.
 * Anything not known is left as [______]. These are starting drafts for a qualified lawyer to settle, adapted to the
 * court's own local rules and forms; they are not legal advice and not court-approved forms.
 *
 * Placeholders: {{court}} {{case_no}} {{plaintiff}} {{defendant}} {{client}} {{lawyer}} {{firm}} {{firm_address}}
 * {{firm_email}} {{firm_phone}} {{today}} and each template's own fields. A paragraph may be { if: 'field', text }.
 */
const B = '[______]';
const yes = [{ value: 'no', label: 'No' }, { value: 'yes', label: 'Yes' }];

const US = [
  { id: 'us-engagement', cat: 'Client', title: 'Engagement letter',
    hint: 'Scope and basis of the fee must be communicated, preferably in writing (ABA Model Rule 1.5(b)); contingent fees must be in a writing signed by the client (Rule 1.5(c)). Check your state\'s version of the rules and any required fee-agreement form.',
    fields: [{ key: 'scope', label: 'Scope of the engagement', type: 'textarea', placeholder: 'representing you in the above case in the Superior Court, through trial' },
      { key: 'excluded', label: 'Not included', type: 'text', placeholder: 'appeals, collection of any judgment' },
      { key: 'fee', label: 'Fee arrangement', type: 'textarea', placeholder: 'hourly at $350 for partners and $200 for associates, billed monthly' },
      { key: 'retainer', label: 'Retainer', type: 'text', placeholder: '$5,000, held in our client trust account' }],
    body: ['{{firm}}', '{{firm_address}}', '{{today}}', '', 'PRIVILEGED AND CONFIDENTIAL', '', '{{client}}', B, '', 'Re: Engagement of {{firm}} — {{case_title}}', '',
      'Dear {{client}}:', '',
      'Thank you for choosing {{firm}}. This letter sets out the terms on which we will represent you.', '',
      '1. Scope. We will represent you in {{scope}}. Unless we agree otherwise in writing, our engagement does not include {{excluded}}.', '',
      '2. Fees. Our fees will be {{fee}}. We will also bill costs such as filing fees, service, deposition transcripts and expert fees at cost.', '',
      '3. Retainer. Before we begin, we ask for a retainer of {{retainer}}. We will apply it to our invoices and return any unused balance when the engagement ends.', '',
      '4. Your responsibilities. You agree to give us complete and accurate information, to keep us informed of developments, and to pay our invoices within 30 days.', '',
      '5. No guarantee. We cannot guarantee the outcome of any matter. Any views we express about likely results are our professional judgment only.', '',
      '6. Ending the engagement. You may end our engagement at any time. We may withdraw as permitted by the rules of professional conduct and, where required, with the court\'s permission.', '',
      '7. Conflicts. We have checked for conflicts of interest based on the information you gave us and found none. Please tell us at once of any other party involved.', '',
      'If these terms are acceptable, please sign and return a copy of this letter.', '', 'Sincerely,', '', '{{lawyer}}', '{{firm}}', '',
      'AGREED AND ACCEPTED:', '', '______________________________', '{{client}}          Date: __________'] },
  { id: 'us-demand', cat: 'Letters', title: 'Demand letter',
    hint: 'For consumer debts, the Fair Debt Collection Practices Act and Regulation F may apply to lawyers who regularly collect debts. Keep statements accurate: threats you cannot lawfully carry out are prohibited.',
    fields: [{ key: 'recipient', label: 'To', type: 'text', placeholder: 'the opposing party' }, { key: 'facts', label: 'What happened', type: 'textarea' },
      { key: 'amount', label: 'Amount or action demanded', type: 'text', placeholder: '$12,500' }, { key: 'deadline', label: 'Deadline', type: 'text', placeholder: '14 days from the date of this letter' }],
    body: ['{{firm}}', '{{firm_address}}', '{{today}}', '', 'VIA EMAIL AND CERTIFIED MAIL', '', '{{recipient}}', B, '', 'Re: Demand on behalf of {{client}}', '',
      'Dear {{recipient}}:', '', 'This firm represents {{client}}. Please direct all further communications about this matter to me.', '',
      '{{facts}}', '', 'Demand is hereby made for {{amount}} within {{deadline}}.', '',
      'If we do not receive a satisfactory response by then, our client has authorized us to pursue all available remedies without further notice, which may include filing suit to recover the amount owed together with interest, costs and fees as allowed by law or contract.', '',
      'Nothing in this letter waives any of our client\'s rights or remedies, all of which are expressly reserved.', '', 'Sincerely,', '', '{{lawyer}}', '{{firm}}'] },
  { id: 'us-appearance', cat: 'Court filings', title: 'Notice of appearance',
    hint: 'Many courts require their own form or e-filing event; check the local rules for admission and pro hac vice requirements.',
    fields: [{ key: 'for_party', label: 'Appearing for', type: 'text', default: '{{client}}' }, { key: 'bar_no', label: 'Bar number', type: 'text' }],
    body: ['{{court}}', '', '{{plaintiff}},', '          Plaintiff,', 'v.                                        Case No. {{case_no}}', '{{defendant}},', '          Defendant.', '', 'NOTICE OF APPEARANCE', '',
      'PLEASE TAKE NOTICE that {{lawyer}} of {{firm}} hereby enters an appearance as counsel for {{for_party}} in the above-captioned action, and requests that all notices, pleadings and papers be served on the undersigned.', '',
      'Dated: {{today}}', '', 'Respectfully submitted,', '', '/s/ {{lawyer}}', '{{lawyer}} (Bar No. {{bar_no}})', '{{firm}}', '{{firm_address}}', '{{firm_phone}} | {{firm_email}}', 'Counsel for {{for_party}}'] },
  { id: 'us-extension', cat: 'Court filings', title: 'Motion to extend time',
    hint: 'In federal court, Fed. R. Civ. P. 6(b)(1): before the deadline, for good cause; after it, only on motion and excusable neglect. Many courts require a meet-and-confer statement and a proposed order.',
    fields: [{ key: 'for_party', label: 'Moving party', type: 'text', default: '{{client}}' }, { key: 'what', label: 'Deadline to extend', type: 'text', placeholder: 'to answer or otherwise respond to the Complaint' },
      { key: 'current', label: 'Current deadline', type: 'text' }, { key: 'new_date', label: 'Requested new date', type: 'text' },
      { key: 'reason', label: 'Good cause', type: 'textarea' }, { key: 'opposed', label: 'Position of the other side', type: 'text', placeholder: 'Counsel for Defendant does not oppose this motion' }],
    body: ['{{court}}', '', '{{plaintiff}},', '          Plaintiff,', 'v.                                        Case No. {{case_no}}', '{{defendant}},', '          Defendant.', '', 'MOTION FOR EXTENSION OF TIME', '',
      '{{for_party}} respectfully moves for an extension of time {{what}}, from {{current}} to {{new_date}}, and in support states:', '',
      '1. The current deadline is {{current}}. This motion is filed before that deadline.', '', '2. Good cause exists: {{reason}}', '',
      '3. {{opposed}}.', '', '4. This is the first request for this extension. It is made in good faith and not for delay, and no party will be prejudiced.', '',
      'WHEREFORE, {{for_party}} requests that the Court extend the deadline {{what}} to {{new_date}}.', '', 'Dated: {{today}}', '', 'Respectfully submitted,', '', '/s/ {{lawyer}}', '{{lawyer}}', '{{firm}}', '{{firm_address}}', '{{firm_email}}'] },
  { id: 'us-declaration', cat: 'Court filings', title: 'Declaration under penalty of perjury',
    hint: '28 U.S.C. § 1746 lets an unsworn declaration replace an affidavit in federal matters; state courts have their own statutes (for example Cal. Code Civ. Proc. § 2015.5). Use the declarant\'s own words for the facts.',
    fields: [{ key: 'declarant', label: 'Declarant', type: 'text', default: '{{client}}' }, { key: 'facts', label: 'Facts (one per line)', type: 'textarea' }, { key: 'place', label: 'Place of signing', type: 'text' }],
    body: ['{{court}}', '', '{{plaintiff}},', '          Plaintiff,', 'v.                                        Case No. {{case_no}}', '{{defendant}},', '          Defendant.', '', 'DECLARATION OF {{declarant}}', '',
      'I, {{declarant}}, declare as follows:', '', '1. I am over eighteen years of age. I have personal knowledge of the facts stated below and, if called as a witness, could and would testify competently to them.', '',
      '{{facts_numbered}}', '', 'I declare under penalty of perjury under the laws of the United States of America that the foregoing is true and correct.', '',
      'Executed on {{today}} at {{place}}.', '', '______________________________', '{{declarant}}'] },
  { id: 'us-service', cat: 'Court filings', title: 'Certificate of service',
    fields: [{ key: 'document', label: 'Document served', type: 'text' }, { key: 'served_on', label: 'Served on', type: 'textarea', placeholder: 'Jane Roe, Esq., counsel for Defendant, jroe@example.com' },
      { key: 'method', label: 'Method', type: 'text', placeholder: 'the Court\'s CM/ECF system, which sends notice to all counsel of record' }],
    body: ['{{court}}', '', 'Case No. {{case_no}}', '', 'CERTIFICATE OF SERVICE', '', 'I certify that on {{today}}, I served a true and correct copy of the foregoing {{document}} on the following by {{method}}:', '', '{{served_on}}', '', '/s/ {{lawyer}}', '{{lawyer}}'] },
  { id: 'us-hold', cat: 'Letters', title: 'Litigation hold notice',
    hint: 'The duty to preserve arises when litigation is reasonably anticipated; failure to preserve electronically stored information can lead to sanctions (Fed. R. Civ. P. 37(e)).',
    fields: [{ key: 'recipient', label: 'To', type: 'text' }, { key: 'subject', label: 'The dispute', type: 'textarea' }, { key: 'period', label: 'Period covered', type: 'text', placeholder: 'January 1, 2024 to the present' }],
    body: ['{{firm}}', '{{today}}', '', '{{recipient}}', '', 'Re: Notice to preserve documents and electronically stored information', '',
      'This firm represents {{client}} in connection with {{subject}}. Litigation concerning this matter is pending or reasonably anticipated.', '',
      'You are required to preserve all documents, tangible things and electronically stored information relating to this matter for the period {{period}}, including email, text and instant messages, voicemail, calendars, files on computers, phones and cloud accounts, and paper records.', '',
      'Please suspend any routine deletion or destruction, including automatic email deletion, until further notice. Do not alter, delete or discard any such material.', '',
      'Failure to preserve this material may expose you to sanctions. Please confirm in writing that you have received this notice and taken steps to comply.', '', 'Sincerely,', '', '{{lawyer}}', '{{firm}}'] },
  { id: 'us-settlement', cat: 'Agreements', title: 'Settlement agreement and release',
    hint: 'Check whether the claims need court approval (for example minors, class actions, FLSA claims) and whether the release must address unknown claims under state law (for example Cal. Civ. Code § 1542).',
    fields: [{ key: 'payer', label: 'Paying party', type: 'text', default: '{{defendant}}' }, { key: 'payee', label: 'Receiving party', type: 'text', default: '{{plaintiff}}' },
      { key: 'amount', label: 'Settlement amount', type: 'text' }, { key: 'pay_by', label: 'Payment due by', type: 'text' }, { key: 'state', label: 'Governing law (state)', type: 'text' },
      { key: 'confidential', label: 'Confidential?', type: 'select', options: yes, default: 'yes' }],
    body: ['SETTLEMENT AGREEMENT AND RELEASE', '', 'This Settlement Agreement and Release ("Agreement") is made on {{today}} between {{payee}} and {{payer}} (together, the "Parties"), to resolve {{case_title}}, Case No. {{case_no}}, pending in the {{court}} (the "Action").', '',
      '1. Payment. {{payer}} shall pay {{payee}} the total sum of {{amount}} by {{pay_by}}.', '',
      '2. Release. Upon receipt of the payment, {{payee}} releases {{payer}} from all claims that were or could have been asserted in the Action.', '',
      '3. Dismissal. Within ten days after receipt of the payment, the Parties shall file a stipulation dismissing the Action with prejudice, each Party bearing its own fees and costs.', '',
      '4. No admission. This Agreement is a compromise of disputed claims and is not an admission of liability by any Party.', '',
      { if: 'confidential', text: '5. Confidentiality. The Parties shall keep the terms of this Agreement confidential, except as required by law or to their attorneys, accountants and tax advisers.' }, '',
      '6. Governing law. This Agreement is governed by the laws of the State of {{state}}.', '',
      '7. Entire agreement. This Agreement is the entire agreement of the Parties on its subject and may be changed only in a writing signed by both Parties. It may be signed in counterparts.', '',
      '______________________________          ______________________________', '{{payee}}          Date            {{payer}}          Date'] },
];

const UK = [
  { id: 'uk-client-care', cat: 'Client', title: 'Client care letter',
    hint: 'SRA Code of Conduct for Solicitors 8.6–8.11: give the best possible information about costs, and tell the client in writing of the right to complain to you and then to the Legal Ombudsman, with its contact details and time limits.',
    fields: [{ key: 'scope', label: 'The work we will do', type: 'textarea' }, { key: 'person', label: 'Person with conduct', type: 'text', default: '{{lawyer}}' },
      { key: 'supervisor', label: 'Supervising partner', type: 'text' }, { key: 'costs', label: 'Costs information', type: 'textarea', placeholder: 'our hourly rate is £250 plus VAT; we estimate £3,000 to £4,500 plus VAT and disbursements to the end of the pre-action stage' },
      { key: 'complaints', label: 'Complaints contact', type: 'text' }],
    body: ['{{firm}}', '{{firm_address}}', '{{today}}', '', 'PRIVATE AND CONFIDENTIAL', '', '{{client}}', B, '', 'Our ref: {{case_no}}', '', 'Dear {{client}}', '', 'Thank you for instructing us. This letter and our enclosed terms of business set out how we will act for you.', '',
      'Your matter', '{{scope}}', '', 'Who will act for you', '{{person}} will have day-to-day conduct of your matter, supervised by {{supervisor}}.', '',
      'Costs', '{{costs}}. We will tell you promptly if this estimate changes, and we will not exceed it without telling you first.', '',
      'Complaints', 'If you are unhappy with our service, please contact {{complaints}}. We will acknowledge your complaint and respond in writing within eight weeks. If you remain unhappy, you may complain to the Legal Ombudsman, PO Box 6167, Slough SL1 0EH, www.legalombudsman.org.uk. You must normally do so within six months of our final response and no more than one year from the act or omission, or from when you should reasonably have known of it.', '',
      'You can also raise concerns about our behaviour with the Solicitors Regulation Authority.', '',
      'Please sign and return the enclosed copy of this letter to confirm your instructions.', '', 'Yours sincerely', '', '{{lawyer}}', '{{firm}}'] },
  { id: 'uk-lbc', cat: 'Letters', title: 'Letter before claim',
    hint: 'Practice Direction – Pre-Action Conduct and Protocols, para 6: set out the claim, enough detail for the other side to understand it, and a reasonable time to reply (14 days in a simple case, up to 3 months in a complex one). For a debt claim against an individual, follow the Pre-Action Protocol for Debt Claims and enclose its Information Sheet and Reply Form (30 days to reply).',
    fields: [{ key: 'recipient', label: 'To', type: 'text', default: '{{defendant}}' }, { key: 'facts', label: 'Summary of the facts', type: 'textarea' },
      { key: 'basis', label: 'Basis of the claim', type: 'textarea', placeholder: 'breach of the contract dated 3 March 2025, clause 4' },
      { key: 'remedy', label: 'What our client wants', type: 'text', placeholder: 'payment of £18,400 plus statutory interest' },
      { key: 'days', label: 'Days to respond', type: 'text', default: '14' }, { key: 'debt', label: 'Debt claim against an individual?', type: 'select', options: yes, default: 'no' }],
    body: ['{{firm}}', '{{firm_address}}', '{{today}}', '', '{{recipient}}', B, '', 'Our ref: {{case_no}}', '', 'Dear {{recipient}}', '', 'LETTER BEFORE CLAIM', '',
      'We act for {{client}}. This letter is sent in accordance with the Practice Direction – Pre-Action Conduct and Protocols.', '',
      'The facts', '{{facts}}', '', 'The claim', 'Our client\'s claim is for {{basis}}.', '', 'What our client seeks', '{{remedy}}.', '',
      { if: 'debt', text: 'As this is a debt claim, we enclose the Information Sheet and Reply Form required by the Pre-Action Protocol for Debt Claims. Please complete and return the Reply Form within 30 days of the date of this letter.' },
      'Please respond in writing within {{days}} days of the date of this letter, stating whether the claim is accepted and, if not, the reasons and any documents on which you rely. We also invite you to consider alternative dispute resolution, such as mediation.', '',
      'If we do not receive a satisfactory response, our client may issue proceedings without further notice. The court may take into account a failure to comply with the Practice Direction when deciding costs.', '',
      'Yours faithfully', '', '{{firm}}'] },
  { id: 'uk-witness', cat: 'Court documents', title: 'Witness statement',
    hint: 'CPR Part 32 and Practice Direction 32: heading, the witness\'s own words, numbered paragraphs, exhibits identified, and the statement of truth in the form below (CPR 32.8, PD 22). In the Business and Property Courts, trial witness statements must also comply with PD 57AC and its certificate of compliance.',
    fields: [{ key: 'witness', label: 'Witness', type: 'text', default: '{{client}}' }, { key: 'party', label: 'Statement made for', type: 'text', placeholder: 'Claimant' },
      { key: 'occupation', label: 'Occupation and address', type: 'text' }, { key: 'facts', label: 'Evidence (one paragraph per line)', type: 'textarea' }, { key: 'number', label: 'Statement number', type: 'text', default: '1st' }],
    body: ['On behalf of the: {{party}}', 'Witness: {{witness}}', 'Statement No: {{number}}', 'Exhibits: [______]', 'Date: {{today}}', '', 'IN THE {{court_upper}}', 'Claim No: {{case_no}}', '', 'BETWEEN:', '{{plaintiff}}', 'Claimant', 'and', '{{defendant}}', 'Defendant', '',
      'WITNESS STATEMENT OF {{witness_upper}}', '', 'I, {{witness}}, of {{occupation}}, will say as follows:', '',
      '1. I make this statement in support of the {{party}}\'s case. The facts in this statement are within my own knowledge unless I say otherwise; where they are not, I give the source of my information and belief.', '',
      '{{facts_numbered_from_2}}', '', 'STATEMENT OF TRUTH', '',
      'I believe that the facts stated in this witness statement are true. I understand that proceedings for contempt of court may be brought against anyone who makes, or causes to be made, a false statement in a document verified by a statement of truth without an honest belief in its truth.', '',
      'Signed: ______________________________', 'Name: {{witness}}', 'Date: __________'] },
  { id: 'uk-particulars', cat: 'Court documents', title: 'Particulars of claim',
    hint: 'CPR 16.4 and PD 16: a concise statement of the facts, interest claimed and its basis, and a statement of truth. Statutory interest in the County Court is under s.69 County Courts Act 1984 (8%); in the High Court, s.35A Senior Courts Act 1981.',
    fields: [{ key: 'facts', label: 'Facts (one paragraph per line)', type: 'textarea' }, { key: 'loss', label: 'Loss and damage', type: 'textarea' },
      { key: 'interest', label: 'Interest claimed', type: 'textarea', placeholder: 'interest under section 69 of the County Courts Act 1984 at 8% a year from 1 April 2025' },
      { key: 'relief', label: 'The Claimant claims', type: 'textarea', placeholder: '(1) £18,400; (2) interest as above; (3) costs' }],
    body: ['IN THE {{court_upper}}', 'Claim No: {{case_no}}', '', 'BETWEEN:', '{{plaintiff}}', 'Claimant', 'and', '{{defendant}}', 'Defendant', '', 'PARTICULARS OF CLAIM', '',
      '{{facts_numbered}}', '', 'Loss and damage', '{{loss}}', '', 'Interest', '{{interest}}', '', 'AND THE CLAIMANT CLAIMS:', '{{relief}}', '', 'STATEMENT OF TRUTH', '',
      'The Claimant believes that the facts stated in these Particulars of Claim are true. The Claimant understands that proceedings for contempt of court may be brought against anyone who makes, or causes to be made, a false statement in a document verified by a statement of truth without an honest belief in its truth.', '',
      'I am duly authorised by the Claimant to sign this statement.', '', 'Signed: ______________________________', 'Name: {{lawyer}}, {{firm}}, Claimant\'s solicitors', 'Date: {{today}}'] },
  { id: 'uk-part36', cat: 'Letters', title: 'Part 36 offer',
    hint: 'CPR 36.5: in writing; state that it is made under Part 36; specify a relevant period of not less than 21 days; say whether it relates to the whole claim, part of it or an issue; and whether it takes into account any counterclaim. Mark it "without prejudice save as to costs".',
    fields: [{ key: 'offeror', label: 'Offer made by', type: 'text', default: '{{client}}' }, { key: 'recipient', label: 'To', type: 'text' }, { key: 'terms', label: 'Offer', type: 'textarea', placeholder: 'to accept £12,000 in settlement' },
      { key: 'covers', label: 'Covers', type: 'text', default: 'the whole of the claim' }, { key: 'counterclaim', label: 'Takes into account the counterclaim?', type: 'select', options: yes, default: 'no' },
      { key: 'period', label: 'Relevant period (days, at least 21)', type: 'text', default: '21' }],
    body: ['{{firm}}', '{{today}}', '', '{{recipient}}', '', 'Our ref: {{case_no}}', '', 'WITHOUT PREJUDICE SAVE AS TO COSTS', '', 'Dear Sirs', '', '{{case_title}} — Claim No. {{case_no}}', '', 'PART 36 OFFER', '',
      'This offer is made pursuant to Part 36 of the Civil Procedure Rules and is intended to have the consequences of Part 36.', '',
      '{{offeror}} offers {{terms}}.', '', 'The offer relates to {{covers}}.', '',
      { if: 'counterclaim', text: 'The offer takes into account the counterclaim.' }, { if: '!counterclaim', text: 'The offer does not take into account any counterclaim.' }, '',
      'The relevant period is {{period}} days from the date of service of this letter. If the offer is accepted within that period, the offeree will be entitled to its costs of the proceedings up to the date of acceptance in accordance with CPR 36.13.', '',
      'Yours faithfully', '', '{{firm}}'] },
  { id: 'uk-consent', cat: 'Court documents', title: 'Consent order',
    hint: 'CPR 40.6: the order must be drawn up in agreed terms, expressed as "By Consent" and signed by the legal representative of each party. For terms to stay private, use a Tomlin order with a confidential schedule.',
    fields: [{ key: 'terms', label: 'Terms (one per line)', type: 'textarea', placeholder: 'The Defendant shall pay the Claimant £12,000 by 4pm on 31 January 2027' },
      { key: 'costs', label: 'Costs', type: 'text', default: 'There be no order as to costs' }, { key: 'judge', label: 'Judge', type: 'text', placeholder: 'District Judge [______]' }],
    body: ['IN THE {{court_upper}}', 'Claim No: {{case_no}}', '', 'BETWEEN:', '{{plaintiff}}', 'Claimant', 'and', '{{defendant}}', 'Defendant', '', 'CONSENT ORDER', '',
      'BEFORE {{judge}}', '', 'UPON the parties having agreed the terms of this order', '', 'BY CONSENT IT IS ORDERED THAT:', '', '{{terms_numbered}}', '', '{{costs}}.', '',
      'We consent to an order in the above terms:', '', '______________________________          ______________________________',
      'Solicitors for the Claimant          Solicitors for the Defendant', 'Date:                                          Date:'] },
  { id: 'uk-hold', cat: 'Letters', title: 'Document preservation letter',
    hint: 'Practice Direction 57AD (Business and Property Courts) and PD 31B set out the duty to preserve documents, including electronic documents, once litigation is in contemplation.',
    fields: [{ key: 'recipient', label: 'To', type: 'text' }, { key: 'subject', label: 'The dispute', type: 'textarea' }],
    body: ['{{firm}}', '{{today}}', '', '{{recipient}}', '', 'Our ref: {{case_no}}', '', 'Dear {{recipient}}', '', 'Preservation of documents', '',
      'We act for {{client}} in connection with {{subject}}. Proceedings are in contemplation.', '',
      'You are under a duty to preserve all documents relevant to the issues, including electronic documents such as emails, messages on any platform, voicemail, files on devices and cloud storage, and metadata. Please suspend any document deletion or destruction policy that may affect them.', '',
      'Please confirm within 14 days that you have taken these steps.', '', 'Yours faithfully', '', '{{firm}}'] },
];

export const INTL = { us: US, uk: UK };

const DATE = { us: { month: 'long', day: 'numeric', year: 'numeric' }, uk: { day: 'numeric', month: 'long', year: 'numeric' } };
/** the template list for the browser (without the body text) */
export const intlList = (region) => (INTL[region] || []).map(({ body, ...t }) => t);

/** a first draft from a template, the case and the answers: plain lines */
export function buildIntl(region, id, ctx, answers = {}) {
  const t = (INTL[region] || []).find((x) => x.id === id);
  if (!t) return null;
  const locale = region === 'uk' ? 'en-GB' : 'en-US';
  const base = {
    court: ctx.court, case_no: ctx.case_no, plaintiff: ctx.petitioner, defendant: ctx.respondent, client: ctx.client_name || ctx.petitioner,
    lawyer: ctx.lawyer_name, firm: ctx.firm, firm_address: ctx.firm_address, firm_email: ctx.firm_email, firm_phone: ctx.firm_phone,
    today: new Intl.DateTimeFormat(locale, { ...DATE[region], timeZone: ctx.tz }).format(new Date()),
    case_title: [ctx.petitioner, ctx.respondent].filter(Boolean).join(' v. '),
  };
  const fill = (s, vals) => String(s).replace(/\{\{(\w+)\}\}/g, (m, k) => { const v = vals[k]; return v === undefined || v === null || String(v).trim() === '' ? B : String(v); });
  const vals = { ...base };
  for (const f of t.fields) {
    const given = answers[f.key];
    vals[f.key] = given !== undefined && String(given).trim() !== '' ? String(given).slice(0, 6000) : f.default ? fill(f.default, base) : '';
  }
  const numbered = (txt, from = 1) => String(txt || '').split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l, i) => `${i + from}. ${l.replace(/^\d+[.)]\s*/, '')}`).join('\n\n') || `${from}. ${B}`;
  vals.facts_numbered = numbered(vals.facts, vals.facts !== undefined && t.id === 'us-declaration' ? 2 : 1);
  vals.facts_numbered_from_2 = numbered(vals.facts, 2);
  vals.terms_numbered = numbered(vals.terms);
  vals.court_upper = String(vals.court || B).toUpperCase();
  vals.witness_upper = String(vals.witness || B).toUpperCase();
  const lines = [];
  for (const p of t.body) {
    if (p && typeof p === 'object') {
      const neg = p.if.startsWith('!'), key = p.if.replace(/^!/, '');
      const on = vals[key] === 'yes';
      if (on !== neg) lines.push(fill(p.text, vals));
      continue;
    }
    lines.push(fill(p, vals));
  }
  return { title: `${t.title} — ${ctx.case_no}`, text: lines.join('\n').replace(/\n{3,}/g, '\n\n') };
}
