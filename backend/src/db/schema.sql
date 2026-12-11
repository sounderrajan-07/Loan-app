-- FinancePro Enterprise Loan Management - PostgreSQL Schema

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(32) NOT NULL DEFAULT 'manager',
  branch_name VARCHAR(120) DEFAULT 'Chennai Main Branch',
  preferred_lang VARCHAR(8) DEFAULT 'en',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS customers (
  id SERIAL PRIMARY KEY,
  customer_code VARCHAR(32) UNIQUE NOT NULL,
  full_name VARCHAR(150) NOT NULL,
  tamil_name VARCHAR(150),
  phone VARCHAR(20) NOT NULL,
  whatsapp_number VARCHAR(20),
  email VARCHAR(160),
  address TEXT,
  city VARCHAR(80) DEFAULT 'Chennai',
  kyc_type VARCHAR(40) DEFAULT 'Aadhaar',
  kyc_number VARCHAR(64),
  kyc_verified BOOLEAN DEFAULT FALSE,
  preferred_language VARCHAR(16) DEFAULT 'ta',
  trust_score INTEGER DEFAULT 85,
  notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS loans (
  id SERIAL PRIMARY KEY,
  loan_number VARCHAR(32) UNIQUE NOT NULL,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  loan_type VARCHAR(50) NOT NULL DEFAULT 'Business Loan',
  principal_amount NUMERIC(14, 2) NOT NULL,
  interest_rate NUMERIC(6, 2) NOT NULL,
  rate_period VARCHAR(16) NOT NULL DEFAULT 'annual', -- 'annual' | 'monthly'
  interest_type VARCHAR(20) NOT NULL DEFAULT 'reducing', -- 'reducing' | 'flat'
  tenure_months INTEGER NOT NULL,
  emi_amount NUMERIC(14, 2) NOT NULL,
  total_interest NUMERIC(14, 2) NOT NULL,
  principal_paid NUMERIC(14, 2) NOT NULL DEFAULT 0,
  interest_paid NUMERIC(14, 2) NOT NULL DEFAULT 0,
  disbursement_date DATE NOT NULL,
  next_due_date DATE,
  status VARCHAR(24) NOT NULL DEFAULT 'active', -- 'active' | 'overdue' | 'closed' | 'partially_paid'
  collateral_note TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS repayment_schedule (
  id SERIAL PRIMARY KEY,
  loan_id INTEGER NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  installment_no INTEGER NOT NULL,
  due_date DATE NOT NULL,
  principal_due NUMERIC(14, 2) NOT NULL,
  interest_due NUMERIC(14, 2) NOT NULL,
  total_due NUMERIC(14, 2) NOT NULL,
  principal_paid NUMERIC(14, 2) NOT NULL DEFAULT 0,
  interest_paid NUMERIC(14, 2) NOT NULL DEFAULT 0,
  status VARCHAR(24) NOT NULL DEFAULT 'upcoming', -- 'paid' | 'upcoming' | 'overdue' | 'partially_paid'
  paid_date DATE
);

CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  receipt_number VARCHAR(32) UNIQUE NOT NULL,
  loan_id INTEGER NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  amount NUMERIC(14, 2) NOT NULL,
  principal_component NUMERIC(14, 2) NOT NULL DEFAULT 0,
  interest_component NUMERIC(14, 2) NOT NULL DEFAULT 0,
  payment_mode VARCHAR(32) NOT NULL DEFAULT 'UPI', -- 'UPI' | 'Cash' | 'NEFT' | 'Cheque'
  reference_no VARCHAR(80),
  payment_date DATE NOT NULL,
  notes TEXT,
  recorded_by INTEGER REFERENCES users(id),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS communications (
  id SERIAL PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  loan_id INTEGER REFERENCES loans(id) ON DELETE SET NULL,
  channel VARCHAR(24) NOT NULL, -- 'WhatsApp' | 'Phone Call' | 'SMS' | 'In-Person'
  direction VARCHAR(16) NOT NULL DEFAULT 'outbound', -- 'outbound' | 'inbound'
  language VARCHAR(16) NOT NULL DEFAULT 'ta', -- 'en' | 'ta' | 'bilingual'
  tone VARCHAR(24) DEFAULT 'polite', -- 'polite' | 'firm' | 'final' | 'receipt'
  message_text TEXT NOT NULL,
  outcome VARCHAR(40) DEFAULT 'Sent', -- 'Sent' | 'Promise to Pay' | 'Requested Extension' | 'No Answer' | 'Paid' | 'Disputed'
  staff_name VARCHAR(120) DEFAULT 'Arjun Kumar',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS promise_to_pay (
  id SERIAL PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  loan_id INTEGER NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  promised_amount NUMERIC(14, 2) NOT NULL,
  promised_date DATE NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'pending', -- 'pending' | 'fulfilled' | 'broken'
  notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
