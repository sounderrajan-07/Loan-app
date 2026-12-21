# FinancePro Loan App — Complete Site Audit, UI Enhancements, Standout Features & Settings

**Site:** https://loan-app-lime-tau.vercel.app  
**Audited:** 21 December 2026, logged-out only  
**Product identity found:** “FinancePro — Enterprise Loan Management”, powered by Atriowings Technologies

---

## 1. Plain verdict

**Not customer-launch-ready as a public loan application today. It is currently a clean internal login screen, not a complete public product experience.**

Logged out, the complete reachable site is one screen:

- Admin & Team Login by default (email + password)
- Customer Login through a small text toggle (mobile number + password)
- English / Tamil toggle
- Dark-mode toggle
- “Powered by Atriowings Technologies”

There is no public homepage, loan product page, EMI calculator, eligibility check, apply flow, signup, forgot-password, FAQ, contact page, privacy policy, terms, or grievance page reachable logged out.

That does not mean the inside product is bad — dashboard, admin, customer account, settings and loan flows are behind login and were **not verified** in this audit. But from outside, a new customer cannot understand the product, trust it, calculate anything, apply, recover an account, or contact support.

**Biggest opportunity:** do not start with decoration. Turn FinancePro from “admin login page” into a **Tamil-first, transparent loan companion** where a borrower always knows:

1. How much is left?
2. When is the next EMI?
3. What charges apply?
4. How do I pay?
5. Who do I contact if something is wrong?

That clarity is the standout position. Most small loan-management apps look like generic admin panels. FinancePro can stand out by feeling like a trusted finance product for Tamil Nadu borrowers and a collections command centre for staff.

---

## 2. What already works — keep it

- Clean typography and clear heading hierarchy
- Proper field labels, not placeholder-only forms
- Large inputs and full-width primary button — good tap targets
- Strong visible keyboard focus and logical tab order
- Good contrast in light and dark themes
- Full Tamil translation of the login UI — this is a real strength, keep and extend it
- Dark mode persists after reload
- No demo credentials printed or prefilled
- No protected data reachable logged out through probed routes or hash route
- Narrow single-column rendering showed no overflow or clipping

Do not redesign away the bilingual strength. Build the whole product around it.

---

## 3. Findings by priority

### P0 — Trust, security and truthfulness

#### 1. Zero trust/legal disclosure logged out

- No privacy policy, terms, grievance officer, lender/NBFC identity or registration, company address, phone or email.
- `/privacy`, `/terms` and `/contact` return the hosting platform’s unbranded 404.
- For a lending product, this is the top credibility and compliance gap.

#### 2. Admin-first default

- A first-time customer lands on “Admin & Team Login” and must find a small “click here” text button.
- It signals “internal tool”, confuses borrowers, and makes the staff entry point the public face.

#### 3. No account recovery or onboarding

- No forgot-password, signup, OTP login or help link on either login.
- “Need access? Contact your administrator” is a dead end because no contact method is given.

#### 4. No visible account-protection UX

- No show-password, remember-me, OTP/2FA option or CAPTCHA visible.
- Backend lockout, invalid-credential messages and session behaviour were not tested because no credentials were submitted.

#### 5. Placeholder risk

- The mobile placeholder looks like a real 10-digit number pattern. Use an obviously fictional format so users do not try or dial it.

### P1 — Broken flow and dead ends

#### 6. No real routing or deep links

- `/dashboard`, `/admin`, `/apply`, `/login`, `/signup`, `/forgot-password`, `/privacy`, `/terms`, `/contact`, `/calculator` and `/loans` all return an unbranded platform 404 with developer-debug language.
- Customer and staff login share one URL, so neither can be bookmarked or linked from SMS, WhatsApp or email.

#### 7. Language does not persist

- Tamil + dark mode were set, page reloaded: dark mode persisted, language reverted to English.
- Browser title also stays English in Tamil mode.
- Tamil users must re-toggle every visit.

#### 8. No public core flow

- No calculator, eligibility check, product comparison or apply entry logged out.
- A prospective borrower cannot evaluate or start anything without credentials issued by someone else.

### P2 — UI polish

