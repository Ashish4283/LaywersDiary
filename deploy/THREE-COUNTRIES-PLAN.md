# LawSap: three portals, three countries (plan, 2026-12-12)

This plan covers one codebase run as three country portals. Each portal has its own laws, documents, currency, payments
and data location.

| Portal | Address | Data hosted in | Currency | Governing law |
|---|---|---|---|---|
| Chooser + **United States** | lawsap.com | US (new VPS) | USD | US (state to choose) |
| **India** | lawsap.in | Mumbai (current VPS) | INR | India |
| **United Kingdom** | lawsap.online (recommend also lawsap.co.uk) | London (new VPS) | GBP | England and Wales |

lawsap.com shows a country chooser. It remembers the visitor's choice in a cookie and suggests a country from their IP
address, but the visitor always picks. **United States** stays on lawsap.com, **India** goes to lawsap.in, and **United
Kingdom** goes to lawsap.online.
Each portal is a separate deployment with separate databases. No chamber's data ever crosses a border, which is the
simplest answer to UK GDPR transfer rules and to US law firms' confidentiality duties.

This is a technical and compliance plan, not legal advice. Each country's documents need review by a lawyer qualified
there before launch.

---

## Phase 0: make the code country-aware (before the US build)

1. **One setting, `REGION=india|us|uk`**, which drives:
   - currency and price format (₹ / $ / £), and date format (DD/MM/YYYY, or MM/DD/YYYY for the US)
   - the legal document set and the registration declarations
   - the payment method: UPI/bank in India, card through a Merchant of Record in the US and UK
   - the languages offered (Hindi only in India)
   - which modules appear (see the table below)
2. **Time zones.** India has one time zone; the US has six and the UK has daylight saving. Every chamber gets a time zone
   setting, and reminders, hearings and deadlines are stored in UTC and shown in local time. *This is the biggest
   technical change.*
3. **Each person's title on the chamber's team list follows the country:**
   - India: advocate, legal consultant, chamber manager
   - US: attorney, paralegal, legal assistant, firm administrator
   - UK: solicitor, barrister, chartered legal executive, paralegal, practice manager
4. **Moves:**
   - the current production site moves from lawsap.com to lawsap.in
   - lawsap.com becomes the chooser and the US portal
   - the demo becomes country-switchable, or gets one demo per country

### Modules by country
| Module | India | US | UK |
|---|---|---|---|
| Diary, hearings, cases, documents, team, client portal, reminders, export/delete | ✓ | ✓ | ✓ |
| Outsource jobs and accounts | ✓ (24 Indian types) | ✓ US catalogue | ✓ UK catalogue |
| Certified copies (Indian offices), revenue courts, RTI | ✓ | — | — |
| CPC/BNSS library, Indian templates, Hindi | ✓ | — | — |
| Deadline calculator | Limitation Act | FRCP + state rules (later) | CPR (later) |
| Scanner, narrator (speech), spot photos | ✓ | ✓ | ✓ |

**US outsource catalogue:** process server, court reporter/deposition, e-filing service, document retrieval,
records/subpoena, expert witness, private investigator, e-discovery, translation/interpreter, notary/apostille, legal
research, contract attorney, mediator.

**UK outsource catalogue:** process server, enquiry agent/tracing, costs lawyer, agent for hearings, counsel's clerk
booking, expert witness, translation, notary/apostille, Land Registry and Companies House searches, court bundle
preparation, transcription.

---

## Phase 1: United States (lawsap.com)

### Legal documents (new, US versions)
- **Terms of Service (US).** They cover:
  - governing law of a chosen state, and binding arbitration (AAA or JAMS) with a class-action waiver and a 30-day
    opt-out
  - limitation of liability and indemnity
  - consent to ratings, written to fit the Consumer Review Fairness Act: we may never stop a customer giving an honest
    review
  - the same no-refund prepaid model, with auto-renewal disclosure if cards renew automatically
