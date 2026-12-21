# TA-REVIEW.md — Tamil copy review for FinancePro

Place this file at `docs/TA-REVIEW.md` in the repo.
Every Tamil string below is a **draft**. A native Tamil speaker (ideally someone who knows loan and finance wording) must review it before release.
Nothing in this file is legal advice or approved company wording.

---

## 1. How this file works

**For the reviewer (human)**
1. Read section 2 (style rules) and section 3 (glossary) first. Change the glossary before changing individual strings, so one decision fixes many strings.
2. Edit only the **TA (draft)** column and the **Status** column. Write a short reason in **Reviewer note** when you change something.
3. Status values: `draft` (not reviewed) · `changed` (reviewer edited, agent must sync) · `approved` · `reject-claim` (the sentence makes a claim the business must confirm or remove).
4. Fill in the sign-off block in section 9 when a section is finished.

**For the coding agent**
1. Every new Tamil string added to `src/i18n/translations.js` must also be listed in section 5, 6 or 7 with its key, English text, Tamil text, screen, and status `draft`.
2. Never set a status to `approved` yourself.
3. When the reviewer sets a row to `changed`, copy that Tamil text into `translations.js` and set the row to `approved` only after the reviewer confirms.
4. Add `scripts/check-ta-review.mjs`: it lists every string that is not `approved` and every key present in only one language. Run it before each release. It prints a report and **does not fail the build** (a missing review must not block a hotfix), but the release notes must include its output.
5. Use `{name}` style placeholders (the existing `trFormat` replaces `{name}`). Do not change placeholder names in Tamil text.
6. Rows marked `CLAIM-CHECK` must not ship until the business confirms the claim is true.

---

## 2. Tamil UI style rules (proposed — reviewer to confirm)

| # | Rule | Example |
|---|---|---|
| 1 | Written standard Tamil, not spoken or slang Tamil. No Tanglish in the app UI. | உள்நுழை, not "லாகின் பண்ணு" |
| 2 | Messages and instructions use the polite form (`-வும்`, `-ங்கள்`). Short buttons may use the short imperative. Decide once and keep it consistent. | Message: "மீண்டும் முயற்சிக்கவும்". Button: "உள்நுழை" |
| 3 | Address the user with `நீங்கள்` / `உங்கள்`, never `நீ` / `உன்`. | உங்கள் கடன் |
| 4 | Keep widely used English finance acronyms in Latin letters: EMI, KYC, UPI, OTP, PDF, CSV, SMS. Do not transliterate them. | அடுத்த EMI |
| 5 | Numbers stay in Latin digits with Indian grouping. Currency symbol `₹` before the number. Dates come from the shared date formatter. | ₹1,25,000 |
| 6 | Brand and product names stay in English: FinancePro, WhatsApp, Atriowings Technologies. Suffixes attach with a hyphen when needed. | WhatsApp-இல் பகிர் |
| 7 | One English term = one Tamil term across the whole app (glossary in section 3 is the source of truth). | "Outstanding" is always the same word |
| 8 | Do not translate word by word. Prefer the phrase a borrower in Tamil Nadu would actually read on a bank or NBFC app. | "Positive amount" → "0-ஐ விட அதிகமான தொகை" |
| 9 | Remember sandhi (வல்லினம் மிகுதல்): "இந்தப் பகுதியைப் பார்க்க", not "இந்த பகுதியை பார்க்க". Reviewer to check all strings. | |
| 10 | Tamil text is about 20–40 % longer than English. Every string must fit at 360 px width without clipping. Use line-height ≥ 1.6. | |
| 11 | No exclamation marks in errors. Say what happened and what to do next. | "சேவையகத்தை அடைய முடியவில்லை. மீண்டும் முயற்சிக்கவும்." |
| 12 | Money-related warnings, charges and legal wording must be plain and exact. Do not add marketing words. | |

---

## 3. Glossary (decide these first)

`Status` = `draft` until the reviewer confirms. `Used today` shows what the app currently uses.