- Login card sits in a large empty viewport with no brand story, illustration or reassurance copy.
- Generic “FP” monogram — no memorable brand identity yet.
- EN / Tamil pill does not show which language is active.
- Theme control is icon-only visually.
- Grey placeholder/helper text is the lowest-contrast text on screen.
- Pill-shaped Sign-in button vs lightly rounded inputs is inconsistent.
- “Click here” is weak link text; use “Customer login” / “Staff login”.
- Validation uses native browser bubbles instead of inline, branded, Tamil-localised errors.
- No loading or empty states were observable logged out.

### Coverage honesty

- **Pass:** staff login renders, customer login renders, Tamil toggle, dark mode + persistence, empty/invalid-format client validation, no demo credentials, no protected data logged out.
- **Fail:** public pages, legal/contact pages, signup/recovery, routing/deep links, language persistence, public calculator/apply flow.
- **Blocked / not tested:** everything behind login — dashboard, admin tools, loan data, apply/upload, settings/profile/notifications, search/filter, actual rates/fees/EMI maths.
- **Not verified:** exact 360/390px mobile widths, desktop-wide layout, screen readers, performance, backend security. One narrow rendering looked clean, but that is not a mobile pass.
- No account, application, payment, message, upload or password was submitted. No data was created.

---

## 4. UI enhancements needed

### 4.1 Decide the front door first

Two valid directions — pick one before designing:

**A. Public loan product (customer acquisition)**  
Homepage → loan types → EMI calculator → eligibility → apply → track status → customer login.

**B. Internal finance-company system (staff + existing borrowers)**  
Customer-first login → borrower dashboard; staff login separate and less prominent; public page only explains the company, support and legal details.

**Recommendation: B first, with a small public trust layer.** FinancePro already looks like an internal loan-management system. Make existing borrowers love it, then add public apply later. Do not pretend it is a marketplace before the servicing experience is excellent.

### 4.2 Login screen redesign

- Customer login as the default tab; Staff as a clear secondary tab.
- Separate shareable URLs: `/customer/login` and `/staff/login` (or `/login` + `/admin/login`).
- Split-screen desktop layout: left brand/trust panel, right login card. Mobile: brand header, then card.
- Left panel content: one-line promise, 3 trust points (transparent charges, Tamil support, secure account), support phone/WhatsApp, legal links.
- Active state on EN / Tamil pill; persist language; translate page title.
- Show-password eye icon, OTP login option for customers, forgot-password link, help link.
- Inline validation in the selected language, under each field, with error summary for screen readers.
- Loading state on Sign in (spinner + disabled), clear invalid-credential message without revealing which field is wrong.
- Replace generic FP monogram with a real logo mark + wordmark.
- One radius system: inputs, buttons and cards use the same corner language.
- Branded 404 page with “Go to customer login” and support contact — never show hosting/debug language.

### 4.3 Public pages to add

- Home / About: who FinancePro serves, loan types, service area
- Loan products: amount range, tenure, indicative rate range, fees, eligibility, documents — every number labelled indicative where it is not guaranteed
- EMI calculator page
- Eligibility pre-check
- FAQ in English + Tamil
- Contact / support with phone, WhatsApp, email, address, working hours
- Privacy, Terms, Grievance redressal, fair-practice / charges disclosure

Every number must agree across product page, calculator, apply flow and sanction summary. Contradictory rates or fees destroy trust faster than plain design.

### 4.4 Customer dashboard UI (proposal — inside not yet verified)

Mobile-first, bottom navigation: **Home · My Loan · Pay · Documents · Support**

Home screen, in this order:

1. Greeting + loan status chip (Active / Due soon / Overdue / Closed)
2. Next EMI card: amount, due date, days left, Pay Now button — the biggest element on screen
3. Outstanding balance with repayment progress ring/bar (paid vs remaining)
4. Quick actions: Pay EMI, Statement, Schedule, Receipts, Support
5. Recent payments list with receipt download
6. Reminder banner only when action is needed — no permanent clutter

Loan detail: principal, rate, tenure, EMI, disbursed date, maturity date, total paid, principal paid, interest paid, charges paid, foreclosure amount as of today.

Design rules:

- One primary action per screen; Pay EMI always reachable in one tap from Home.
- Status colours with text labels, never colour alone.
- Indian number formatting everywhere (₹1,25,000), dates as 05 Jan 2027.
- Skeleton loading, never show ₹0 as if it were a real balance while loading.
- Empty states with a next action (“No payments yet — your first EMI is due on …”).
- Tamil labels must be tested at 360px; Tamil text is longer and breaks narrow cards first.

### 4.5 Staff / admin UI (proposal — inside not yet verified)

- Collections command centre: today’s due, overdue buckets (1–7, 8–30, 31–90, 90+ days), promises to pay today, unassigned follow-ups.
- Customer 360 view: profile, loans, payment history, documents, notes, call/WhatsApp actions in one place.
- Approval inbox with maker-checker status, not scattered tables.
- Dense tables for staff are fine; customer screens must stay simple. Do not use one design density for both.
- Every destructive or money-changing action: confirm dialog + reason field + audit log entry.

### 4.6 Design system

- Define colour tokens for light/dark: primary, success, warning, danger, surface, border, text, muted text.
- One type scale, one spacing scale, one radius scale, one shadow level for cards.
- Status chips, amount display, date display and table styles as reusable components.
- Accessibility: 44px minimum tap targets, visible focus, labelled icon buttons, text-size setting, reduced-motion respect, contrast checked in both themes.
- Proof gate: screenshots at 360, 390, 768 and desktop for login, dashboard, pay flow and admin table before calling any phase done.

---

## 5. User-attractive features to stand out

### Tier 1 — Must-have to feel complete

1. **EMI calculator without login** — amount, rate, tenure sliders + numeric input; monthly EMI, total interest, total payable; amortisation table; share/save result on WhatsApp.
2. **Eligibility pre-check** — income, existing EMIs, employment type → indicative eligible amount with clear “subject to verification” wording.
3. **OTP login for customers** — mobile + OTP as the easy path; password as backup.
4. **Forgot-password / account recovery** — self-service, in Tamil and English.
5. **Pay EMI online** — UPI first, then cards/netbanking; instant receipt with transaction reference; partial-payment support if business rules allow.
6. **Repayment schedule + statement download** — PDF statement, payment receipts, interest certificate for tax/records.
7. **Application status tracker** — Submitted → Verification → Approved → Disbursed, with what is pending from the customer.
8. **Document checklist + upload guidance** — what to upload, sample format, size/type errors in plain Tamil/English, re-upload when rejected with reason.
9. **EMI reminders** — SMS/WhatsApp/email/push before due date, on due date, and after missed payment, with pay link.
10. **Support inside the app** — call, WhatsApp, raise a ticket, grievance path with ticket number and expected response time.

### Tier 2 — Standout differentiators

11. **“Loan clarity card”** — one screen answering: borrowed, paid, remaining, next EMI, foreclosure today, total charges so far. No hidden maths.
12. **Prepayment / foreclosure simulator** — “If I pay ₹20,000 extra today, how much interest do I save and when does my loan close?”
13. **Transparent charges table** — processing fee, late fee, bounce charge, foreclosure charge shown before applying, not after.
14. **Repayment health streak** — on-time payment streak and simple good-standing badge; positive motivation instead of only penalty warnings.
15. **Promise-to-pay** — customer picks a date they will pay; staff sees it; gentle reminder on that date. Reduces collection calls.
16. **Tamil voice help** — short audio explanations for EMI, foreclosure and charges in spoken Tamil for users who struggle with reading.
17. **Family nominee / co-borrower view** — controlled read-only access where the business allows it.
18. **Referral with tracking** — customer refers, both sides see status; reward rules shown clearly.
19. **Branch / agent locator** — nearest branch, timings, call and directions.
20. **Offline-friendly PWA** — installable, last statement and schedule readable offline, pay flow resumes safely.

### Tier 3 — Staff-side power features

21. **Collections queue** — auto-prioritised by overdue days, amount and promise date; assign to agents; call outcome logging.
22. **Reminder automation** — templates in English/Tamil, channel fallback (WhatsApp → SMS), delivery/read status.
23. **Approval workflow** — maker-checker for disbursement, waiver, foreclosure and charge reversal.
24. **Risk flags** — bounce history, repeated late payment, document expiry, KYC pending.
25. **Reports that reconcile** — disbursement, collection, overdue, branch/agent performance; export to Excel/PDF; totals must match dashboard.
26. **Audit trail** — who changed rate, charges, due date or status, when, old value → new value.

