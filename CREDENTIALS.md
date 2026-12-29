# FinancePro — Demo Credentials & Multi-Lender Test Accounts

> **Testing / Demo Only:** These fictional accounts live in a temporary Neon PostgreSQL testing database slated for truncation before production launch.  
> **Default Password (all seeded accounts):** `Demo@2026` *(override via `SEED_DEMO_PASSWORD` env var when seeding)*  
> **Dynamic Dates:** Seeded relative to today in `Asia/Kolkata` (IST) so *Due Today*, *Due This Week*, *Upcoming*, *Partially Paid*, *Overdue*, and *Closed* states always stay realistic.  
> **Before Production Launch:** Run `npm run db:truncate-demo -- --confirm-truncate` (see below), remove demo accounts, and rotate database credentials in `backend/.env`.

---

## 1. Platform & Staff Accounts

| Role | Lender | Branch | Login (Email) | Password | Purpose |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Super Admin** (`platform_super_admin`) | Platform-wide (all lenders) | `CHN-01` (base org) | `superadmin@financepro.demo` | `Demo@2026` | Cross-org platform dashboard & governance |
| **Lender Admin** (`business_owner`) | Kaveri Finance Pvt Ltd | Chennai Main (`CHN-01`) | `admin.kaveri@financepro.demo` | `Demo@2026` | Personal & consumer loans (Monthly EMI) |
| **Collector** (`collection_agent`) | Kaveri Finance Pvt Ltd | Chennai Main (`CHN-01`) | `collector.kaveri@financepro.demo` | `Demo@2026` | Field collections, cash handovers & reminders |
| **Lender Admin** (`business_owner`) | Kongu Business Capital | Coimbatore Main (`CBE-01`) | `admin.kongu@financepro.demo` | `Demo@2026` | Business & MSME working capital (Monthly / Weekly) |
| **Collector** (`collection_agent`) | Kongu Business Capital | Coimbatore Main (`CBE-01`) | `collector.kongu@financepro.demo` | `Demo@2026` | Field collections & pending loan request review |
| **Lender Admin** (`business_owner`) | Meenakshi Gold & Asset Finance | Madurai Main (`MDU-01`) | `admin.meenakshi@financepro.demo` | `Demo@2026` | Gold & secured asset loans (collateral tracking) |
| **Collector** (`collection_agent`) | Meenakshi Gold & Asset Finance | Madurai Main (`MDU-01`) | `collector.meenakshi@financepro.demo` | `Demo@2026` | Gold loan collections & collateral releases |
| **Lender Admin** (`business_owner`) | Thamirabarani Microfin | Tirunelveli Main (`TEN-01`) | `admin.thamirabarani@financepro.demo` | `Demo@2026` | Micro & small trade loans (Weekly / Daily) |
| **Collector** (`collection_agent`) | Thamirabarani Microfin | Tirunelveli Main (`TEN-01`) | `collector.thamirabarani@financepro.demo` | `Demo@2026` | Overdue weekly collections & follow-up calls |

---

## 2. Borrower / Customer Test Accounts (Unified Customer Portal)

| Account Type | Name | Login (Email / Phone) | Password | What to Test |
| :--- | :--- | :--- | :--- | :--- |
| **Hero Customer** *(direct login, `must_change_password: false`)* | Karthik Rajan | `karthik@demo.financepro.local` / `9840900001` | `Demo@2026` | Multi-lender portfolio across **all 4 lenders**:<br>• `KAV-LN-2026-101` (Kaveri) — **Active** Personal Loan (Monthly, 3 paid, 9 upcoming)<br>• `KBC-LN-2026-201` (Kongu) — **Partially Paid** current EMI (Monthly, 2 paid, #3 50% paid)<br>• `TMF-LN-2026-401` (Thamirabarani) — **Overdue** Weekly Micro Loan (earlier 4 paid, recent dues overdue)<br>• `MGF-LN-2026-301` (Meenakshi) — **Closed** Gold Loan (6/6 paid, collateral released)<br>• **Requests:** 1 **Pending** (Kongu `₹75,000`) + 1 **Rejected** (Kaveri `₹3,00,000` with reason note) |
| **Fresh Customer** *(`must_change_password: true`)* | Priya Dharshini | `priya@demo.financepro.local` / `9840900002` | `Demo@2026` | First-login forced password-change flow (`KAV-LN-2026-102` active at Kaveri + pending Gold Loan request at Meenakshi) |
| **Phone-Only Customer** *(`email: null`)* | Senthil Kumar | `9840900003` *(no email)* | `Demo@2026` | Phone-only login & null-email UI safety (`KBC-LN-2026-202` active at Kongu + approved handover confirmation request at Thamirabarani) |

### Representative Overlapping / Regular Customers (Staff Views)
*14 additional regular customers are seeded across the 4 lenders (see `backend/scripts/seedDemo.js` for the full list).*

- **Anitha Krishnan** (`9840901001`) — overlaps across **Kaveri** (`KAV-LN-2026-103`, collected today) & **Kongu** (`KBC-LN-2026-203`, due this week).
- **Lakshmi Narayanan** (`9840902002`) — overlaps across **Kongu** (`KBC-LN-2026-205`, partially paid) & **Meenakshi** (`MGF-LN-2026-303`, pledged gold loan).
- **Rajeshwari V** (`9840903002`) — overlaps across **Meenakshi** (`MGF-LN-2026-304`, overdue ~5 days) & **Thamirabarani** (`TMF-LN-2026-404`, active weekly).

---

## 3. Quick DB Commands (`backend/`)

Connection string (`DATABASE_URL`) is read exclusively from `backend/.env` (gitignored).

```bash
# Run migrations + seed demo data (skips if demo markers already exist)
cd backend && npm run seed:demo

# Wipe user-data tables and re-seed fresh with today's IST dates
cd backend && npm run seed:demo -- --reset

# Safely wipe ALL demo/user-data tables before production launch
# (refuses when NODE_ENV=production or without --confirm-truncate)
cd backend && npm run db:truncate-demo -- --confirm-truncate --host-match=ep-jolly-poetry
```