| English | Proposed Tamil | Used today in app | Alternatives / note | Status |
|---|---|---|---|---|
| Loan | கடன் | கடன் | | draft |
| Borrower | கடன் பெறுபவர் | வாடிக்கையாளர் (in KPI) | App uses "customer" for borrower in most places. Keep `வாடிக்கையாளர்` for customer-facing UI, decide for staff UI | draft |
| Customer | வாடிக்கையாளர் | வாடிக்கையாளர் | | draft |
| Co-borrower | இணைக் கடன் பெறுபவர் | — | | draft |
| Guarantor | உத்தரவாததாரர் | — | | draft |
| Nominee | வாரிசுதாரர் | — | "நியமனதாரர்" is also used. Reviewer picks one | draft |
| Principal | அசல் / அசல் தொகை | அசல் | | draft |
| Interest | வட்டி | வட்டி | | draft |
| Interest rate | வட்டி விகிதம் | — | | draft |
| Tenure | கடன் காலம் | — | "தவணைக் காலம்" is an alternative | draft |
| EMI | EMI (keep) | EMI | Explain once on customer screens: "மாதத் தவணை (EMI)" | draft |
| Instalment | தவணை | தவணை | | draft |
| Payment | பணம் செலுத்துதல் | வசூல் / தவணை (mixed) | See Part A item 6. The app mixes `வசூல்`, `தவணை`, `பதிவு` for payment | draft |
| Collection (staff side) | வசூல் | வசூல் | Staff term. Do not show to customers as "payment" | draft |
| Outstanding balance | மீதமுள்ள தொகை | நிலுவை | `நிலுவை` is also used for overdue. Needs one decision (Part A item 9) | draft |
| Overdue | தவணை தவறியது / தாமதம் | தவணைத் தவறிய தொகை, நிலுவை | | draft |
| Due date | செலுத்த வேண்டிய தேதி | — | | draft |
| Next EMI | அடுத்த EMI | — | | draft |
| Disbursement | கடன் வழங்கல் | — | | draft |
| Sanction | அனுமதி / ஒப்புதல் | — | Reviewer picks one | draft |
| Maturity date | கடன் முடியும் தேதி | — | | draft |
| Repayment schedule | தவணை அட்டவணை | — | | draft |
| Amortisation schedule | திருப்பிச் செலுத்தும் அட்டவணை | — | | draft |
| Statement | கணக்கு அறிக்கை | — | | draft |
| Receipt | ரசீது | ரசீது | | draft |
| Processing fee | செயலாக்கக் கட்டணம் | — | | draft |
| Late fee / penalty | தாமதக் கட்டணம் | — | | draft |
| Bounce charge | காசோலை/பற்று திரும்பல் கட்டணம் | — | Needs finance reviewer: cheque bounce vs failed auto-debit | draft |
| Foreclosure | முன்கூட்டியே கடனை முடித்தல் | — | | draft |
| Part payment | பகுதி செலுத்துதல் | — | | draft |
| Prepayment | முன்கூட்டியே செலுத்துதல் | — | Do not use `முன்பணம்` (that means advance deposit) | draft |
| Promise to pay | செலுத்த உறுதியளித்த தேதி | — | | draft |
| Reminder | நினைவூட்டல் | நினைவூட்டல் | | draft |
| Branch | கிளை | கிளை | | draft |
| Agent (collection) | முகவர் | — | | draft |
| Officer | அதிகாரி | அதிகாரி | | draft |
| Staff | பணியாளர் | பணியாளர் | | draft |
| Role | பணிப்பொறுப்பு / பங்கு | பங்கு (see Part A item 10) | `பங்கு` also means "share". Reviewer to decide | draft |
| Support | ஆதரவு / உதவி | ஆதரவு | For customer UI `உதவி` may read friendlier | draft |
| Grievance | குறைதீர்ப்பு / புகார் | — | | draft |
| Grievance officer | குறைதீர்ப்பு அதிகாரி | — | | draft |
| Privacy policy | தனியுரிமைக் கொள்கை | — | | draft |
| Terms of use | பயன்பாட்டு விதிமுறைகள் | — | | draft |
| Fair practice | நியாயமான நடைமுறை | — | | draft |
| Sign in | உள்நுழை | உள்நுழை | | draft |
| Sign out | வெளியேறு | வெளியேறு | | draft |
| Password | கடவுச்சொல் | கடவுச்சொல் | | draft |
| Forgot password | கடவுச்சொல்லை மறந்துவிட்டீர்களா? | — | | draft |
| Reset | மீட்டமை | மீட்டமை | | draft |
| Portal | போர்ட்டல் | போர்டல் **and** போர்ட்டல் | Pick one spelling (Part A item 4) | draft |
| Mobile number | மொபைல் எண் | மொபைல் எண் | App also uses `தொலைபேசி எண்` for phone. Pick one for customer login | draft |
| Dashboard / Home | முகப்பு | முகப்பு | | draft |
| Retry | மீண்டும் முயற்சி | மீண்டும் முயற்சி | | draft |
| Theme: light / dark | ஒளி / இருள் | ஒளி / இருள் | Alternatives: வெளிர் / அடர் | draft |

