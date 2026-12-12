/* Law by subject, for each country: the statutes that govern each kind of matter, their key provisions and where the
 * official text is. It is given to the AI when it drafts or checks a draft (only the subjects the matter touches), shown on
 * the Drafts page, and used by the draft check to flag laws that have been replaced.
 *
 * Keep entries to provisions that are settled and well known; anything that turns on a date or local rule says so.
 * Lawyers must still read the current text: amendments, state/local variations and commencement dates change. */

const IC = (q) => `https://www.indiacode.nic.in/search?query=${encodeURIComponent(q)}`;
const LG = (path) => `https://www.legislation.gov.uk/${path}`;
const USC = (t, s) => `https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title${t}-section${s}`;

export const LAWMAP = {
  india: [
    { id: 'corporate', name: 'Companies and corporate', words: /\b(compan(y|ies)|director|shareholder|share|nclt|oppression|mismanagement|board|aoa|moa|articles of association|memorandum of association|roc|winding up|llp|insolvency|ibc|resolution professional|corporate debtor|cirp)\b/i,
      acts: [
        { name: 'The Companies Act, 2013', cite: 'Act 18 of 2013', url: IC('Companies Act, 2013'), key: ['s. 2 definitions', 's. 7 incorporation', 's. 8 not-for-profit (Section 8) companies', 's. 164 disqualification of directors', 's. 166 duties of directors', 's. 185–186 loans and investments', 's. 188 related party transactions', 'ss. 241–242 oppression and mismanagement (NCLT)', 's. 244 who may apply', 's. 271 winding up by the Tribunal', 's. 447 punishment for fraud'] },
        { name: 'The Limited Liability Partnership Act, 2008', cite: 'Act 6 of 2009', url: IC('Limited Liability Partnership Act'), key: ['s. 11 incorporation document', 's. 23 LLP agreement (First Schedule applies where silent)', 's. 26–27 partners as agents', 's. 64 winding up'] },
        { name: 'The Insolvency and Bankruptcy Code, 2016', cite: 'Act 31 of 2016', url: IC('Insolvency and Bankruptcy Code'), key: ['s. 4 default threshold (₹1 crore by notification)', 's. 7 financial creditor application', 's. 8 demand notice by operational creditor', 's. 9 operational creditor application', 's. 10 corporate applicant', 's. 14 moratorium', 's. 29A ineligible resolution applicants', 's. 61 appeal to NCLAT', 's. 238A limitation applies'] },
        { name: 'The Securities and Exchange Board of India Act, 1992', cite: 'Act 15 of 1992', url: IC('Securities and Exchange Board of India Act'), key: ['s. 11 powers of SEBI', 's. 15T appeal to SAT'] },
      ],
      replaced: [{ re: /companies act,?\s*1956/i, by: 'the Companies Act, 2013 (most provisions in force since 2013–14)' }] },
    { id: 'partnership', name: 'Partnership firms', words: /\b(partner(ship)?|firm|dissolution|registrar of firms)\b/i,
      acts: [
        { name: 'The Indian Partnership Act, 1932', cite: 'Act 9 of 1932', url: IC('Indian Partnership Act'), key: ['s. 4 definition of partnership', 's. 13 mutual rights and duties', 's. 18–19 partner as agent, implied authority', 's. 25 liability for acts of the firm', 's. 39–43 dissolution', 's. 44 dissolution by the court', 's. 48 settlement of accounts', 's. 58 application for registration', 's. 69 bar on suits by an unregistered firm'] },
      ] },
    { id: 'registration', name: 'Registration, stamps and property documents', words: /\b(registration|registered|sub-?registrar|stamp|sale deed|conveyance|gift deed|lease deed|mortgage|power of attorney|agreement to sell|title|mutation|property|immovable)\b/i,
      acts: [
        { name: 'The Registration Act, 1908', cite: 'Act 16 of 1908', url: IC('Registration Act, 1908'), key: ['s. 17 documents that must be registered', 's. 18 optional registration', 's. 23 time for presenting (four months)', 's. 32 who presents', 's. 34 enquiry before registration', 's. 47 operation from execution', 's. 49 effect of non-registration'] },
        { name: 'The Indian Stamp Act, 1899', cite: 'Act 2 of 1899', url: IC('Indian Stamp Act'), key: ['s. 33 impounding', 's. 35 unstamped instruments inadmissible', 's. 40 collector\'s power'], note: 'Most states have their own Stamp Act and rates: use the state Act and schedule.' },
        { name: 'The Transfer of Property Act, 1882', cite: 'Act 4 of 1882', url: IC('Transfer of Property Act'), key: ['s. 53A part performance', 's. 54 sale', 's. 58 mortgages', 's. 105–107 leases', 's. 106 notice to quit', 's. 122–123 gift'] },
        { name: 'The Real Estate (Regulation and Development) Act, 2016', cite: 'Act 16 of 2016', url: IC('Real Estate (Regulation and Development) Act'), key: ['s. 3 registration of projects', 's. 18 refund and compensation', 's. 31 complaint', 's. 43 appeal to the Appellate Tribunal'] },
      ] },
    { id: 'contract', name: 'Contracts, commercial disputes and arbitration', words: /\b(contract|agreement|breach|damages|indemnity|guarantee|arbitrat(ion|or)|commercial|invoice|supply|goods|vendor|non-?compete|mediation)\b/i,
      acts: [
        { name: 'The Indian Contract Act, 1872', cite: 'Act 9 of 1872', url: IC('Indian Contract Act'), key: ['s. 10 valid contracts', 's. 23 unlawful object', 's. 27 restraint of trade void', 's. 28 restraint of legal proceedings', 's. 73 compensation for breach', 's. 74 penalty and liquidated damages', 's. 124–125 indemnity', 's. 126–128 guarantee'] },
        { name: 'The Sale of Goods Act, 1930', cite: 'Act 3 of 1930', url: IC('Sale of Goods Act'), key: ['s. 16 implied conditions', 's. 55 suit for price', 's. 57 damages for non-delivery'] },
        { name: 'The Arbitration and Conciliation Act, 1996', cite: 'Act 26 of 1996', url: IC('Arbitration and Conciliation Act'), key: ['s. 7 arbitration agreement', 's. 8 reference by a judicial authority', 's. 9 interim measures by the court', 's. 11 appointment of arbitrators', 's. 17 interim measures by the tribunal', 's. 21 commencement', 's. 29A time limit for the award', 's. 34 setting aside (three months + 30 days)', 's. 36 enforcement', 's. 37 appeals'] },
        { name: 'The Commercial Courts Act, 2015', cite: 'Act 4 of 2016', url: IC('Commercial Courts Act'), key: ['s. 2(1)(c) commercial dispute', 's. 12 specified value', 's. 12A pre-institution mediation', 's. 13 appeals'] },
        { name: 'The Specific Relief Act, 1963', cite: 'Act 47 of 1963', url: IC('Specific Relief Act'), key: ['s. 10 specific performance', 's. 14 contracts not specifically enforceable', 's. 34 declaration', 'ss. 36–42 injunctions'] },
        { name: 'The Negotiable Instruments Act, 1881', cite: 'Act 26 of 1881', url: IC('Negotiable Instruments Act'), key: ['s. 138 dishonour of cheque', 's. 141 offences by companies', 's. 142 cognizance (complaint within one month of the cause of action)', 's. 143A interim compensation', 's. 148 deposit in appeal'] },
      ],
      replaced: [{ re: /arbitration act,?\s*1940/i, by: 'the Arbitration and Conciliation Act, 1996' }] },
    { id: 'societies', name: 'Societies, trusts, NGOs and charities', words: /\b(societ(y|ies)|trust(ee)?s?|ngo|charit(y|able)|non-?profit|section 8|fcra|foreign contribution|12a|12ab|80g|wakf|waqf|religious endowment)\b/i,
      acts: [
        { name: 'The Societies Registration Act, 1860', cite: 'Act 21 of 1860', url: IC('Societies Registration Act'), key: ['s. 1 formation', 's. 2 memorandum of association', 's. 6 suits by and against societies', 's. 12 alteration of purposes', 's. 13 dissolution', 's. 20 societies that may register'], note: 'Many states have their own Societies Registration Act or amendments (e.g. Chhattisgarh Society Registrikaran Adhiniyam, 1973): use the state law where it applies.' },
        { name: 'The Indian Trusts Act, 1882', cite: 'Act 2 of 1882', url: IC('Indian Trusts Act'), key: ['s. 3 definitions', 's. 5 trust of immovable property needs a registered instrument', 's. 6 creation of trust', 's. 11 trustee to fulfil the purpose', 's. 46–47 trustee may not renounce or delegate'], note: 'Covers private trusts. Public charitable trusts fall under state law (e.g. Maharashtra Public Trusts Act, 1950; M.P. Public Trusts Act, 1951, as applied in Chhattisgarh) and section 92 CPC.' },
        { name: 'The Foreign Contribution (Regulation) Act, 2010', cite: 'Act 42 of 2010', url: IC('Foreign Contribution (Regulation) Act'), key: ['s. 7 no transfer to another person', 's. 11 registration or prior permission', 's. 12 grant of certificate', 's. 17 FCRA account at SBI New Delhi Main Branch', 's. 12A Aadhaar of office bearers'] },
        { name: 'The Companies Act, 2013 — section 8', cite: 'Act 18 of 2013', url: IC('Companies Act, 2013'), key: ['s. 8 licence for charitable companies'] },
        { name: 'The Income-tax Act, 2025', cite: '', url: IC('Income-tax Act, 2025'), key: ['registration and approval of charitable and religious institutions (formerly ss. 12A/12AB and 80G of the 1961 Act)'], note: 'Replaced the Income-tax Act, 1961 from 1 April 2026; earlier assessment years stay under the 1961 Act. Check the new section numbers.' },
      ] },
    { id: 'labour', name: 'Labour and employment', words: /\b(labou?r|employ(ee|er|ment)|workm[ae]n|worker|wages?|salary|gratuity|bonus|provident fund|epf|esi|retrenchment|termination|dismissal|industrial dispute|trade union|factory|posh|sexual harassment|standing orders|contract labour)\b/i,
      acts: [
        { name: 'The Industrial Relations Code, 2020', cite: 'Act 35 of 2020', url: IC('Industrial Relations Code'), key: ['standing orders', 'notice of change', 'lay-off, retrenchment and closure', 'grievance redressal committee', 'industrial tribunals'] },
        { name: 'The Code on Wages, 2019', cite: 'Act 29 of 2019', url: IC('Code on Wages'), key: ['minimum wages', 'payment of wages and deductions', 'bonus', 'equal remuneration'] },
        { name: 'The Code on Social Security, 2020', cite: 'Act 36 of 2020', url: IC('Code on Social Security'), key: ['provident fund', 'employees\' state insurance', 'gratuity', 'maternity benefit', 'employees\' compensation', 'gig and platform workers'] },
        { name: 'The Occupational Safety, Health and Working Conditions Code, 2020', cite: 'Act 37 of 2020', url: IC('Occupational Safety, Health and Working Conditions Code'), key: ['registration of establishments', 'factories', 'contract labour', 'working hours and leave'] },
        { name: 'The Sexual Harassment of Women at Workplace (Prevention, Prohibition and Redressal) Act, 2013', cite: 'Act 14 of 2013', url: IC('Sexual Harassment of Women at Workplace'), key: ['s. 4 Internal Committee', 's. 9 complaint within three months (extendable by three)', 's. 11 inquiry', 's. 13 report and action', 's. 18 appeal'] },
      ],
      note: 'The four Labour Codes came into force on 21 November 2025 and replaced 29 earlier laws. For events before that date, or where the Codes\' rules are not yet notified in the state, check the transitional provisions.',
      replaced: [
        { re: /industrial disputes act/i, by: 'the Industrial Relations Code, 2020 (from 21 November 2025)' },
        { re: /payment of gratuity act/i, by: 'the Code on Social Security, 2020 (from 21 November 2025)' },
        { re: /(minimum wages|payment of wages|payment of bonus|equal remuneration) act/i, by: 'the Code on Wages, 2019 (from 21 November 2025)' },
        { re: /factories act/i, by: 'the Occupational Safety, Health and Working Conditions Code, 2020 (from 21 November 2025)' },
        { re: /contract labour \(regulation and abolition\) act/i, by: 'the Occupational Safety, Health and Working Conditions Code, 2020 (from 21 November 2025)' },
        { re: /employees'? provident funds and miscellaneous provisions act|employees'? state insurance act|maternity benefit act|employees'? compensation act/i, by: 'the Code on Social Security, 2020 (from 21 November 2025)' },
        { re: /trade unions act|industrial employment \(standing orders\) act/i, by: 'the Industrial Relations Code, 2020 (from 21 November 2025)' },
      ] },
    { id: 'family', name: 'Family, succession and guardianship', words: /\b(marriage|divorce|husband|wife|maintenance|custody|guardian|adoption|succession|will|probate|heir|inheritance|domestic violence|dowry|alimony|letters of administration)\b/i,
      acts: [
        { name: 'The Hindu Marriage Act, 1955', cite: 'Act 25 of 1955', url: IC('Hindu Marriage Act'), key: ['s. 9 restitution of conjugal rights', 's. 13 divorce', 's. 13B divorce by mutual consent', 's. 24 maintenance pendente lite', 's. 25 permanent alimony', 's. 26 custody'] },
        { name: 'The Special Marriage Act, 1954', cite: 'Act 43 of 1954', url: IC('Special Marriage Act'), key: ['s. 5 notice of intended marriage', 's. 27 divorce', 's. 28 mutual consent'] },
        { name: 'The Hindu Succession Act, 1956', cite: 'Act 30 of 1956', url: IC('Hindu Succession Act'), key: ['s. 6 coparcenary property (daughters as coparceners)', 's. 8 male intestate', 's. 14 female\'s property absolute', 's. 15–16 female intestate'] },
        { name: 'The Indian Succession Act, 1925', cite: 'Act 39 of 1925', url: IC('Indian Succession Act'), key: ['s. 63 execution of wills', 's. 213 probate needed (where applicable)', 's. 276 petition for probate', 's. 372 succession certificate'] },
        { name: 'The Hindu Adoptions and Maintenance Act, 1956', cite: 'Act 78 of 1956', url: IC('Hindu Adoptions and Maintenance Act'), key: ['s. 18 maintenance of wife', 's. 20 children and aged parents'] },
        { name: 'The Guardians and Wards Act, 1890', cite: 'Act 8 of 1890', url: IC('Guardians and Wards Act'), key: ['s. 7 order appointing guardian', 's. 17 welfare of the minor', 's. 25 custody'] },
        { name: 'The Protection of Women from Domestic Violence Act, 2005', cite: 'Act 43 of 2005', url: IC('Protection of Women from Domestic Violence Act'), key: ['s. 12 application to Magistrate', 's. 17 right to reside', 's. 18 protection orders', 's. 19 residence orders', 's. 20 monetary relief', 's. 23 interim orders'] },
        { name: 'The Bharatiya Nagarik Suraksha Sanhita, 2023 — maintenance', cite: 'Act 46 of 2023', url: IC('Bharatiya Nagarik Suraksha Sanhita'), key: ['s. 144 maintenance of wives, children and parents (formerly s. 125 CrPC)'] },
        { name: 'The Family Courts Act, 1984', cite: 'Act 66 of 1984', url: IC('Family Courts Act'), key: ['s. 7 jurisdiction', 's. 19 appeal'] },
      ] },
    { id: 'consumer', name: 'Consumer protection', words: /\b(consumer|deficiency in service|unfair trade practice|defective goods|district commission|ncdrc)\b/i,
      acts: [
        { name: 'The Consumer Protection Act, 2019', cite: 'Act 35 of 2019', url: IC('Consumer Protection Act, 2019'), key: ['s. 2(7) consumer', 's. 2(11) deficiency', 's. 2(47) unfair trade practice', 's. 34 District Commission jurisdiction', 's. 35 complaint', 's. 38 procedure', 's. 41 appeal', 's. 69 limitation (two years)'], note: 'Pecuniary limits are set by rules (currently District up to ₹50 lakh, State up to ₹2 crore): check the latest notification.' },
      ],
      replaced: [{ re: /consumer protection act,?\s*1986/i, by: 'the Consumer Protection Act, 2019 (from 20 July 2020)' }] },
    { id: 'ip-tech', name: 'Intellectual property, technology and data', words: /\b(trade ?mark|copyright|patent|design|passing off|infring|software|website|data|privacy|cyber|information technology|intermediary|online)\b/i,
      acts: [
        { name: 'The Trade Marks Act, 1999', cite: 'Act 47 of 1999', url: IC('Trade Marks Act'), key: ['s. 9 absolute grounds', 's. 11 relative grounds', 's. 29 infringement', 's. 134 suit in the District Court where the plaintiff carries on business', 's. 135 reliefs'] },
        { name: 'The Copyright Act, 1957', cite: 'Act 14 of 1957', url: IC('Copyright Act'), key: ['s. 14 meaning of copyright', 's. 17 first owner', 's. 51 infringement', 's. 52 fair dealing', 's. 62 jurisdiction'] },
        { name: 'The Patents Act, 1970', cite: 'Act 39 of 1970', url: IC('Patents Act'), key: ['s. 3 not inventions', 's. 48 rights of patentees', 's. 104 suit in a court not below a District Court', 's. 108 reliefs'] },
        { name: 'The Information Technology Act, 2000', cite: 'Act 21 of 2000', url: IC('Information Technology Act'), key: ['s. 43 damage to computer systems', 's. 66 computer-related offences', 's. 66C identity theft', 's. 66D cheating by personation', 's. 79 intermediary safe harbour'] },
        { name: 'The Digital Personal Data Protection Act, 2023', cite: 'Act 22 of 2023', url: IC('Digital Personal Data Protection Act'), key: ['s. 4–7 grounds for processing', 's. 8 duties of data fiduciaries', 's. 11–14 rights of data principals'], note: 'Being brought into force in phases under the 2025 Rules: check which provisions apply on the date in question.' },
      ] },
    { id: 'public', name: 'Writs, RTI and public law', words: /\b(writ|article 226|article 32|mandamus|certiorari|rti|right to information|public authority|government|state of)\b/i,
      acts: [
        { name: 'The Constitution of India', cite: '', url: IC('Constitution of India'), key: ['Art. 14 equality', 'Art. 19 freedoms', 'Art. 21 life and personal liberty', 'Art. 32 writs in the Supreme Court', 'Art. 226 writs in the High Court', 'Art. 227 superintendence', 'Art. 300A right to property'] },
        { name: 'The Right to Information Act, 2005', cite: 'Act 22 of 2005', url: IC('Right to Information Act'), key: ['s. 6 request', 's. 7 disposal within 30 days', 's. 8 exemptions', 's. 19 first and second appeals', 's. 20 penalties'] },
      ] },
    { id: 'tax', name: 'Tax and GST', words: /\b(gst|income[- ]tax|tax|assessment|notice under section|show cause|itc|input tax)\b/i,
      acts: [
        { name: 'The Central Goods and Services Tax Act, 2017', cite: 'Act 12 of 2017', url: IC('Central Goods and Services Tax Act'), key: ['s. 16 input tax credit', 's. 73 demand (non-fraud)', 's. 74 demand (fraud)', 's. 107 appeal to the Appellate Authority', 's. 112 appeal to the Tribunal'] },
        { name: 'The Income-tax Act, 2025', cite: '', url: IC('Income-tax Act, 2025'), key: ['assessment, appeals and penalties under the new numbering'], note: 'In force from 1 April 2026 (replacing the Income-tax Act, 1961); earlier years stay under the 1961 Act.' },
      ],
      replaced: [{ re: /income[- ]tax act,?\s*1961/i, by: 'the Income-tax Act, 2025 for tax years from 1 April 2026 (the 1961 Act still governs earlier years)' }] },
  ],

  uk: [
    { id: 'corporate', name: 'Companies and insolvency', words: /\b(compan(y|ies)|director|shareholder|share|unfair prejudice|derivative claim|articles|board|winding up|insolvency|administration|liquidat(ion|or)|statutory demand)\b/i,
      acts: [
        { name: 'Companies Act 2006', cite: '2006 c. 46', url: LG('ukpga/2006/46/contents'), key: ['s. 33 effect of the constitution', 's. 168 removal of a director by ordinary resolution', 'ss. 171–177 general duties of directors (s. 172 promote the success of the company)', 'ss. 260–264 derivative claims', 's. 994 unfair prejudice petition', 's. 996 orders the court may make'] },
        { name: 'Insolvency Act 1986', cite: '1986 c. 45', url: LG('ukpga/1986/45/contents'), key: ['s. 122(1)(g) just and equitable winding up', 's. 123 inability to pay debts (statutory demand, £750 minimum)', 's. 213 fraudulent trading', 's. 214 wrongful trading', 's. 238 transactions at an undervalue', 's. 239 preferences', 'Sch. B1 administration'] },
        { name: 'Company Directors Disqualification Act 1986', cite: '1986 c. 46', url: LG('ukpga/1986/46/contents'), key: ['s. 6 unfit directors of insolvent companies', 's. 15A compensation orders'] },
      ],
      replaced: [{ re: /companies act 1985/i, by: 'the Companies Act 2006 (fully in force since October 2009)' }] },
    { id: 'partnership', name: 'Partnerships and LLPs', words: /\b(partner(ship)?|firm|llp|limited liability partnership|dissolution)\b/i,
      acts: [
        { name: 'Partnership Act 1890', cite: '1890 c. 39', url: LG('ukpga/Vict/53-54/39/contents'), key: ['s. 1 definition', 's. 5 partner as agent of the firm', 's. 9 liability of partners', 's. 24 default rules on management and shares', 's. 26 partnership at will', 's. 32 dissolution by expiry or notice', 's. 35 dissolution by the court', 's. 44 distribution on final settlement'] },
        { name: 'Limited Liability Partnerships Act 2000', cite: '2000 c. 12', url: LG('ukpga/2000/12/contents'), key: ['s. 1 LLPs are bodies corporate', 's. 4 members', 's. 6 members as agents'], note: 'Default rules between members are in reg. 7–8 of the LLP Regulations 2001 (SI 2001/1090).' },
        { name: 'Limited Partnerships Act 1907', cite: '1907 c. 24', url: LG('ukpga/Edw7/7/24/contents'), key: ['s. 4 constitution', 's. 6 limited partner not to take part in management'] },
      ] },
    { id: 'property', name: 'Land, conveyancing and leases', words: /\b(land|property|conveyanc|deed|lease|landlord|tenant|tenancy|possession|mortgage|registered title|easement|covenant|eviction)\b/i,
      acts: [
        { name: 'Law of Property Act 1925', cite: '1925 c. 20', url: LG('ukpga/Geo5/15-16/20/contents'), key: ['s. 1 legal estates', 's. 52 conveyances by deed', 's. 53 dispositions in writing', 's. 101 mortgagee\'s power of sale', 's. 146 relief against forfeiture'] },
        { name: 'Law of Property (Miscellaneous Provisions) Act 1989', cite: '1989 c. 34', url: LG('ukpga/1989/34/contents'), key: ['s. 1 deeds and their execution', 's. 2 contracts for land must be in writing, signed by both'] },
        { name: 'Land Registration Act 2002', cite: '2002 c. 9', url: LG('ukpga/2002/9/contents'), key: ['s. 4 when registration is compulsory', 's. 27 dispositions required to be registered', 'Sch. 3 overriding interests', 'Sch. 6 adverse possession'] },
        { name: 'Landlord and Tenant Act 1954, Part II', cite: '1954 c. 56', url: LG('ukpga/Eliz2/2-3/56/contents'), key: ['s. 24 continuation of business tenancies', 's. 25 landlord\'s notice', 's. 26 tenant\'s request', 's. 30(1) grounds of opposition', 's. 38A contracting out'] },
        { name: 'Housing Act 1988', cite: '1988 c. 50', url: LG('ukpga/1988/50/contents'), key: ['s. 8 notice of proceedings for possession', 'Sch. 2 grounds for possession'], note: 'The Renters\' Rights Act 2025 abolishes assured shorthold tenancies and "no-fault" section 21 possession in England and changes the grounds: check what is in force on the date in question.' },
      ] },
    { id: 'contract', name: 'Contracts, sale of goods and arbitration', words: /\b(contract|agreement|breach|damages|misrepresentation|goods|supply|services|invoice|late payment|unfair terms|arbitrat(ion|or))\b/i,
      acts: [
        { name: 'Consumer Rights Act 2015', cite: '2015 c. 15', url: LG('ukpga/2015/15/contents'), key: ['ss. 9–17 goods: satisfactory quality, fitness, description', 'ss. 19–24 remedies for goods', 'ss. 49–57 services', 'Part 2 unfair terms (s. 62 fairness test)'] },
        { name: 'Sale of Goods Act 1979', cite: '1979 c. 54', url: LG('ukpga/1979/54/contents'), key: ['s. 12 title', 's. 13 description', 's. 14 quality and fitness', 's. 49 action for the price', 's. 51 damages for non-delivery'], note: 'Governs business-to-business sales; consumer sales are under the Consumer Rights Act 2015.' },
        { name: 'Unfair Contract Terms Act 1977', cite: '1977 c. 50', url: LG('ukpga/1977/50/contents'), key: ['s. 2 negligence liability', 's. 3 standard terms', 's. 11 reasonableness test'] },
        { name: 'Misrepresentation Act 1967', cite: '1967 c. 7', url: LG('ukpga/1967/7/contents'), key: ['s. 2(1) damages for negligent misrepresentation', 's. 2(2) damages in lieu of rescission', 's. 3 exclusion clauses'] },
        { name: 'Late Payment of Commercial Debts (Interest) Act 1998', cite: '1998 c. 20', url: LG('ukpga/1998/20/contents'), key: ['s. 1 statutory interest (8% over base rate)', 's. 5A fixed compensation'] },
        { name: 'Arbitration Act 1996', cite: '1996 c. 23', url: LG('ukpga/1996/23/contents'), key: ['s. 9 stay of legal proceedings', 's. 30 jurisdiction', 's. 44 court powers in support', 's. 67 challenge: jurisdiction', 's. 68 challenge: serious irregularity', 's. 69 appeal on a point of law', 's. 70(3) 28 days to challenge'], note: 'Amended by the Arbitration Act 2025 (law of the arbitration agreement, s. 67 challenges, summary disposal): check commencement.' },
        { name: 'Limitation Act 1980', cite: '1980 c. 58', url: LG('ukpga/1980/58/contents'), key: ['s. 2 tort: six years', 's. 5 simple contract: six years', 's. 8 deed: twelve years', 's. 11 personal injury: three years', 's. 14A latent damage', 's. 15 recovery of land: twelve years', 's. 32 fraud, concealment, mistake'] },
      ] },
    { id: 'charities', name: 'Charities, trusts and not-for-profits', words: /\b(charit(y|ies|able)|trust(ee)?s?|cio|community interest company|cic|not-?for-?profit|foundation|endowment)\b/i,
      acts: [
        { name: 'Charities Act 2011', cite: '2011 c. 25', url: LG('ukpga/2011/25/contents'), key: ['s. 2–3 charitable purposes and public benefit', 's. 30 registration (income over £5,000)', 'Part 11 charitable incorporated organisations', 'ss. 177–178 who is a trustee, disqualification', 's. 191 Charity Commission consent for land disposals (ss. 117–121)'] },
        { name: 'Trustee Act 2000', cite: '2000 c. 29', url: LG('ukpga/2000/29/contents'), key: ['s. 1 statutory duty of care', 's. 3 general power of investment', 's. 11 delegation to agents', 's. 31 expenses'] },
        { name: 'Trustee Act 1925', cite: '1925 c. 19', url: LG('ukpga/Geo5/15-16/19/contents'), key: ['s. 31 maintenance', 's. 32 advancement', 's. 36 appointment of new trustees', 's. 61 relief for honest and reasonable trustees'] },
        { name: 'Companies (Audit, Investigations and Community Enterprise) Act 2004', cite: '2004 c. 27', url: LG('ukpga/2004/27/contents'), key: ['Part 2 community interest companies', 's. 35 community interest test', 's. 30 asset lock (via regulations)'] },
      ],
      replaced: [{ re: /charities act 1993/i, by: 'the Charities Act 2011 (consolidated from 14 March 2012)' }] },
    { id: 'employment', name: 'Employment', words: /\b(employ(ee|er|ment)|worker|dismissal|redundancy|tribunal|discriminat|harass|whistleblow|wages|holiday pay|tupe|acas|settlement agreement)\b/i,
      acts: [
        { name: 'Employment Rights Act 1996', cite: '1996 c. 18', url: LG('ukpga/1996/18/contents'), key: ['s. 1 written statement of particulars', 's. 13 unauthorised deductions', 's. 43B protected disclosures', 's. 94 right not to be unfairly dismissed', 's. 98 fairness of dismissal', 's. 103A whistleblowing dismissal', 's. 108 qualifying period', 's. 111 three months less a day to claim', 's. 135 redundancy pay'], note: 'The Employment Rights Act 2025 (Employment Rights Bill) changes the unfair dismissal qualifying period, fire-and-rehire, sick pay and other rights in phases: check what is in force.' },
        { name: 'Equality Act 2010', cite: '2010 c. 15', url: LG('ukpga/2010/15/contents'), key: ['s. 4 protected characteristics', 's. 13 direct discrimination', 's. 15 discrimination arising from disability', 's. 19 indirect discrimination', 's. 20 reasonable adjustments', 's. 26 harassment', 's. 27 victimisation', 's. 123 time limit (three months)', 's. 136 burden of proof'] },
        { name: 'Employment Tribunals Act 1996', cite: '1996 c. 17', url: LG('ukpga/1996/17/contents'), key: ['s. 18A ACAS early conciliation before a claim'] },
        { name: 'Transfer of Undertakings (Protection of Employment) Regulations 2006', cite: 'SI 2006/246', url: LG('uksi/2006/246/contents'), key: ['reg. 3 relevant transfers', 'reg. 4 effect on contracts', 'reg. 7 dismissal because of transfer', 'reg. 13 information and consultation'] },
        { name: 'Working Time Regulations 1998', cite: 'SI 1998/1833', url: LG('uksi/1998/1833/contents'), key: ['reg. 4 48-hour week', 'regs. 13–13A annual leave', 'reg. 30 remedies'] },
        { name: 'National Minimum Wage Act 1998', cite: '1998 c. 39', url: LG('ukpga/1998/39/contents'), key: ['s. 1 entitlement', 's. 17 arrears'] },
      ] },
    { id: 'family', name: 'Family, children and succession', words: /\b(divorce|marriage|civil partnership|financial remedy|children|child arrangements|custody|contact|domestic abuse|non-molestation|will|probate|estate|inheritance|intestac)\b/i,
      acts: [
        { name: 'Matrimonial Causes Act 1973', cite: '1973 c. 18', url: LG('ukpga/1973/18/contents'), key: ['s. 1 divorce on irretrievable breakdown (statement)', 's. 23–24 financial orders', 's. 25 matters the court considers', 's. 25A clean break'] },
        { name: 'Divorce, Dissolution and Separation Act 2020', cite: '2020 c. 11', url: LG('ukpga/2020/11/contents'), key: ['no-fault divorce from 6 April 2022', '20 weeks to conditional order', '6 weeks to final order'] },
        { name: 'Children Act 1989', cite: '1989 c. 41', url: LG('ukpga/1989/41/contents'), key: ['s. 1 welfare principle and checklist', 's. 8 child arrangements, prohibited steps, specific issue orders', 's. 31 care and supervision orders'] },
        { name: 'Family Law Act 1996, Part IV', cite: '1996 c. 27', url: LG('ukpga/1996/27/contents'), key: ['s. 33 occupation orders', 's. 42 non-molestation orders', 's. 42A breach is an offence'] },
        { name: 'Inheritance (Provision for Family and Dependants) Act 1975', cite: '1975 c. 63', url: LG('ukpga/1975/63/contents'), key: ['s. 1 who may apply', 's. 2 orders', 's. 3 matters considered', 's. 4 six months from the grant'] },
        { name: 'Wills Act 1837', cite: '1837 c. 26', url: LG('ukpga/Will4and1Vict/7/26/contents'), key: ['s. 9 signing and witnessing', 's. 15 gifts to witnesses void', 's. 18 revocation by marriage'] },
      ] },
    { id: 'data-ip', name: 'Data protection and intellectual property', words: /\b(data|privacy|gdpr|subject access|copyright|trade ?mark|passing off|patent|design|confidential)\b/i,
      acts: [
        { name: 'UK GDPR and Data Protection Act 2018', cite: '2018 c. 12', url: LG('ukpga/2018/12/contents'), key: ['UK GDPR Art. 5 principles', 'Art. 6 lawful bases', 'Art. 15 right of access', 'Art. 82 compensation', 'DPA 2018 s. 167–168 compliance orders and compensation'], note: 'Amended by the Data (Use and Access) Act 2025 in stages: check commencement.' },
        { name: 'Copyright, Designs and Patents Act 1988', cite: '1988 c. 48', url: LG('ukpga/1988/48/contents'), key: ['s. 1 copyright works', 's. 16 acts restricted', 's. 29–30 fair dealing', 's. 96–97 remedies'] },
        { name: 'Trade Marks Act 1994', cite: '1994 c. 26', url: LG('ukpga/1994/26/contents'), key: ['s. 3 absolute grounds', 's. 5 relative grounds', 's. 10 infringement', 's. 21 unjustified threats'] },
      ] },
    { id: 'procedure', name: 'Civil procedure (England and Wales)', words: /\b(claim|particulars|defence|disclosure|witness statement|summary judgment|part 36|costs|pre-action|letter before claim|cpr)\b/i,
      acts: [
        { name: 'Civil Procedure Rules 1998', cite: 'SI 1998/3132', url: 'https://www.justice.gov.uk/courts/procedure-rules/civil', key: ['Part 7 claim form', 'Part 16 statements of case', 'Part 22 statements of truth', 'Part 24 summary judgment', 'Part 31 disclosure (PD 57AD in the Business and Property Courts)', 'Part 32 witness statements (PD 57AC)', 'Part 36 offers', 'Part 44 costs', 'Practice Direction – Pre-Action Conduct'] },
      ] },
  ],

  us: [
    { id: 'corporate', name: 'Corporations and securities', words: /\b(corporat(ion|e)|director|officer|shareholder|stockholder|board|bylaws|merger|fiduciary|derivative|securities|delaware)\b/i,
      acts: [
        { name: 'Delaware General Corporation Law', cite: '8 Del. C. ch. 1', url: 'https://delcode.delaware.gov/title8/c001/', key: ['§ 102(b)(7) exculpation of directors and officers', '§ 141 board of directors', '§ 144 interested-director transactions', '§ 211 meetings', '§ 220 books and records', '§ 251 mergers', '§ 262 appraisal'], note: 'Corporate law is state law: use the law of the state of incorporation (many states follow the Model Business Corporation Act).' },
        { name: 'Securities Act of 1933', cite: '15 U.S.C. § 77a et seq.', url: USC(15, '77a'), key: ['§ 5 registration', '§ 4(a)(2) private placements', '§ 11 registration-statement liability', '§ 12 seller liability'] },
        { name: 'Securities Exchange Act of 1934', cite: '15 U.S.C. § 78a et seq.', url: USC(15, '78a'), key: ['§ 10(b) and Rule 10b-5 fraud', '§ 13(d) beneficial ownership', '§ 16(b) short-swing profits'] },
      ] },
    { id: 'partnership', name: 'Partnerships and LLCs', words: /\b(partner(ship)?|llc|limited liability company|operating agreement|member|dissociation|dissolution)\b/i,
      acts: [
        { name: 'Revised Uniform Partnership Act (1997)', cite: 'as enacted in the state', url: 'https://www.uniformlaws.org/committees/community-home?CommunityKey=52456941-7883-47a5-91b6-d2f086d0bb44', key: ['§ 202 formation', '§ 301 partner as agent', '§ 306 joint and several liability', '§ 401 partners\' rights and duties', '§ 404 fiduciary duties', '§ 601 dissociation', '§ 801 dissolution'], note: 'Adopted in most states with variations: cite the state statute.' },
        { name: 'Delaware Limited Liability Company Act', cite: '6 Del. C. ch. 18', url: 'https://delcode.delaware.gov/title6/c018/', key: ['§ 18-101 definitions', '§ 18-1101 freedom of contract, waiver of duties', '§ 18-305 member access to records', '§ 18-802 judicial dissolution'], note: 'Use the LLC act of the state of formation.' },
      ] },
    { id: 'nonprofit', name: 'Nonprofits, charities and trusts', words: /\b(non-?profit|charit(y|able)|501\(c\)|tax-?exempt|foundation|trust(ee)?s?|donor|endowment)\b/i,
      acts: [
        { name: 'Internal Revenue Code § 501(c)(3)', cite: '26 U.S.C. § 501(c)(3)', url: USC(26, '501'), key: ['§ 501(c)(3) exempt purposes, private inurement, political campaign ban', '§ 508 notice (Form 1023 / 1023-EZ)', '§ 509 private foundations vs public charities', '§ 4958 excess benefit transactions', '§ 170 deductibility of contributions'] },
        { name: 'Uniform Trust Code', cite: 'as enacted in the state', url: 'https://www.uniformlaws.org/committees/community-home?CommunityKey=193ff839-7955-4846-8f3c-ce74ac23938d', key: ['§ 105 default and mandatory rules', '§ 402 creation', '§ 405 charitable trusts', '§ 411–412 modification and termination', '§ 801–817 duties of trustees'], note: 'Adopted in most states; nonprofit corporations are formed under each state\'s nonprofit corporation act.' },
      ] },
    { id: 'employment', name: 'Employment', words: /\b(employ(ee|er|ment)|wage|overtime|discriminat|harass|retaliat|eeoc|title vii|ada|fmla|flsa|termination|severance|non-?compete|union)\b/i,
      acts: [
        { name: 'Title VII of the Civil Rights Act of 1964', cite: '42 U.S.C. § 2000e et seq.', url: USC(42, '2000e'), key: ['§ 2000e-2 unlawful practices', '§ 2000e-3 retaliation', '§ 2000e-5(e) EEOC charge within 180 days (300 in deferral states)', '§ 2000e-5(f)(1) suit within 90 days of right-to-sue notice'] },
        { name: 'Americans with Disabilities Act', cite: '42 U.S.C. § 12101 et seq.', url: USC(42, '12101'), key: ['§ 12102 disability', '§ 12112 discrimination, reasonable accommodation'] },
        { name: 'Age Discrimination in Employment Act', cite: '29 U.S.C. § 621 et seq.', url: USC(29, '621'), key: ['§ 623 prohibited practices (40 and over)', '§ 626(f) OWBPA waiver requirements (21/45 days, 7-day revocation)'] },
        { name: 'Fair Labor Standards Act', cite: '29 U.S.C. § 201 et seq.', url: USC(29, '201'), key: ['§ 206 minimum wage', '§ 207 overtime', '§ 213 exemptions', '§ 216(b) collective actions and liquidated damages', '§ 255 two years (three if willful)'] },
        { name: 'Family and Medical Leave Act', cite: '29 U.S.C. § 2601 et seq.', url: USC(29, '2601'), key: ['§ 2612 12 weeks of leave', '§ 2615 interference and retaliation', '§ 2617 enforcement'] },
        { name: 'National Labor Relations Act', cite: '29 U.S.C. § 151 et seq.', url: USC(29, '151'), key: ['§ 157 concerted activity', '§ 158 unfair labor practices'] },
      ],
      note: 'State law often adds more protection (wage-payment, leave, non-compete limits): check the state.' },
    { id: 'contract', name: 'Contracts, sale of goods and arbitration', words: /\b(contract|agreement|breach|damages|goods|sale|supply|invoice|warranty|ucc|arbitrat(ion|or)|guarantee|indemn)\b/i,
      acts: [
        { name: 'Uniform Commercial Code, Article 2 (sales)', cite: 'as enacted in the state', url: 'https://www.law.cornell.edu/ucc/2', key: ['§ 2-201 statute of frauds ($500)', '§ 2-207 battle of the forms', '§ 2-313 to 2-315 warranties', '§ 2-601 perfect tender', '§ 2-711 to 2-715 buyer\'s remedies', '§ 2-725 four-year limitation'] },
        { name: 'Uniform Commercial Code, Article 9 (secured transactions)', cite: 'as enacted in the state', url: 'https://www.law.cornell.edu/ucc/9', key: ['§ 9-203 attachment', '§ 9-310 perfection by filing', '§ 9-609 repossession', '§ 9-610 disposition'] },
        { name: 'Federal Arbitration Act', cite: '9 U.S.C. §§ 1–16', url: USC(9, '1'), key: ['§ 2 arbitration agreements enforceable', '§ 3 stay', '§ 4 motion to compel', '§ 10 vacatur', '§ 12 three months to move to vacate'] },
      ] },
    { id: 'procedure', name: 'Federal courts and procedure', words: /\b(complaint|motion|jurisdiction|diversity|federal question|removal|venue|discovery|summary judgment|deposition|subpoena|frcp|evidence)\b/i,
      acts: [
        { name: 'Judicial Code', cite: '28 U.S.C.', url: USC(28, '1331'), key: ['§ 1331 federal question', '§ 1332 diversity (over $75,000)', '§ 1367 supplemental jurisdiction', '§ 1391 venue', '§ 1404 transfer', '§ 1441 removal', '§ 1446 30 days to remove', '§ 1746 unsworn declarations'] },
        { name: 'Federal Rules of Civil Procedure', cite: 'Fed. R. Civ. P.', url: 'https://www.uscourts.gov/rules-policies/current-rules-practice-procedure/federal-rules-civil-procedure', key: ['Rule 4 service (90 days)', 'Rule 8 pleading', 'Rule 11 signatures and sanctions', 'Rule 12(b) defenses', 'Rule 15 amendment', 'Rule 26 disclosure and discovery', 'Rule 37 sanctions and ESI', 'Rule 56 summary judgment', 'Rule 65 injunctions'] },
        { name: 'Federal Rules of Evidence', cite: 'Fed. R. Evid.', url: 'https://www.uscourts.gov/rules-policies/current-rules-practice-procedure/federal-rules-evidence', key: ['Rules 401–403 relevance', 'Rule 502 privilege waiver', 'Rules 801–807 hearsay', 'Rule 901 authentication'] },
      ],
      note: 'State courts use their own rules of procedure and evidence, and each court has local rules.' },
    { id: 'bankruptcy', name: 'Bankruptcy and debt collection', words: /\b(bankrupt|chapter (7|11|13)|automatic stay|creditor|debt collect|fdcpa|discharge)\b/i,
      acts: [
        { name: 'Bankruptcy Code', cite: '11 U.S.C.', url: USC(11, '101'), key: ['§ 362 automatic stay', '§ 523 exceptions to discharge', '§ 547 preferences', '§ 548 fraudulent transfers', 'ch. 7 liquidation', 'ch. 11 reorganization (subchapter V for small business)', 'ch. 13 individual repayment'] },
        { name: 'Fair Debt Collection Practices Act', cite: '15 U.S.C. § 1692 et seq.', url: USC(15, '1692'), key: ['§ 1692g validation notice', '§ 1692e false or misleading representations', '§ 1692k damages (one year to sue)'] },
      ] },
    { id: 'ip', name: 'Intellectual property and trade secrets', words: /\b(trade ?mark|copyright|patent|infring|trade secret|lanham|dmca|cease and desist)\b/i,
      acts: [
        { name: 'Lanham Act', cite: '15 U.S.C. § 1051 et seq.', url: USC(15, '1051'), key: ['§ 1114 infringement of registered marks', '§ 1125(a) false designation and unfair competition', '§ 1125(c) dilution', '§ 1117 remedies'] },
        { name: 'Copyright Act', cite: '17 U.S.C.', url: USC(17, '101'), key: ['§ 106 exclusive rights', '§ 107 fair use', '§ 411 registration before suit', '§ 504 damages', '§ 512 DMCA safe harbor and notices', '§ 507(b) three years'] },
        { name: 'Defend Trade Secrets Act', cite: '18 U.S.C. § 1836', url: USC(18, '1836'), key: ['§ 1836(b) civil action', '§ 1836(d) three years', '§ 1833(b) whistleblower immunity notice'] },
      ] },
    { id: 'family', name: 'Family and estates', words: /\b(divorce|custody|child support|alimony|marriage|prenup|will|estate|probate|guardianship)\b/i,
      acts: [
        { name: 'Uniform Child Custody Jurisdiction and Enforcement Act', cite: 'as enacted in the state', url: 'https://www.uniformlaws.org/committees/community-home?CommunityKey=4cc1b0be-d6c5-4bc2-b157-16b0baf2c56d', key: ['§ 201 home-state jurisdiction', '§ 202 exclusive continuing jurisdiction'] },
        { name: 'Uniform Interstate Family Support Act', cite: 'as enacted in the state', url: 'https://www.uniformlaws.org/committees/community-home?CommunityKey=71d40358-8ec0-49ed-a516-93fc025801fb', key: ['continuing exclusive jurisdiction over support orders'] },
      ],
      note: 'Divorce, property division, wills and probate are governed by the law of the state.' },
  ],
};

const REGION_KEY = (region) => (region === 'uk' ? 'uk' : region === 'us' ? 'us' : 'india');

/** The subjects a piece of text touches, best first. */
export function subjectsFor(region, text, max = 3) {
  const t = String(text || '');
  return LAWMAP[REGION_KEY(region)].map((s) => {
    const re = new RegExp(s.words.source, 'gi');
    return { s, n: (t.match(re) || []).length };
  }).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, max).map((x) => x.s);
}

/** A compact block for an AI prompt: the statutes and provisions of the subjects the matter touches. */
export function promptBlock(region, text) {
  const subs = subjectsFor(region, text);
  if (!subs.length) return '';
  const lines = subs.map((s) => `${s.name}:\n${s.acts.map((a) => `- ${a.name}${a.cite ? ` (${a.cite})` : ''}: ${a.key.join('; ')}${a.note ? `. Note: ${a.note}` : ''}`).join('\n')}${s.note ? `\n  Note: ${s.note}` : ''}`);
  return `LAW THAT MAY APPLY (LawSap's subject guide, not the full text; verify the current version before relying on it):\n${lines.join('\n')}`;
}

/** Replaced laws named in a draft. */
export function staleLaw(region, text) {
  const out = [];
  for (const s of LAWMAP[REGION_KEY(region)]) {
    for (const r of s.replaced || []) {
      const m = String(text || '').match(r.re);
      if (m) out.push({ quote: m[0], by: r.by });
    }
  }
  return out;
}

/** For the Drafts page. */
export const lawMapFor = (region) => LAWMAP[REGION_KEY(region)].map(({ words, replaced, ...s }) => s);
