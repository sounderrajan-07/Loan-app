-- Customer Self-Login (Email + Password), Multi-Lender Discovery, and Loan Request Marketplace

CREATE TABLE IF NOT EXISTS customer_accounts (
  id SERIAL PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  city TEXT,
  area TEXT,
  pincode TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customer_org_links (
  id SERIAL PRIMARY KEY,
  customer_account_id INTEGER NOT NULL REFERENCES customer_accounts(id) ON DELETE CASCADE,
  organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (customer_account_id, organization_id),
  UNIQUE (organization_id, customer_id)
);

CREATE TABLE IF NOT EXISTS lender_directory_profiles (
  id SERIAL PRIMARY KEY,
  organization_id INTEGER NOT NULL UNIQUE REFERENCES organizations(id) ON DELETE CASCADE,
  is_listed BOOLEAN NOT NULL DEFAULT true,
  is_verified BOOLEAN NOT NULL DEFAULT false,
  display_name TEXT NOT NULL,
  area TEXT,
  city TEXT NOT NULL,
  pincode TEXT NOT NULL,
  address TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  loan_types JSONB NOT NULL DEFAULT '[]'::jsonb,
  min_amount NUMERIC(14,2),
  max_amount NUMERIC(14,2),
  indicative_rate_note TEXT,
  working_hours TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS loan_requests (
  id SERIAL PRIMARY KEY,
  customer_account_id INTEGER NOT NULL REFERENCES customer_accounts(id) ON DELETE CASCADE,
  organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  requested_amount NUMERIC(14,2) NOT NULL CHECK (requested_amount > 0),
  tenure_months INTEGER NOT NULL CHECK (tenure_months > 0),
  loan_type TEXT NOT NULL,
  purpose TEXT,
  monthly_income NUMERIC(14,2) CHECK (monthly_income IS NULL OR monthly_income >= 0),
  employment_type TEXT,
  customer_city TEXT,
  customer_area TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  lender_note TEXT,
  converted_customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
  converted_loan_id INTEGER REFERENCES loans(id) ON DELETE SET NULL,
  reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  disbursed_amount NUMERIC(14,2) CHECK (disbursed_amount IS NULL OR disbursed_amount > 0),
  disbursement_mode TEXT CHECK (disbursement_mode IS NULL OR disbursement_mode IN ('upi', 'cash')),
  utr_ref TEXT,
  handover_note TEXT,
  proof_file_name TEXT,
  proof_mime_type TEXT,
  disbursed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  disbursed_at TIMESTAMPTZ,
  handover_status TEXT NOT NULL DEFAULT 'not_disbursed' CHECK (handover_status IN ('not_disbursed', 'pending_confirmation', 'confirmed')),
  customer_confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customer_org_links_account
  ON customer_org_links (customer_account_id);

CREATE INDEX IF NOT EXISTS idx_customer_org_links_org
  ON customer_org_links (organization_id);

CREATE INDEX IF NOT EXISTS idx_lender_dir_listed_city
  ON lender_directory_profiles (is_listed, LOWER(city));

CREATE INDEX IF NOT EXISTS idx_lender_dir_listed_pincode
  ON lender_directory_profiles (is_listed, pincode);

CREATE INDEX IF NOT EXISTS idx_loan_requests_org_status
  ON loan_requests (organization_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_loan_requests_account
  ON loan_requests (customer_account_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_loan_requests_unique_pending
  ON loan_requests (customer_account_id, organization_id, LOWER(loan_type))
  WHERE status = 'pending';
