-- Down migration for Customer Self-Login, Multi-Lender Discovery, and Loan Request Marketplace

DROP INDEX IF EXISTS idx_customer_claim_codes_lookup;
DROP INDEX IF EXISTS idx_loan_requests_account;
DROP INDEX IF EXISTS idx_loan_requests_org_status;
DROP INDEX IF EXISTS idx_lender_dir_listed_pincode;
DROP INDEX IF EXISTS idx_lender_dir_listed_city;
DROP INDEX IF EXISTS idx_customer_org_links_org;
DROP INDEX IF EXISTS idx_customer_org_links_account;

DROP TABLE IF EXISTS loan_requests;
DROP TABLE IF EXISTS lender_directory_profiles;
DROP TABLE IF EXISTS customer_claim_codes;
DROP TABLE IF EXISTS customer_org_links;
DROP TABLE IF EXISTS customer_accounts;