- **Privacy Policy (US).** It covers:
  - CCPA/CPRA (California) and the other state privacy laws (Virginia, Colorado, Texas and others)
  - "do not sell or share" (we don't sell personal data)
  - data retention periods
- **Data Processing Agreement (US):** `dpa-us.html` exists; update it to LawSap and these terms.
- **Optional HIPAA Business Associate Agreement:** `baa.html` exists, for firms handling medical records.
- **Subprocessor list:** the US hosting provider, the email provider and the Merchant of Record.

### Compliance work
- **Attorney ethics (ABA Model Rules and state equivalents):**
  - 1.6 confidentiality and 1.1 technology competence (ABA Formal Opinions 477R and 498)
  - 5.3 supervision of non-lawyer assistants (outsourcing)
  - 7.1–7.3 advertising: profiles and ratings stay truthful, and no paid referral fees per client or lead (Rule 7.2(b)),
    so the marketplace earns only flat subscriptions
- **Reviews:** the FTC rule against fake reviews (2024). Reviews must be genuine and we disclose how they're moderated.
  The Section 230 protection applies.
- **Security breach notification:** notify affected people under all 50 state laws. Keep an incident-response plan.
- **Accessibility:** WCAG 2.1 AA (ADA claims are common against websites).
- **Email:** CAN-SPAM (sender identity, an unsubscribe link on marketing emails).
- **Sanctions:** OFAC screening at registration (the Merchant of Record does this).
- **Sales tax on SaaS:** charged differently by each state; the Merchant of Record collects and pays it.
- **Security expectations:** firms will ask for SOC 2. Start with a written security policy, encryption at rest,
  backups and access logs, and plan SOC 2 Type I once revenue justifies it.

### Build
- a US VPS, with separate databases, uploads and backups
- card payments through the Merchant of Record, with subscription webhooks that extend `paid_until`
- US registration:
  - attorney: bar number and state(s) of admission
  - non-attorney head: firm administrator, with the same "will not hold out as an attorney" declaration as India
- the US outsource catalogue, US terminology and US date format
- the country chooser on lawsap.com
- review by a US attorney, then launch

---

## Phase 2: United Kingdom (lawsap.online)

### Legal documents (new, UK versions)
- **Terms of Service (UK):**
  - law of England and Wales, with the courts of England and Wales, or LCIA/CIArb arbitration
  - limitation of liability within the Unfair Contract Terms Act 1977 reasonableness test
  - no exclusion of liability for death, injury or fraud
- **Privacy Policy (UK GDPR + Data Protection Act 2018):** lawful bases, data subject rights, the right to complain to
  the ICO, and retention periods.
- **Data Processing Agreement (UK):** split the current `dpa-europe.html` into a UK version (Article 28 UK GDPR terms).
- **Cookie notice and consent:** PECR. We use only essential cookies today; keep it that way, or add a consent banner.

### Compliance work
- **UK representative (Article 27 UK GDPR):** required while the company has no UK establishment. Use a paid
  representative service.
- **ICO data protection fee:** register and pay the annual fee.
- **International transfers:** none, as UK data stays on the London server. Any support access from India needs the UK
  IDTA or the Addendum, plus a transfer risk assessment.
- **Professional rules:**
  - SRA Standards and Regulations: confidentiality, and the firm's duty to check that outsourcing doesn't compromise
    its obligations. Supply a security and outsourcing pack for firms' due diligence.
  - BSB rules for barristers, and CILEx rules.
- **Reviews:** Digital Markets, Competition and Consumers Act 2024 (fake reviews and their concealment banned since
  April 2025). Publish a review policy.
- **Online Safety Act 2023:** user reviews are user-generated content, so carry out a short risk assessment and provide
  a reporting route.
- **VAT:** a seller from outside the UK must register for VAT from its first UK sale; the Merchant of Record handles it.
- **Security:** Cyber Essentials certification, which is cheap and expected by UK law firms.
- **Accessibility:** WCAG 2.1 AA (Equality Act 2010).

### Build
- a London VPS, with separate databases
- UK registration:
  - solicitor: SRA number
  - barrister: BSB number
  - practice manager: non-lawyer declaration
- the UK catalogue and terminology, GBP prices with VAT shown
- review by a UK solicitor, then launch

---

## Decisions needed from the owner
1. **Hosting:** separate US and UK servers (recommended; about $10–20/month each), or everything on the Mumbai server.
2. **Payments:** a Merchant of Record (recommended) or Stripe direct. A Merchant of Record (Paddle or Lemon Squeezy)
   is the seller of record and handles US sales tax, UK VAT and card compliance. Stripe direct makes LawSap handle
   those taxes itself.
3. **Prices** in USD and GBP.
4. **UK address:** keep lawsap.online, or also buy lawsap.co.uk, which UK firms trust more.
5. **US governing law state** (Delaware is the usual neutral choice).
6. **Local counsel:** a budget for document review by a US attorney and a UK solicitor.

## Order of work
1. Phase 0: country setting, time zones, moving production to lawsap.in, chooser on lawsap.com
2. Phase 1: the US portal
3. Phase 2: the UK portal

Each phase ends with its own test suite (like `tools/platform-test.mjs`), passing in that country's configuration.