### What not to add yet

- No AI chatbot before FAQ, support tickets and human contact work.
- No credit-score promises or “guaranteed approval” language.
- No rewards/coins gimmicks before payment, receipt and statement flows are flawless.
- No new loan types in UI before product, charges and eligibility rules are configured in settings.

---

## 6. Settings needed

Settings are where FinancePro becomes a real product instead of a fixed demo. Group them like this:

### 6.1 Customer settings

- **Language:** English / Tamil (persisted; add more later), page title and notifications follow it
- **Theme:** Auto / Light / Dark
- **Text size** and high-contrast option
- **Notification preferences:** EMI reminder timing (3 days before / 1 day / due date), channels (WhatsApp, SMS, email, push), payment receipt delivery
- **Profile:** mobile, email, address, nominee details — with verification when mobile/email changes
- **Security:** change password, OTP/2FA on/off, active sessions, logout all devices
- **Payment:** saved UPI ID (never store card details in the app), auto-debit mandate status if offered
- **Document vault:** uploaded documents, expiry alerts, download
- **Support:** tickets, grievance history, preferred contact time/language

### 6.2 Staff settings

- **Role-based access:** Admin, Manager, Loan Officer, Collections Agent, Accountant, Viewer — permissions per module and per action
- **Branch assignment** and customer visibility scope
- **Approval limits** by role (amount-wise maker-checker)
- **Follow-up defaults:** reminder cadence, promise-to-pay rules, escalation after X days
- **Personal:** language, theme, notification digest, session timeout

### 6.3 Company / Super Admin settings

- **Company profile:** legal name, lender/NBFC details, address, support contacts, grievance officer, logo, brand colours
- **Loan products:** name, amount range, tenure range, rate range, processing fee, late fee, bounce charge, foreclosure charge, eligibility rules, required documents — product pages and calculator read from here, never hard-coded
- **Interest and charges engine:** reducing/flat, grace days, penalty calculation, part-payment rules, foreclosure rules
- **EMI and calendar:** due-date rules, holiday handling, reminder schedule
- **Payment gateway:** UPI/cards/netbanking configuration, webhook status, reconciliation view
- **Communication templates:** SMS/WhatsApp/email in English + Tamil, with variables and test-send
- **KYC/document rules:** required documents per product, file types/sizes, verification status flow
- **Legal content:** privacy, terms, grievance, charges disclosure — editable without a code deploy
- **Security:** password policy, OTP expiry/attempts, lockout, 2FA for staff, session timeout, audit-log retention
- **Data:** export, backup status, data-retention rules, user deactivation (not hard delete for financial records)
- **Feature switches:** public apply on/off, calculator on/off, referral on/off, maintenance mode with customer message

Rule for every setting: changing it must visibly change the product, persist after reload, and be reversible. A settings page that does not affect behaviour is worse than no settings page.

---

## 7. Recommended build order

**Phase 1 — Trust and entry (do first)**  
Customer-first login tabs, separate URLs, forgot-password, OTP option, persist language, branded 404, privacy/terms/grievance/contact pages, support details on login.

**Phase 2 — Public value**  
Loan product pages from settings, EMI calculator, eligibility pre-check, FAQ, transparent charges table.

**Phase 3 — Borrower core**  
Customer dashboard with next-EMI card, pay EMI (UPI first), receipts, schedule, statement download, reminders, document checklist/upload, status tracker, support tickets.

**Phase 4 — Settings depth**  
Customer settings, staff roles/permissions, company/product/charges configuration, templates, audit trail.

**Phase 5 — Standout layer**  
Loan clarity card, prepayment simulator, promise-to-pay, repayment streak, Tamil voice help, referral, PWA.

**Phase 6 — Proof gate**  
Re-run this audit logged out; test customer and staff flows end to end with marked test records; screenshots at 360/390/768/desktop; verify every number agrees across product page, calculator, apply flow, dashboard and statement; only then call it launch-ready.

---

## 8. One-line positioning to build towards

> **“FinancePro — the Tamil-first loan app where you always know your balance, your next EMI and your charges. No confusion, no hidden fees.”**

If every screen answers those three things clearly, FinancePro will stand out from generic loan admin panels without needing gimmicks.