---

## 4. Part A — Existing strings flagged for review

These are already in `src/i18n/translations.js`. They were found by reading the English and Tamil text side by side. The reviewer decides; the agent applies after the status is `changed`.

| # | Key | English | Current Tamil | Issue | Suggested Tamil (draft) | Status | Reviewer note |
|---|---|---|---|---|---|---|---|
| 1 | `ui.need_portal_credentials_ask_your_branch_officer` | Need portal credentials? Ask your branch officer to enable Customer Portal access. | தற்காலிக கடவுச்சொல் இல்லையா? உங்கள் கிளை அதிகாரியைத் தொடர்பு கொள்ளவும். | Meaning drift. Tamil asks about a temporary password, English is about enabling portal access. | உள்நுழைவு விவரங்கள் வேண்டுமா? வாடிக்கையாளர் போர்ட்டல் அணுகலை இயக்குமாறு உங்கள் கிளை அதிகாரியிடம் கேளுங்கள். | draft | |
| 2 | `ui.shown_once_share_securely_with_the_customer` | Shown once — share securely with the customer | ஒரு முறை மட்டும் காட்டப்படும் | The security instruction ("share securely with the customer") is missing. | ஒரு முறை மட்டுமே காட்டப்படும் — வாடிக்கையாளருடன் பாதுகாப்பாகப் பகிருங்கள். | draft | |
| 3 | `ui.login_phone_2` | Login Phone | மொபைல் எண் | "Login" is dropped. The label no longer says this number is the login. | உள்நுழைவு மொபைல் எண் | draft | |
| 4 | `ui.customer_portal` / `ui.portal_menu` | Customer Portal / Portal Menu | வாடிக்கையாளர் போர்டல் / வாடிக்கையாளர் போர்ட்டல் | Two spellings of "portal" in the same product. | Use one spelling everywhere (proposed: போர்ட்டல்) | draft | |
| 5 | `cashbook.errors.invalidAmount` | Enter a valid positive amount | சரியான நேர்மறைத் தொகையை உள்ளிடவும் | "நேர்மறை" is a literal translation of "positive". Sounds mathematical. | 0-ஐ விட அதிகமான சரியான தொகையை உள்ளிடவும். | draft | |
| 6 | `nav.payments` / `actions.recordPayment` / `payments.errors.*` | Payments / Record Payment | வசூல் பதிவு / தவணை பதிவு செய் / வசூல் பட்டியல் | The same concept is called `வசூல்`, `தவணை` and `பதிவு` in different places. | One term for staff screens (e.g. `வசூல்`) and one for customer screens (e.g. `பணம் செலுத்துதல்`) | draft | |
| 7 | `accessDenied.description` | You do not have permission to view this module… | இந்த பகுதியை பார்க்க உங்களுக்கு அனுமதி இல்லை… | Likely missing sandhi (see style rule 9). | இந்தப் பகுதியைப் பார்க்க உங்களுக்கு அனுமதி இல்லை அல்லது உங்கள் நிறுவனத்தில் இது முடக்கப்பட்டுள்ளது. | draft | |
| 8 | `ui.if_you_re_a_customer_click_here` | If you're a customer, click here | நீங்கள் வாடிக்கையாளராக இருந்தால், இங்கே கிளிக் செய்யவும் | Weak link text (audit finding). Will be replaced by the customer/staff tabs. | (replace with `auth.tab.customer` / `auth.tab.staff`) | draft | |
| 9 | `kpis.totalOutstanding`, `kpis.overdueAmount`, `reports.errors.overdueLoadFailed` | Total Outstanding / Overdue Amount / overdue report | மொத்த நிலுவை / தவணைத் தவறிய தொகை / நிலுவை அறிக்கை | `நிலுவை` means outstanding in one place and overdue in another. | Outstanding → `மீதமுள்ள தொகை` (or `மொத்த நிலுவைத் தொகை`), Overdue → `தவணை தவறிய` everywhere | draft | |
| 10 | role labels (Settings) | Role | பங்கு | `பங்கு` also means "share (of stock)". | பணிப்பொறுப்பு (or the reviewer's choice) | draft | |
| 11 | `kpis.customers` | Borrowers | வாடிக்கையாளர்கள் | English says "Borrowers", Tamil says "Customers". | கடன் பெறுபவர்கள் or change the English | draft | |
| 12 | `ui.language`, `ui.theme` | Language / Theme | மொழி / தீம் | `தீம்` is a loan word. Acceptable, but confirm. | தோற்றம் (alternative) | draft | |
| 13 | Several buttons vs messages | Sign in / Please sign in | உள்நுழை / உள்நுழையவும் | Mixed register (short imperative on buttons, polite form in messages). | Reviewer confirms style rule 2 | draft | |
| 14 | `ui.phone_number`, `ui.phone_number_2`, `ui.mobile_number` | Phone / Mobile | தொலைபேசி எண் / மொபைல் எண் | Two words for the same field. | Use `மொபைல் எண்` for the login/customer phone; `தொலைபேசி` only for landline | draft | |

(The agent adds more rows here when it finds mismatches while editing strings.)

---

## 5. Part B — New strings for Phase 1 (trust and entry)

Key style follows the existing nested objects in `translations.js`. `Screen` says where the string appears.

### 5.1 Login (customer and staff)

| Key | English | Tamil (draft) | Screen | Status | Reviewer note |
|---|---|---|---|---|---|
| `auth.tab.customer` | Customer login | வாடிக்கையாளர் உள்நுழைவு | Login tabs | draft | |
| `auth.tab.staff` | Staff login | பணியாளர் உள்நுழைவு | Login tabs | draft | |
| `auth.customer.title` | Welcome back | மீண்டும் வருக | Customer login | draft | |
| `auth.customer.subtitle` | Sign in with your registered mobile number to see your loan, next EMI and receipts. | உங்கள் பதிவு செய்த மொபைல் எண்ணுடன் உள்நுழைந்து கடன் விவரம், அடுத்த EMI மற்றும் ரசீதுகளைப் பாருங்கள். | Customer login | draft | |
| `auth.staff.title` | Staff sign in | பணியாளர் உள்நுழைவு | Staff login | draft | |
| `auth.staff.subtitle` | For FinancePro team members and administrators. | FinancePro குழு உறுப்பினர்கள் மற்றும் நிர்வாகிகளுக்கானது. | Staff login | draft | |
| `auth.mobile.label` | Mobile number | மொபைல் எண் | Customer login | draft | |
| `auth.mobile.placeholder` | 10-digit mobile number | 10 இலக்க மொபைல் எண் | Customer login | draft | Must not look like a real number |
| `auth.email.label` | Email | மின்னஞ்சல் | Staff login | draft | |
| `auth.email.placeholder` | name@example.com | name@example.com | Staff login | draft | Keep in Latin |
| `auth.password.label` | Password | கடவுச்சொல் | Both | draft | |
| `auth.password.show` | Show password | கடவுச்சொல்லைக் காட்டு | Both (aria-label) | draft | |
| `auth.password.hide` | Hide password | கடவுச்சொல்லை மறை | Both (aria-label) | draft | |
| `auth.submit` | Sign in | உள்நுழை | Both | draft | |
| `auth.submitting` | Signing in… | உள்நுழைகிறது… | Both | draft | |
| `auth.forgot` | Forgot password? | கடவுச்சொல்லை மறந்துவிட்டீர்களா? | Both (only if backend supports it) | draft | |
| `auth.help` | Need help signing in? | உள்நுழைவதில் உதவி வேண்டுமா? | Both | draft | |
| `auth.noAccount` | Don't have an account? Ask your branch officer to enable your access. | கணக்கு இல்லையா? உங்கள் அணுகலை இயக்குமாறு கிளை அதிகாரியிடம் கேளுங்கள். | Customer login | draft | |

### 5.2 Validation and errors

| Key | English | Tamil (draft) | Screen | Status | Reviewer note |
|---|---|---|---|---|---|
| `auth.error.summary` | Please fix the following to continue: | தொடர்வதற்கு முன் இவற்றைச் சரிசெய்யவும்: | Login (error summary) | draft | |
| `auth.error.mobileRequired` | Enter your mobile number. | உங்கள் மொபைல் எண்ணை உள்ளிடவும். | Customer login | draft | |
| `auth.error.mobileInvalid` | Enter a valid 10-digit mobile number. | சரியான 10 இலக்க மொபைல் எண்ணை உள்ளிடவும். | Customer login | draft | |
| `auth.error.emailRequired` | Enter your email address. | உங்கள் மின்னஞ்சல் முகவரியை உள்ளிடவும். | Staff login | draft | |
| `auth.error.emailInvalid` | Enter a valid email address. | சரியான மின்னஞ்சல் முகவரியை உள்ளிடவும். | Staff login | draft | |
| `auth.error.passwordRequired` | Enter your password. | உங்கள் கடவுச்சொல்லை உள்ளிடவும். | Both | draft | |
| `auth.error.invalidCredentials` | The details you entered are incorrect. Please check and try again. | நீங்கள் உள்ளிட்ட விவரங்கள் சரியாக இல்லை. சரிபார்த்து மீண்டும் முயற்சிக்கவும். | Both | draft | Must not reveal which field is wrong |
| `auth.error.network` | Could not reach the server. Check your connection and try again. | சேவையகத்தை அடைய முடியவில்லை. இணைய இணைப்பைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும். | Both | draft | |
| `auth.error.generic` | Something went wrong. Please try again. | ஏதோ தவறு ஏற்பட்டது. மீண்டும் முயற்சிக்கவும். | Both | draft | |

### 5.3 Language, theme, accessibility

| Key | English | Tamil (draft) | Screen | Status | Reviewer note |
|---|---|---|---|---|---|
| `lang.english` | English | English | Language switch | draft | Always show each language in its own script |
| `lang.tamil` | தமிழ் | தமிழ் | Language switch | draft | |
| `lang.switchToTamil` | Switch to Tamil | தமிழுக்கு மாற்று | aria-label | draft | |
| `lang.switchToEnglish` | Switch to English | ஆங்கிலத்துக்கு மாற்று | aria-label | draft | |
| `theme.label` | Theme | தீம் | Theme control | draft | See Part A item 12 |
| `theme.useDark` | Use dark theme | இருள் தீமைப் பயன்படுத்து | aria-label | draft | |
| `theme.useLight` | Use light theme | ஒளி தீமைப் பயன்படுத்து | aria-label | draft | |
| `a11y.skipToContent` | Skip to main content | முதன்மை உள்ளடக்கத்துக்குச் செல் | Skip link | draft | |

### 5.4 Brand and trust panel

| Key | English | Tamil (draft) | Screen | Status | Reviewer note |
|---|---|---|---|---|---|
| `brand.promise` | Your loan, your balance, your next EMI — clear in one place. | உங்கள் கடன், மீதமுள்ள தொகை, அடுத்த EMI — எல்லாம் தெளிவாக ஒரே இடத்தில். | Login left panel | draft | Business to confirm tagline |
| `trust.1.title` | Clear loan details | தெளிவான கடன் விவரங்கள் | Login left panel | draft | |
| `trust.1.body` | See your balance, schedule and receipts any time. | உங்கள் மீதமுள்ள தொகை, தவணை அட்டவணை, ரசீதுகளை எப்போது வேண்டுமானாலும் பார்க்கலாம். | Login left panel | draft | |
| `trust.2.title` | Tamil and English | தமிழ் மற்றும் ஆங்கிலம் | Login left panel | draft | |
| `trust.2.body` | Use the app in the language you are comfortable with. | உங்களுக்கு வசதியான மொழியில் பயன்படுத்துங்கள். | Login left panel | draft | |
| `trust.3.title` | Protected sign-in | பாதுகாப்பான உள்நுழைவு | Login left panel | draft | `CLAIM-CHECK`: business confirms what protection exists |
| `trust.3.body` | Your account is protected with a password. | உங்கள் கணக்கு கடவுச்சொல்லால் பாதுகாக்கப்படுகிறது. | Login left panel | draft | `CLAIM-CHECK`: do not add OTP/2FA wording until it exists |

Do **not** publish "no hidden fees" or "guaranteed" wording until the charges table exists and the business approves it (`reject-claim` if it appears).

### 5.5 Support and contact

| Key | English | Tamil (draft) | Screen | Status | Reviewer note |
|---|---|---|---|---|---|
| `support.title` | Need help? | உதவி வேண்டுமா? | Login, 404, footer | draft | |
| `support.call` | Call us | எங்களை அழைக்கவும் | Contact | draft | |
| `support.whatsapp` | Chat on WhatsApp | WhatsApp-இல் தொடர்பு கொள்ளவும் | Contact | draft | |
| `support.email` | Email us | மின்னஞ்சல் அனுப்பவும் | Contact | draft | |
| `support.hours` | Working hours | வேலை நேரம் | Contact | draft | |
| `support.address` | Address | முகவரி | Contact | draft | |
| `support.responseTime` | We usually reply within {time}. | நாங்கள் பொதுவாக {time}-க்குள் பதிலளிப்போம். | Contact | draft | `CLAIM-CHECK`: only with a real value from `company.js` |

### 5.6 Page not found

| Key | English | Tamil (draft) | Screen | Status | Reviewer note |
|---|---|---|---|---|---|
| `notfound.title` | Page not found | பக்கம் கிடைக்கவில்லை | 404 | draft | |
| `notfound.body` | The page you are looking for does not exist or has moved. | நீங்கள் தேடும் பக்கம் இல்லை அல்லது மாற்றப்பட்டுள்ளது. | 404 | draft | |
| `notfound.cta` | Go to customer login | வாடிக்கையாளர் உள்நுழைவுக்குச் செல்லுங்கள் | 404 | draft | |
| `notfound.contact` | Need help? Contact support. | உதவி வேண்டுமா? ஆதரவைத் தொடர்பு கொள்ளுங்கள். | 404 | draft | |

### 5.7 Legal pages and footer (structure only; the legal text itself comes from the company)

| Key | English | Tamil (draft) | Screen | Status | Reviewer note |
|---|---|---|---|---|---|
| `legal.privacy` | Privacy Policy | தனியுரிமைக் கொள்கை | Footer, page title | draft | |
| `legal.terms` | Terms of Use | பயன்பாட்டு விதிமுறைகள் | Footer, page title | draft | |
| `legal.grievance` | Grievance Redressal | குறைதீர்ப்பு | Footer, page title | draft | |
| `legal.contact` | Contact us | தொடர்புக்கு | Footer, page title | draft | |
| `legal.charges` | Charges and fair practice | கட்டணங்கள் மற்றும் நியாயமான நடைமுறைகள் | Footer, page title | draft | |
| `legal.lastUpdated` | Last updated: {date} | கடைசியாகப் புதுப்பிக்கப்பட்டது: {date} | Legal pages | draft | |
| `legal.toc` | On this page | இந்தப் பக்கத்தில் | Legal pages | draft | |
| `legal.print` | Print | அச்சிடு | Legal pages | draft | |
| `legal.grievanceOfficer` | Grievance Officer | குறைதீர்ப்பு அதிகாரி | Grievance page | draft | |
| `legal.draftNotice` | Draft — pending legal review | வரைவு — சட்ட மறுஆய்வுக்காகக் காத்திருக்கிறது | Internal banner only (never in production) | draft | Must not appear in a production build |
| `footer.rights` | © {year} {company}. All rights reserved. | © {year} {company}. அனைத்து உரிமைகளும் பாதுகாக்கப்பட்டவை. | Footer | draft | |
| `footer.registration` | Registration no.: {number} | பதிவு எண்: {number} | Footer | draft | Only when a real number exists |

### 5.8 Page titles and descriptions (`document.title`, meta)

| Key | English | Tamil (draft) | Status |
|---|---|---|---|
| `meta.title.customerLogin` | Customer login — FinancePro | வாடிக்கையாளர் உள்நுழைவு — FinancePro | draft |
| `meta.title.staffLogin` | Staff login — FinancePro | பணியாளர் உள்நுழைவு — FinancePro | draft |
| `meta.title.notFound` | Page not found — FinancePro | பக்கம் கிடைக்கவில்லை — FinancePro | draft |
| `meta.title.privacy` | Privacy Policy — FinancePro | தனியுரிமைக் கொள்கை — FinancePro | draft |
| `meta.title.terms` | Terms of Use — FinancePro | பயன்பாட்டு விதிமுறைகள் — FinancePro | draft |
| `meta.title.contact` | Contact — FinancePro | தொடர்புக்கு — FinancePro | draft |
| `meta.description.login` | Sign in to view your loan, next EMI and receipts. | உங்கள் கடன், அடுத்த EMI மற்றும் ரசீதுகளைப் பார்க்க உள்நுழையவும். | draft |


### 5.9 Implemented keys (Phase 1 run, ui.* namespace)

Implemented in `translations.js` under existing `ui.*` naming; wording aligned to the drafts above where they overlap. All rows **draft** (not reviewed):

| Implemented key | Maps to TA-REVIEW concept | Screen | Status |
|---|---|---|---|
| `ui.page_title_*` | §5.8 meta titles | Page titles | draft |
| `ui.mobile_placeholder_fictional` | `auth.mobile.placeholder` ("10-digit mobile number") | Customer login | draft |
| `ui.show_password` / `ui.hide_password` | `auth.password.show/hide` | Both logins (aria-label) | draft |
| `ui.phone_required` / `ui.phone_invalid` / `ui.email_required` / `ui.email_invalid` / `ui.password_required` | §5.2 validation rows | Login inline errors | draft |
| `ui.customer_login_link` / `ui.staff_login_link` | `auth.tab.customer/staff` | Login mode switch | draft |
| `ui.need_help` | `support.title` | Login help line | draft |
| `ui.public_tagline`, `ui.home_*`, `ui.calc_*`, `ui.products_*`, `ui.faq_*` | §5.4/§6 concepts (shorter panel variants; full title/body trust copy not yet used) | Home, brand panel, calculator, products, FAQ | draft |
| `ui.legal_draft_banner`, `ui.last_updated_label`, `ui.footer_*`, `ui.service_area_label` | §5.7 legal/footer rows | Legal pages, footer | draft |
| `ui.not_found_*`, `ui.back_home`, `ui.go_customer_login` | §5.6 notfound rows | 404 page | draft |

Note: §5.7 says the draft notice must never appear in a production build — enforced by `scripts/check-placeholders.mjs --strict` (legal TODO bodies + company TODOs) for production; dev builds show the banner intentionally.

---

## 6. Part C — New strings for Phase 2 (public calculator)

| Key | English | Tamil (draft) | Screen | Status | Reviewer note |
|---|---|---|---|---|---|
| `calc.title` | EMI Calculator | EMI கணிப்பான் | Calculator | draft | Matches existing `nav.calculator` |
| `calc.amount` | Loan amount | கடன் தொகை | Calculator | draft | |
| `calc.rate` | Interest rate (per year) | ஆண்டு வட்டி விகிதம் | Calculator | draft | |
| `calc.tenure` | Tenure (months) | கடன் காலம் (மாதங்கள்) | Calculator | draft | |
| `calc.emi` | Monthly EMI | மாத EMI | Calculator | draft | |
| `calc.totalInterest` | Total interest | மொத்த வட்டி | Calculator | draft | |
| `calc.totalPayable` | Total payable | செலுத்த வேண்டிய மொத்தத் தொகை | Calculator | draft | |
| `calc.schedule` | Repayment schedule | திருப்பிச் செலுத்தும் அட்டவணை | Calculator | draft | |
| `calc.indicative` | This is an indicative calculation. Final terms are confirmed after verification. | இது தோராயமான கணக்கீடு மட்டுமே. இறுதி விவரங்கள் சரிபார்ப்புக்குப் பிறகு உறுதி செய்யப்படும். | Calculator | draft | `CLAIM-CHECK`: legal wording |
| `calc.share` | Share on WhatsApp | WhatsApp-இல் பகிர் | Calculator | draft | |
| `calc.error` | Could not calculate. Check the values and try again. | கணக்கிட முடியவில்லை. மதிப்புகளைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும். | Calculator | draft | |

---

## 7. Part D — New strings for Phase 3 (customer home and loan detail)

### 7.1 Navigation and status

| Key | English | Tamil (draft) | Status | Reviewer note |
|---|---|---|---|---|
| `cnav.home` | Home | முகப்பு | draft | |
| `cnav.myLoan` | My Loan | என் கடன் | draft | |
| `cnav.pay` | Pay | செலுத்து | draft | |
| `cnav.documents` | Documents | ஆவணங்கள் | draft | |
| `cnav.support` | Support | ஆதரவு | draft | |
| `cstatus.active` | Active | செயலில் | draft | |
| `cstatus.dueSoon` | Due soon | விரைவில் செலுத்த வேண்டும் | draft | |
| `cstatus.overdue` | Overdue | தவணை தவறியது | draft | Status chips must keep a text label (never colour only) |
| `cstatus.closed` | Closed | முடிந்தது | draft | |

### 7.2 Home

| Key | English | Tamil (draft) | Status | Reviewer note |
|---|---|---|---|---|
| `home.greeting` | Hello, {name} | வணக்கம், {name} | draft | |
| `nextEmi.title` | Next EMI | அடுத்த EMI | draft | |
| `nextEmi.dueOn` | Due on {date} | {date} அன்று செலுத்த வேண்டும் | draft | |
| `nextEmi.daysLeft` | {n} days left | {n} நாட்கள் உள்ளன | draft | Also needs a "1 day left" form: `நாளை` or `1 நாள் உள்ளது` |
| `nextEmi.dueToday` | Due today | இன்று செலுத்த வேண்டும் | draft | |
| `nextEmi.overdueBy` | Overdue by {n} days | {n} நாட்கள் தாமதம் | draft | |
| `nextEmi.payNow` | Pay now | இப்போது செலுத்து | draft | Visible only when online payment exists |
| `balance.outstanding` | Outstanding balance | மீதமுள்ள தொகை | draft | Glossary: Outstanding |
| `balance.paid` | Paid | செலுத்தியது | draft | |
| `balance.remaining` | Remaining | மீதம் | draft | |
| `quick.statement` | Statement | கணக்கு அறிக்கை | draft | |
| `quick.schedule` | Schedule | தவணை அட்டவணை | draft | |
| `quick.receipts` | Receipts | ரசீதுகள் | draft | |
| `home.recentPayments` | Recent payments | சமீபத்திய பணம் செலுத்துதல்கள் | draft | |
| `home.noPayments` | No payments yet. Your first EMI is due on {date}. | இன்னும் பணம் செலுத்தப்படவில்லை. உங்கள் முதல் EMI {date} அன்று செலுத்த வேண்டும். | draft | |
| `home.loadError` | Could not load your details. Please try again. | உங்கள் விவரங்களை ஏற்ற முடியவில்லை. மீண்டும் முயற்சிக்கவும். | draft | |

### 7.3 Loan detail

| Key | English | Tamil (draft) | Status | Reviewer note |
|---|---|---|---|---|
| `loan.principal` | Principal amount | அசல் தொகை | draft | |
| `loan.rate` | Interest rate | வட்டி விகிதம் | draft | |
| `loan.tenure` | Tenure | கடன் காலம் | draft | |
| `loan.emiAmount` | EMI amount | EMI தொகை | draft | |
| `loan.disbursedOn` | Disbursed on | கடன் வழங்கிய தேதி | draft | |
| `loan.maturityDate` | Maturity date | கடன் முடியும் தேதி | draft | |
| `loan.totalPaid` | Total paid | மொத்தம் செலுத்தியது | draft | |
| `loan.principalPaid` | Principal paid | அசல் செலுத்தியது | draft | |
| `loan.interestPaid` | Interest paid | வட்டி செலுத்தியது | draft | |
| `loan.chargesPaid` | Charges paid | கட்டணங்கள் செலுத்தியது | draft | |
| `loan.foreclosureToday` | Amount to close the loan today | இன்று கடனை முடிக்கத் தேவையான தொகை | draft | `CLAIM-CHECK`: must equal the backend foreclosure figure |

---

## 8. Part E — Technical Tamil checks (the agent runs these, the reviewer spot-checks)

| # | Check | How to verify | Result |
|---|---|---|---|
| 1 | Every new key exists in both English and Tamil | `scripts/check-ta-review.mjs` key-parity report | |
| 2 | No raw key, API code or snake_case shown in Tamil mode | Search rendered text of every new screen | |
| 3 | No clipped Tamil glyphs (top vowel signs, bottom marks) at 360, 390, 768, 1440 | Playwright: `scrollHeight` vs `clientHeight` for buttons, badges, table cells, inputs; screenshots | |
| 4 | Line-height ≥ 1.6 on Tamil body text, buttons not cropped | Computed style | |
| 5 | Noto Sans Tamil is the font actually rendered, weights 400/500/600/700 loaded | `document.fonts` and a screenshot | |
| 6 | `<html lang="ta">` in Tamil mode, `document.title` in Tamil | Playwright assertion | |
| 7 | Placeholders (`{date}`, `{n}`, `{name}`) survive in Tamil and read naturally with suffixes (`அன்று`, `-க்குள்`) | Render with long and short values | |
| 8 | No Latin-letter UI text in Tamil mode except brand, acronyms, IDs, numbers, user data | Script listing Latin words per screen | |
| 9 | Buttons keep one line or wrap cleanly without overflow | Screenshots at 360 px | |
| 10 | Screen reader names (aria-labels) are Tamil in Tamil mode | Accessibility tree dump | |

---

## 9. Sign-off

| Section | Reviewer name | Date | Result (`approved` / `needs changes`) | Notes |
|---|---|---|---|---|
| 2 Style rules | | | | |
| 3 Glossary | | | | |
| 4 Part A (existing strings) | | | | |
| 5 Part B (Phase 1) | | | | |
| 6 Part C (calculator) | | | | |
| 7 Part D (customer home) | | | | |
| 8 Part E (technical checks) | | | | |

**Release rule:** no section with an unapproved `CLAIM-CHECK` row ships. Unapproved Tamil drafts may ship only with the business owner's written decision, listed in the release notes.

Additional Phase 1/3 keys implemented this run (all draft): `ui.next_emi`, `ui.days_left`, `ui.pay_at_branch`, `ui.service_area_label` — see §5.9 table. Portal Next-EMI card (Phase 3) uses these keys.
