# Phase 5 — Standout Layer Proposal (no code yet)

> Proposal only, per TL prompt Phase 5. Nothing here is built until approved. "Do not add yet" blockers from the audit are marked.

| Feature | User value | Data needed | Backend work | Risk | Effort | Blocked by audit "do not add yet"? |
|---|---|---|---|---|---|---|
| Loan clarity card | One screen: borrowed / paid / remaining / next EMI / foreclosure today / charges so far | Portal aggregates (mostly exist in `/portal/me` + schedule) | Small: foreclosure-charge amount needs charges engine decision | Medium — numbers must reconcile with schedule/payments | S–M | No |
| Prepayment / foreclosure simulator | "Pay ₹20,000 extra today — interest saved, new close date" | Shared EMI maths (exists, tested) + foreclosure-charge rule | none for simulator; **settlement** needs charges decision | High if presented as quote — must label indicative, never bookable | M | No (label indicative) |
| Promise-to-pay (customer) | Customer picks pay date; staff sees it; reminder that day | Customer-facing promise endpoint (staff CommHub promise exists internally) | Medium: customer create/list promise + reminder dispatch | Low–Medium (date semantics, duplicate promises) | M | No |
| Repayment streak | On-time streak / good-standing badge, positive motivation | Payment history (exists) | Small: derived client-side from payments + schedule | Low — must not imply rewards/guarantees | S | No, if no reward gimmick attached |
| Tamil voice help | Short spoken-Tamil audio for EMI/foreclosure/charges | Recorded audio files (business-provided voice) | Small: static audio assets + player | Low — content accuracy reviewed like text | S–M | No |
| Referral with tracking | Customer refers; both sides see status | Referral rules (reward?) — business decision | Medium–Large: referral entity, tracking, anti-abuse | High — reward terms are a business/legal decision | L | **Yes — blocked until reward rules + business approval exist** |
| Branch/agent locator | Nearest branch, timings, call/directions | Real branch addresses/phones/hours (`company.js` + branches data) | Small (public branch read) | Low — stale data risk | S | No (needs real branch data, D3) |
| PWA (offline statement/schedule) | Installable; last statement readable offline; pay flow resumes | Cached portal payloads (already returned by `/portal/me`) | Medium: service worker + cache invalidation rules for money data | **High** — stale balance risk; needs explicit freshness UI | M–L | No, but needs product decision on staleness |
| Nominee/co-borrower read-only view | Family can view loan status | Nominee identity + consent model | Medium: scoped read-only account | High — consent/privacy/legal review required | M | No, but needs business/legal approval |

Explicitly **not proposed** (audit "do not add yet"): AI chatbot, guaranteed-approval wording, reward/coin gimmicks, new loan types before product/charges settings exist.
