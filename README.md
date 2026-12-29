# FinancePro — Enterprise Loan Management (PERN: PostgreSQL + Express + React + Node.js)

Bilingual (**English & Tamil / தமிழ்**) enterprise loan management and borrower communication platform designed for small-scale lenders and private finance businesses operating in **INR (₹)**.

## Architecture & Tech Stack
- **Database:** PostgreSQL (`backend/src/db/schema.sql`), with automatic `pg-mem` PostgreSQL-compatible fallback when `DB_MODE=auto` and no local PostgreSQL server is running.
- **Backend:** Node.js + Express + `pg` + JWT authentication (`backend/`).
- **Frontend:** React 18 + Vite + Lucide Icons + FinancePro Design System (`frontend/`).

## Key Features
1. **Strict Financial Precision:** Indian Rupee (`₹`) with Indian comma grouping (`₹12,45,000`), always separating **Principal**, **Interest**, and **Total Outstanding**.
2. **Full Bilingual UI (`EN | தமிழ்`):** Uses **Inter** + **Noto Sans Tamil** with generous `1.6x` line height.
3. **Smart Bilingual Communication Hub:**
   - Generate Polite, Firm Overdue, Final Notice, or Payment Receipt messages in **English**, **Tamil**, or **Bilingual**.
   - 1-click **Send via WhatsApp** (`wa.me` deep link), **Copy Text**, and **Log Communication** (WhatsApp, Phone Call, SMS, In-Person).
   - **Promise-to-Pay (PTP) Tracker:** Schedule follow-ups when borrowers promise a payment date & amount, and track Pending / Fulfilled / Broken promises.
4. **Live Amortization & EMI Simulator:** Compare Reducing Balance vs Flat Rate (`% p.a.` or `% / month`).
5. **Payment Recording & Bilingual Receipts:** Auto-allocates payments across interest and principal, updates loan status, and generates a shareable bilingual receipt.

## Running Locally

### 1. Configure PostgreSQL (Optional for Demo, Required for Production)
Create a PostgreSQL database `financepro` and update `backend/.env`:
```env
DATABASE_URL=postgresql://postgres:yourpassword@localhost:5432/financepro
DB_MODE=postgres
```
*(Leave `DB_MODE=auto` to run immediately using the embedded PostgreSQL engine if local Postgres is not installed yet.)*

### 2. Run Migrations, Seed Demo Roles & Start Backend (`http://localhost:5000`)
```bash
cd backend
npm install
npm run db:migrate
npm run db:seed
npm test
npm start
```

### 3. Start Frontend (`http://localhost:5173`)
```bash
cd frontend
npm install
npm run dev
```

### Demo Credentials & Documentation
- **Default Demo Password (all seeded accounts):** `Demo@2026`
- **Super Admin:** `superadmin@financepro.demo` / `Demo@2026`
- **Lender Admin (Kaveri Finance):** `admin.kaveri@financepro.demo` / `Demo@2026`
- **Hero Customer:** `karthik@demo.financepro.local` / `Demo@2026`
- **Full multi-role demo account list:** See [CREDENTIALS.md](CREDENTIALS.md)
- **Product Requirements & Progress Handoff:** See [PRODUCT_REQUIREMENTS.md](file:///home/spix/FinancePro/PRODUCT_REQUIREMENTS.md) and [PROGRESS.md](file:///home/spix/FinancePro/PROGRESS.md)
