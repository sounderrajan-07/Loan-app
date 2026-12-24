# FinancePro — Product

*A configurable Loan Business Operating System*

## Summary
FinancePro is an India-first lending operations platform for solo lenders, small and medium lending businesses, and enterprise lenders. It covers the full journey: customer onboarding and KYC, loan products and approval, disbursement, EMI schedules, payments and receipts, collections and promises-to-pay, cashbook handover, communications, reporting, audit logs, and platform/business administration.

- **Primary users:** business owners, branch managers, loan officers, collection agents, auditors, platform super admins.
- **Market:** India — INR (₹) with Indian digit grouping and lakh/crore compact units; English and Tamil (தமிழ்) with full UI parity.
- **Interface:** responsive web app for desktop (1440), tablet (768/1024) and mobile (390), in light and dark themes.

## Product principles
- One product adapts to solo, small, medium and enterprise lenders through configuration presets, not separate codebases.
- Financial figures must be explainable, traceable and reconcilable; never silently recompute, mask or overwrite posted transactions.
- Every important action carries an accountable user, timestamp, reason and audit history.
- Backend authorization is the security boundary; hiding UI is never security. Organization/tenant scope applies to every query.
- Bilingual by default: every new UI string ships in English and Tamil together.
- Field workflows tolerate mobile widths and unreliable connectivity; no horizontal page overflow.

## Core modules (frontend)
Dashboard, Customers, Loans, Payments, Cashbook, Communications (Reminder Studio + Promise-to-Pay), Reports, EMI Calculator, Audit Logs, Customer Portal, Organizations, Platform Dashboard, Workspace Settings, Auth.

## Design references
- Visual system and tokens: `DESIGN.md` (source of truth: `frontend/src/styles/designSystem.css`)
- Requirements baseline: `PRODUCT_REQUIREMENTS.md`
