import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { initDatabase, seedOrganizationRoles, seedDefaultLoanProducts, getDbEngine } from '../src/db/index.js';
import { calculateLoanSchedule } from '../src/utils/loanMath.js';

const STAFF_PASSWORD = 'Password@123';
const PORTAL_TEMP_PASSWORD = 'Temp@1234';

const MODE_MODULES = {
  solo: ['dashboard', 'customers', 'loans', 'payments', 'calculator', 'communications', 'reports', 'settings'],
  small: ['dashboard', 'customers', 'loans', 'payments', 'calculator', 'communications', 'reports', 'audit', 'settings'],
  medium: ['dashboard', 'customers', 'loans', 'payments', 'calculator', 'communications', 'reports', 'branches', 'audit', 'settings'],
  enterprise: ['dashboard', 'customers', 'loans', 'payments', 'calculator', 'communications', 'reports', 'branches', 'audit', 'settings'],
};

async function createOrg(pool, { name, slug, operating_mode, phone, address, receipt_prefix }) {
  const res = await pool.query(
    `INSERT INTO organizations (name, slug, operating_mode, enabled_modules, currency, locale, status, phone, address, receipt_prefix)
     VALUES ($1, $2, $3, $4::jsonb, 'INR', 'en', 'active', $5, $6, $7)
     RETURNING *`,
    [name, slug, operating_mode, JSON.stringify(MODE_MODULES[operating_mode]), phone, address, receipt_prefix]
  );
  return res.rows[0];
}

async function createBranch(pool, orgId, { name, code }) {
  const res = await pool.query(
    `INSERT INTO branches (organization_id, name, code, is_active)
     VALUES ($1, $2, $3, TRUE)
     RETURNING *`,
    [orgId, name, code]
  );
  return res.rows[0];
}

async function createUser(pool, { organizationId, branchId, branchName, name, email, passwordHash, roleObj, userRoleLabel }) {
  const res = await pool.query(
    `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role, branch_name, preferred_lang, is_active)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'en', TRUE)
     RETURNING *`,
    [organizationId, branchId, name, email, passwordHash, userRoleLabel || roleObj.slug, branchName]
  );
  const user = res.rows[0];
  await pool.query(
    `INSERT INTO user_roles (organization_id, user_id, role_id, branch_id, expires_at)
     VALUES ($1, $2, $3, $4, NULL)`,
    [organizationId, user.id, roleObj.id, branchId]
  );
  return user;
}

async function createCustomer(pool, data) {
  const res = await pool.query(
    `INSERT INTO customers
     (organization_id, branch_id, assigned_to, created_by, customer_code, full_name, tamil_name, phone, whatsapp_number, email, address, city, kyc_type, kyc_number, kyc_verified, preferred_language, trust_score, notes, is_active)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,TRUE)
     RETURNING *`,
    [
      data.organization_id,
      data.branch_id,
      data.assigned_to,
      data.created_by,
      data.customer_code,
      data.full_name,
      data.tamil_name || '',
      data.phone,
      data.phone,
      data.email || '',
      data.address || '',
      data.city,
      data.kyc_type || 'Aadhaar',
      data.kyc_number || 'XXXX-XXXX-1000',
      Boolean(data.kyc_verified),
      data.preferred_language || 'ta',
      data.trust_score ?? 85,
      data.notes || '',
    ]
  );
  const customer = res.rows[0];

  await pool.query(
    `INSERT INTO customer_verifications
     (organization_id, customer_id, check_type, status, verified_by, verified_at, notes)
     VALUES ($1, $2, 'kyc_id', $3, $4, $5, $6)`,
    [
      data.organization_id,
      customer.id,
      data.kyc_verified ? 'verified' : 'pending',
      data.kyc_verified ? data.created_by : null,
      data.kyc_verified ? new Date() : null,
      data.kyc_verified ? 'Aadhaar & PAN verified at branch' : 'Awaiting KYC document verification',
    ]
  );

  return customer;
}

async function createPortalAccount(pool, { organizationId, customerId, fullName, city = null, phone, passwordHash, mustChangePassword = true }) {
  const { rows } = await pool.query(
    `INSERT INTO customer_accounts
     (full_name, email, phone, password_hash, city, must_change_password, is_active)
     VALUES ($1, NULL, $2, $3, $4, $5, TRUE)
     ON CONFLICT (phone) DO UPDATE SET
       full_name = EXCLUDED.full_name,
       password_hash = EXCLUDED.password_hash,
       city = COALESCE(EXCLUDED.city, customer_accounts.city),
       must_change_password = EXCLUDED.must_change_password,
       is_active = TRUE,
       updated_at = CURRENT_TIMESTAMP
     RETURNING id`,
    [fullName, phone, passwordHash, city, mustChangePassword]
  );
  await pool.query(
    `INSERT INTO customer_org_links (customer_account_id, organization_id, customer_id)
     VALUES ($1, $2, $3)
     ON CONFLICT DO NOTHING`,
    [rows[0].id, organizationId, customerId]
  );
}

async function createLoan(pool, data) {
  const stage = data.pipeline_stage || 'active';
  const isPreDisbursement = stage === 'enquiry' || stage === 'verification' || stage === 'application';

  const calc = calculateLoanSchedule({
    principal: data.principal_amount,
    interestRate: data.interest_rate,
    ratePeriod: data.rate_period || 'annual',
    interestType: data.interest_type || 'reducing',
    tenureMonths: data.tenure_months,
    disbursementDate: data.disbursement_date,
  });

  const paidCount = isPreDisbursement ? 0 : (data.paid_count || 0);
  const overdueCount = isPreDisbursement ? 0 : (data.overdue_count || 0);
  let principalPaid = 0;
  let interestPaid = 0;
  let nextDueDate = null;

  calc.schedule.forEach((row, idx) => {
    if (idx < paidCount) {
      principalPaid = +(principalPaid + row.principal_due).toFixed(2);
      interestPaid = +(interestPaid + row.interest_due).toFixed(2);
    } else if (!nextDueDate) {
      nextDueDate = row.due_date;
    }
  });

  let status = 'active';
  if (isPreDisbursement) {
    status = 'active';
  } else if (overdueCount > 0) {
    status = 'overdue';
  } else if (paidCount >= calc.schedule.length) {
    status = 'closed';
  }

  const processingFee = +((data.principal_amount * 1) / 100).toFixed(2);

  const loanRes = await pool.query(
    `INSERT INTO loans
     (organization_id, branch_id, assigned_to, product_id, loan_number, customer_id, loan_type, principal_amount, interest_rate, rate_period, interest_type, tenure_months, emi_amount, total_interest, principal_paid, interest_paid, disbursement_date, next_due_date, status, pipeline_stage, processing_fee, approved_by, approved_at, disbursed_at, closed_at, collateral_note, created_by, current_term_version)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,1)
     RETURNING *`,
    [
      data.organization_id,
      data.branch_id,
      data.assigned_to,
      data.product_id || null,
      data.loan_number,
      data.customer_id,
      data.loan_type,
      data.principal_amount,
      data.interest_rate,
      data.rate_period || 'annual',
      data.interest_type || 'reducing',
      data.tenure_months,
      calc.emi_amount,
      calc.total_interest,
      principalPaid,
      interestPaid,
      data.disbursement_date,
      nextDueDate,
      status,
      status === 'closed' ? 'closed' : stage,
      processingFee,
      isPreDisbursement ? null : data.approved_by,
      isPreDisbursement ? null : new Date(),
      isPreDisbursement ? null : new Date(),
      status === 'closed' ? new Date() : null,
      data.collateral_note || '',
      data.created_by,
    ]
  );
  const loan = loanRes.rows[0];

  await pool.query(
    `INSERT INTO loan_term_versions
     (organization_id, loan_id, version_number, principal, interest_rate, interest_method, repayment_frequency, tenure, processing_fee, total_payable, schedule_snapshot, approved_by, reason)
     VALUES ($1,$2,1,$3,$4,$5,'monthly',$6,$7,$8,$9::jsonb,$10,$11)`,
    [
      data.organization_id,
      loan.id,
      data.principal_amount,
      data.interest_rate,
      data.interest_type || 'reducing',
      data.tenure_months,
      processingFee,
      +(data.principal_amount + calc.total_interest).toFixed(2),
      JSON.stringify(calc.schedule),
      isPreDisbursement ? null : data.approved_by,
      'Initial sanctioned loan terms',
    ]
  );

  if (!isPreDisbursement) {
    for (let i = 0; i < calc.schedule.length; i += 1) {
      const row = calc.schedule[i];
      let rowStatus = 'upcoming';
      let pPaid = 0;
      let iPaid = 0;
      let paidDate = null;

      if (i < paidCount) {
        rowStatus = 'paid';
        pPaid = row.principal_due;
        iPaid = row.interest_due;
        paidDate = row.due_date;
      } else if (i < paidCount + overdueCount) {
        rowStatus = 'overdue';
      }

      await pool.query(
        `INSERT INTO repayment_schedule
         (organization_id, loan_id, installment_no, due_date, principal_due, interest_due, total_due, principal_paid, interest_paid, status, paid_date)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          data.organization_id,
          loan.id,
          row.installment_no,
          row.due_date,
          row.principal_due,
          row.interest_due,
          row.total_due,
          pPaid,
          iPaid,
          rowStatus,
          paidDate,
        ]
      );
    }

    if (paidCount > 0 && data.receipt_number) {
      const firstPaid = calc.schedule[0];
      await pool.query(
        `INSERT INTO payments
         (organization_id, branch_id, receipt_number, loan_id, customer_id, amount, principal_component, interest_component, allocation_penalty, allocation_interest, allocation_principal, status, payment_mode, reference_no, payment_date, notes, recorded_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,0,$8,$7,'completed',$9,$10,$11,$12,$13)`,
        [
          data.organization_id,
          data.branch_id,
          data.receipt_number,
          loan.id,
          data.customer_id,
          +(principalPaid + interestPaid).toFixed(2),
          principalPaid,
          interestPaid,
          data.payment_mode || 'UPI',
          `${data.payment_mode || 'UPI'}/${data.receipt_number}`,
          firstPaid.due_date,
          `Collected ${paidCount} installment(s)`,
          data.assigned_to,
        ]
      );
    }
  }

  return loan;
}

async function run() {
  const pool = await initDatabase();
  const staffHash = await bcrypt.hash(STAFF_PASSWORD, 10);
  const portalHash = await bcrypt.hash(PORTAL_TEMP_PASSWORD, 10);

  console.log(`[Seed] Connected to ${getDbEngine()}. Truncating tenant & operational tables...`);

  await pool.query(`
    TRUNCATE TABLE
      audit_logs,
      promise_to_pay,
      communications,
      payments,
      repayment_schedule,
      loan_term_versions,
      loan_collateral,
      loans,
      customer_org_links,
      customer_verifications,
      customer_relationships,
      customers,
      loan_products,
      user_roles,
      users,
      role_permissions,
      roles,
      branches,
      organizations
    RESTART IDENTITY CASCADE
  `);

  const portalLogins = [];

  // =========================================================================
  // ORG 1: Kaveri Finance Pvt Ltd (MEDIUM, 2 Branches: Chennai Main, Cuddalore)
  // =========================================================================
  const kaveri = await createOrg(pool, {
    name: 'Kaveri Finance Pvt Ltd',
    slug: 'kaveri-finance',
    operating_mode: 'medium',
    phone: '9840123456',
    address: '42 Anna Salai, Teynampet, Chennai 600018',
    receipt_prefix: 'KAV',
  });
  const kavChn = await createBranch(pool, kaveri.id, { name: 'Chennai Main Branch', code: 'CHN-01' });
  const kavCud = await createBranch(pool, kaveri.id, { name: 'Cuddalore Branch', code: 'CUD-01' });
  const kavRoles = await seedOrganizationRoles(pool, kaveri.id);
  const kavProducts = await seedDefaultLoanProducts(pool, kaveri.id);

  // Platform Super Admin (1)
  const superAdmin = await createUser(pool, {
    organizationId: kaveri.id,
    branchId: kavChn.id,
    branchName: kavChn.name,
    name: 'Platform Super Admin',
    email: 'superadmin@financepro.in',
    passwordHash: staffHash,
    roleObj: kavRoles.business_owner,
    userRoleLabel: 'platform_super_admin',
  });

  const kavOwner = await createUser(pool, {
    organizationId: kaveri.id,
    branchId: kavChn.id,
    branchName: kavChn.name,
    name: 'Arjun Kumar',
    email: 'owner@kaveri.in',
    passwordHash: staffHash,
    roleObj: kavRoles.business_owner,
  });
  const kavMgrChn = await createUser(pool, {
    organizationId: kaveri.id,
    branchId: kavChn.id,
    branchName: kavChn.name,
    name: 'Karthik Subramanian',
    email: 'manager.chn@kaveri.in',
    passwordHash: staffHash,
    roleObj: kavRoles.branch_manager,
  });
  const kavMgrCud = await createUser(pool, {
    organizationId: kaveri.id,
    branchId: kavCud.id,
    branchName: kavCud.name,
    name: 'Divya Bharathi',
    email: 'manager.cud@kaveri.in',
    passwordHash: staffHash,
    roleObj: kavRoles.branch_manager,
  });
  const kavOffChn = await createUser(pool, {
    organizationId: kaveri.id,
    branchId: kavChn.id,
    branchName: kavChn.name,
    name: 'Vignesh Raja',
    email: 'officer.chn@kaveri.in',
    passwordHash: staffHash,
    roleObj: kavRoles.loan_officer,
  });
  const kavOffCud = await createUser(pool, {
    organizationId: kaveri.id,
    branchId: kavCud.id,
    branchName: kavCud.name,
    name: 'Priya Dharshini',
    email: 'officer.cud@kaveri.in',
    passwordHash: staffHash,
    roleObj: kavRoles.loan_officer,
  });
  const kavAg1 = await createUser(pool, {
    organizationId: kaveri.id,
    branchId: kavChn.id,
    branchName: kavChn.name,
    name: 'Suresh Babu',
    email: 'agent1.chn@kaveri.in',
    passwordHash: staffHash,
    roleObj: kavRoles.collection_agent,
  });
  const kavAg2 = await createUser(pool, {
    organizationId: kaveri.id,
    branchId: kavChn.id,
    branchName: kavChn.name,
    name: 'Manikandan S',
    email: 'agent2.chn@kaveri.in',
    passwordHash: staffHash,
    roleObj: kavRoles.collection_agent,
  });
  const kavAg3 = await createUser(pool, {
    organizationId: kaveri.id,
    branchId: kavCud.id,
    branchName: kavCud.name,
    name: 'Prakash Raj',
    email: 'agent3.cud@kaveri.in',
    passwordHash: staffHash,
    roleObj: kavRoles.collection_agent,
  });
  await createUser(pool, {
    organizationId: kaveri.id,
    branchId: kavChn.id,
    branchName: kavChn.name,
    name: 'Lakshmi Narayanan',
    email: 'auditor@kaveri.in',
    passwordHash: staffHash,
    roleObj: kavRoles.auditor,
  });
  // Zero-activity staff user (can_hard_delete: true)
  await createUser(pool, {
    organizationId: kaveri.id,
    branchId: kavChn.id,
    branchName: kavChn.name,
    name: 'New Trainee Staff',
    email: 'newstaff@kaveri.in',
    passwordHash: staffHash,
    roleObj: kavRoles.loan_officer,
  });

  const kavCustData = [
    { code: 'KAV-C01', name: 'Muruganandam P', ta: 'முருகானந்தம் பி', phone: '9840112201', city: 'Chennai', branch: kavChn.id, agent: kavAg1.id, creator: kavOffChn.id, kyc: true, portal: true },
    { code: 'KAV-C02', name: 'Selvi Natarajan', ta: 'செல்வி நடராஜன்', phone: '9840112202', city: 'Chennai', branch: kavChn.id, agent: kavAg1.id, creator: kavOffChn.id, kyc: true, portal: true },
    { code: 'KAV-C03', name: 'Ramesh Kannan', ta: 'ரமேஷ் கண்ணன்', phone: '9840112203', city: 'Chennai', branch: kavChn.id, agent: kavAg2.id, creator: kavOffChn.id, kyc: true, portal: false },
    { code: 'KAV-C04', name: 'Anitha Krishnan', ta: 'அனிதா கிருஷ்ணன்', phone: '9840112204', city: 'Chennai', branch: kavChn.id, agent: kavAg2.id, creator: kavOffChn.id, kyc: false, portal: false },
    { code: 'KAV-C05', name: 'Velmurugan K', ta: 'வேல்முருகன் கே', phone: '9840112205', city: 'Cuddalore', branch: kavCud.id, agent: kavAg3.id, creator: kavOffCud.id, kyc: true, portal: false },
    { code: 'KAV-C06', name: 'Revathi Balasubramanian', ta: 'ரேவதி பாலசுப்ரமணியன்', phone: '9840112206', city: 'Cuddalore', branch: kavCud.id, agent: kavAg3.id, creator: kavOffCud.id, kyc: true, portal: false },
    { code: 'KAV-C07', name: 'Saravanan M', ta: 'சரவணன் எம்', phone: '9840112207', city: 'Cuddalore', branch: kavCud.id, agent: kavAg3.id, creator: kavOffCud.id, kyc: false, portal: false },
    // Zero-loan customer (can_hard_delete: true)
    { code: 'KAV-C08', name: 'Deepak Test Prospect', ta: 'தீபக்', phone: '9840112208', city: 'Chennai', branch: kavChn.id, agent: kavAg1.id, creator: kavOffChn.id, kyc: false, portal: false, zeroLoan: true },
  ];

  const kavCustomers = [];
  for (const c of kavCustData) {
    const cust = await createCustomer(pool, {
      organization_id: kaveri.id,
      branch_id: c.branch,
      assigned_to: c.agent,
      created_by: c.creator,
      customer_code: c.code,
      full_name: c.name,
      tamil_name: c.ta,
      phone: c.phone,
      city: c.city,
      kyc_verified: c.kyc,
    });
    kavCustomers.push(cust);
    if (c.portal) {
      await createPortalAccount(pool, {
        organizationId: kaveri.id,
        customerId: cust.id,
        fullName: cust.full_name,
        city: cust.city,
        phone: c.phone,
        passwordHash: portalHash,
        mustChangePassword: c.phone !== '9840112201',
      });
      portalLogins.push({ org: kaveri.name, name: cust.full_name, phone: c.phone, password: PORTAL_TEMP_PASSWORD });
    }
  }

  const kavMonthly = kavProducts.find((p) => p.repayment_frequency === 'monthly')?.id || kavProducts[0]?.id;
  await createLoan(pool, {
    organization_id: kaveri.id, branch_id: kavChn.id, assigned_to: kavAg1.id, created_by: kavOffChn.id, approved_by: kavMgrChn.id,
    product_id: kavMonthly, loan_number: 'KAV-LN-1001', customer_id: kavCustomers[0].id, loan_type: 'Business Loan',
    principal_amount: 150000, interest_rate: 18, tenure_months: 12, disbursement_date: '2026-08-01',
    paid_count: 3, overdue_count: 0, receipt_number: 'KAV-RCP-1001', payment_mode: 'UPI',
  });
  await createLoan(pool, {
    organization_id: kaveri.id, branch_id: kavChn.id, assigned_to: kavAg1.id, created_by: kavOffChn.id, approved_by: kavMgrChn.id,
    product_id: kavMonthly, loan_number: 'KAV-LN-1002', customer_id: kavCustomers[1].id, loan_type: 'Working Capital',
    principal_amount: 200000, interest_rate: 18, tenure_months: 12, disbursement_date: '2026-07-05',
    paid_count: 2, overdue_count: 2, receipt_number: 'KAV-RCP-1002', payment_mode: 'Cash',
  });
  await createLoan(pool, {
    organization_id: kaveri.id, branch_id: kavChn.id, assigned_to: kavAg2.id, created_by: kavOffChn.id, approved_by: kavMgrChn.id,
    product_id: kavMonthly, loan_number: 'KAV-LN-1003', customer_id: kavCustomers[2].id, loan_type: 'Personal Loan',
    principal_amount: 80000, interest_rate: 20, tenure_months: 6, disbursement_date: '2026-01-10',
    paid_count: 6, overdue_count: 0, receipt_number: 'KAV-RCP-1003', payment_mode: 'NEFT',
  });
  await createLoan(pool, {
    organization_id: kaveri.id, branch_id: kavChn.id, assigned_to: kavAg2.id, created_by: kavOffChn.id, approved_by: kavMgrChn.id,
    product_id: kavMonthly, loan_number: 'KAV-LN-1004', customer_id: kavCustomers[3].id, loan_type: 'Business Loan',
    principal_amount: 120000, interest_rate: 18, tenure_months: 12, disbursement_date: '2026-12-10',
    pipeline_stage: 'enquiry',
  });
  await createLoan(pool, {
    organization_id: kaveri.id, branch_id: kavCud.id, assigned_to: kavAg3.id, created_by: kavOffCud.id, approved_by: kavMgrCud.id,
    product_id: kavMonthly, loan_number: 'KAV-LN-1005', customer_id: kavCustomers[4].id, loan_type: 'Agri Trade Loan',
    principal_amount: 100000, interest_rate: 16, tenure_months: 12, disbursement_date: '2026-09-01',
    paid_count: 2, overdue_count: 1, receipt_number: 'KAV-RCP-1005', payment_mode: 'UPI',
  });
  await createLoan(pool, {
    organization_id: kaveri.id, branch_id: kavCud.id, assigned_to: kavAg3.id, created_by: kavOffCud.id, approved_by: kavMgrCud.id,
    product_id: kavMonthly, loan_number: 'KAV-LN-1006', customer_id: kavCustomers[5].id, loan_type: 'Shop Expansion',
    principal_amount: 250000, interest_rate: 18, tenure_months: 12, disbursement_date: '2026-12-12',
    pipeline_stage: 'verification',
  });

  // =========================================================================
  // ORG 2: Vaigai Microfinance (SMALL, 1 Branch: Madurai Main)
  // =========================================================================
  const vaigai = await createOrg(pool, {
    name: 'Vaigai Microfinance',
    slug: 'vaigai-finance',
    operating_mode: 'small',
    phone: '9842156789',
    address: '18 West Masi Street, Madurai 625001',
    receipt_prefix: 'VAI',
  });
  const vaiMdu = await createBranch(pool, vaigai.id, { name: 'Madurai Main Branch', code: 'MDU-01' });
  const vaiRoles = await seedOrganizationRoles(pool, vaigai.id);
  const vaiProducts = await seedDefaultLoanProducts(pool, vaigai.id);

  const vaiOwner = await createUser(pool, {
    organizationId: vaigai.id, branchId: vaiMdu.id, branchName: vaiMdu.name,
    name: 'Meenakshi Sundaram', email: 'owner@vaigai.in', passwordHash: staffHash, roleObj: vaiRoles.business_owner,
  });
  const vaiOff = await createUser(pool, {
    organizationId: vaigai.id, branchId: vaiMdu.id, branchName: vaiMdu.name,
    name: 'Pandian R', email: 'officer@vaigai.in', passwordHash: staffHash, roleObj: vaiRoles.loan_officer,
  });
  const vaiAg1 = await createUser(pool, {
    organizationId: vaigai.id, branchId: vaiMdu.id, branchName: vaiMdu.name,
    name: 'Senthil Kumar', email: 'agent1@vaigai.in', passwordHash: staffHash, roleObj: vaiRoles.collection_agent,
  });
  const vaiAg2 = await createUser(pool, {
    organizationId: vaigai.id, branchId: vaiMdu.id, branchName: vaiMdu.name,
    name: 'Balamurugan V', email: 'agent2@vaigai.in', passwordHash: staffHash, roleObj: vaiRoles.collection_agent,
  });

  const vaiCustSpecs = [
    { code: 'VAI-C01', name: 'Alagar Swamy', ta: 'அழகர் சாமி', phone: '9842111001', agent: vaiAg1.id, kyc: true, portal: true },
    { code: 'VAI-C02', name: 'Kalaiyarasi M', ta: 'கலையரசி எம்', phone: '9842111002', agent: vaiAg1.id, kyc: true, portal: false },
    { code: 'VAI-C03', name: 'Sundaravel P', ta: 'சுந்தரவேல் பி', phone: '9842111003', agent: vaiAg2.id, kyc: true, portal: false },
    { code: 'VAI-C04', name: 'Tamilselvi R', ta: 'தமிழ்செல்வி ஆர்', phone: '9842111004', agent: vaiAg2.id, kyc: false, portal: false },
    { code: 'VAI-C05', name: 'Chellapandi K', ta: 'செல்லபாண்டி கே', phone: '9842111005', agent: vaiAg1.id, kyc: true, portal: false },
  ];
  const vaiCustomers = [];
  for (const c of vaiCustSpecs) {
    const cust = await createCustomer(pool, {
      organization_id: vaigai.id, branch_id: vaiMdu.id, assigned_to: c.agent, created_by: vaiOff.id,
      customer_code: c.code, full_name: c.name, tamil_name: c.ta, phone: c.phone, city: 'Madurai', kyc_verified: c.kyc,
    });
    vaiCustomers.push(cust);
    if (c.portal) {
      await createPortalAccount(pool, {
        organizationId: vaigai.id,
        customerId: cust.id,
        fullName: cust.full_name,
        city: cust.city,
        phone: c.phone,
        passwordHash: portalHash,
        mustChangePassword: true,
      });
      portalLogins.push({ org: vaigai.name, name: cust.full_name, phone: c.phone, password: PORTAL_TEMP_PASSWORD });
    }
  }
  const vaiProdId = vaiProducts[0]?.id;
  await createLoan(pool, {
    organization_id: vaigai.id, branch_id: vaiMdu.id, assigned_to: vaiAg1.id, created_by: vaiOff.id, approved_by: vaiOwner.id,
    product_id: vaiProdId, loan_number: 'VAI-LN-2001', customer_id: vaiCustomers[0].id, loan_type: 'Micro Business',
    principal_amount: 50000, interest_rate: 18, tenure_months: 12, disbursement_date: '2026-08-10',
    paid_count: 3, overdue_count: 0, receipt_number: 'VAI-RCP-2001', payment_mode: 'Cash',
  });
  await createLoan(pool, {
    organization_id: vaigai.id, branch_id: vaiMdu.id, assigned_to: vaiAg1.id, created_by: vaiOff.id, approved_by: vaiOwner.id,
    product_id: vaiProdId, loan_number: 'VAI-LN-2002', customer_id: vaiCustomers[1].id, loan_type: 'Flower Market Loan',
    principal_amount: 35000, interest_rate: 20, tenure_months: 6, disbursement_date: '2026-08-15',
    paid_count: 1, overdue_count: 2, receipt_number: 'VAI-RCP-2002', payment_mode: 'UPI',
  });
  await createLoan(pool, {
    organization_id: vaigai.id, branch_id: vaiMdu.id, assigned_to: vaiAg2.id, created_by: vaiOff.id, approved_by: vaiOwner.id,
    product_id: vaiProdId, loan_number: 'VAI-LN-2003', customer_id: vaiCustomers[2].id, loan_type: 'Tailoring Unit',
    principal_amount: 60000, interest_rate: 18, tenure_months: 12, disbursement_date: '2026-09-01',
    paid_count: 2, overdue_count: 0, receipt_number: 'VAI-RCP-2003', payment_mode: 'UPI',
  });
  await createLoan(pool, {
    organization_id: vaigai.id, branch_id: vaiMdu.id, assigned_to: vaiAg2.id, created_by: vaiOff.id, approved_by: vaiOwner.id,
    product_id: vaiProdId, loan_number: 'VAI-LN-2004', customer_id: vaiCustomers[3].id, loan_type: 'Dairy Loan',
    principal_amount: 75000, interest_rate: 18, tenure_months: 12, disbursement_date: '2026-12-11',
    pipeline_stage: 'enquiry',
  });

  // =========================================================================
  // ORG 3: Kongu Capital Services (ENTERPRISE, 3 Branches: Coimbatore HQ, Salem, Erode)
  // =========================================================================
  const kongu = await createOrg(pool, {
    name: 'Kongu Capital Services',
    slug: 'kongu-capital',
    operating_mode: 'enterprise',
    phone: '9843011223',
    address: '120 Avinashi Road, Peelamedu, Coimbatore 641004',
    receipt_prefix: 'KNG',
  });
  const kngCbe = await createBranch(pool, kongu.id, { name: 'Coimbatore HQ', code: 'CBE-01' });
  const kngSlm = await createBranch(pool, kongu.id, { name: 'Salem Branch', code: 'SLM-01' });
  const kngErd = await createBranch(pool, kongu.id, { name: 'Erode Branch', code: 'ERD-01' });
  const kngRoles = await seedOrganizationRoles(pool, kongu.id);
  const kngProducts = await seedDefaultLoanProducts(pool, kongu.id);

  const kngOwner = await createUser(pool, {
    organizationId: kongu.id, branchId: kngCbe.id, branchName: kngCbe.name,
    name: 'Senthil Nathan', email: 'owner@kongucapital.in', passwordHash: staffHash, roleObj: kngRoles.business_owner,
  });
  const kngMgrCbe = await createUser(pool, {
    organizationId: kongu.id, branchId: kngCbe.id, branchName: kngCbe.name,
    name: 'Gowtham K', email: 'manager.cbe@kongucapital.in', passwordHash: staffHash, roleObj: kngRoles.branch_manager,
  });
  const kngMgrSlm = await createUser(pool, {
    organizationId: kongu.id, branchId: kngSlm.id, branchName: kngSlm.name,
    name: 'Nithya Sri', email: 'manager.slm@kongucapital.in', passwordHash: staffHash, roleObj: kngRoles.branch_manager,
  });
  const kngOffCbe = await createUser(pool, {
    organizationId: kongu.id, branchId: kngCbe.id, branchName: kngCbe.name,
    name: 'Aravindhan R', email: 'officer.cbe@kongucapital.in', passwordHash: staffHash, roleObj: kngRoles.loan_officer,
  });
  const kngOffErd = await createUser(pool, {
    organizationId: kongu.id, branchId: kngErd.id, branchName: kngErd.name,
    name: 'Kavitha M', email: 'officer.erd@kongucapital.in', passwordHash: staffHash, roleObj: kngRoles.loan_officer,
  });
  const kngAgCbe = await createUser(pool, {
    organizationId: kongu.id, branchId: kngCbe.id, branchName: kngCbe.name,
    name: 'Praveen Kumar', email: 'agent.cbe@kongucapital.in', passwordHash: staffHash, roleObj: kngRoles.collection_agent,
  });
  const kngAgSlm = await createUser(pool, {
    organizationId: kongu.id, branchId: kngSlm.id, branchName: kngSlm.name,
    name: 'Dinesh Babu', email: 'agent.slm@kongucapital.in', passwordHash: staffHash, roleObj: kngRoles.collection_agent,
  });
  const kngAgErd = await createUser(pool, {
    organizationId: kongu.id, branchId: kngErd.id, branchName: kngErd.name,
    name: 'Sathish Kumar', email: 'agent.erd@kongucapital.in', passwordHash: staffHash, roleObj: kngRoles.collection_agent,
  });
  await createUser(pool, {
    organizationId: kongu.id, branchId: kngCbe.id, branchName: kngCbe.name,
    name: 'Venkatesh Iyer', email: 'auditor@kongucapital.in', passwordHash: staffHash, roleObj: kngRoles.auditor,
  });

  const kngCustSpecs = [
    { code: 'KNG-C01', name: 'Palanisamy G', ta: 'பழனிசாமி ஜி', phone: '9843111001', city: 'Coimbatore', branch: kngCbe.id, agent: kngAgCbe.id, creator: kngOffCbe.id, kyc: true, portal: true },
    { code: 'KNG-C02', name: 'Bhuvaneshwari S', ta: 'புவனேஸ்வரி எஸ்', phone: '9843111002', city: 'Coimbatore', branch: kngCbe.id, agent: kngAgCbe.id, creator: kngOffCbe.id, kyc: true, portal: true },
    { code: 'KNG-C03', name: 'Chinnasamy K', ta: 'சின்னசாமி கே', phone: '9843111003', city: 'Coimbatore', branch: kngCbe.id, agent: kngAgCbe.id, creator: kngOffCbe.id, kyc: true, portal: false },
    { code: 'KNG-C04', name: 'Durairaj N', ta: 'துரைராஜ் என்', phone: '9843111004', city: 'Coimbatore', branch: kngCbe.id, agent: kngAgCbe.id, creator: kngOffCbe.id, kyc: false, portal: false },
    { code: 'KNG-C05', name: 'Elango V', ta: 'இளங்கோ வி', phone: '9843111005', city: 'Salem', branch: kngSlm.id, agent: kngAgSlm.id, creator: kngOffCbe.id, kyc: true, portal: false },
    { code: 'KNG-C06', name: 'Geetha Lakshmi', ta: 'கீதா லக்ஷ்மி', phone: '9843111006', city: 'Salem', branch: kngSlm.id, agent: kngAgSlm.id, creator: kngOffCbe.id, kyc: true, portal: false },
    { code: 'KNG-C07', name: 'Hariharan T', ta: 'ஹரிஹரன் டி', phone: '9843111007', city: 'Salem', branch: kngSlm.id, agent: kngAgSlm.id, creator: kngOffCbe.id, kyc: false, portal: false },
    { code: 'KNG-C08', name: 'Indira Devi', ta: 'இந்திரா தேவி', phone: '9843111008', city: 'Erode', branch: kngErd.id, agent: kngAgErd.id, creator: kngOffErd.id, kyc: true, portal: false },
    { code: 'KNG-C09', name: 'Jaganathan P', ta: 'ஜெகநாதன் பி', phone: '9843111009', city: 'Erode', branch: kngErd.id, agent: kngAgErd.id, creator: kngOffErd.id, kyc: true, portal: false },
    { code: 'KNG-C10', name: 'Karpagam R', ta: 'கற்பகம் ஆர்', phone: '9843111010', city: 'Erode', branch: kngErd.id, agent: kngAgErd.id, creator: kngOffErd.id, kyc: true, portal: false },
  ];
  const kngCustomers = [];
  for (const c of kngCustSpecs) {
    const cust = await createCustomer(pool, {
      organization_id: kongu.id, branch_id: c.branch, assigned_to: c.agent, created_by: c.creator,
      customer_code: c.code, full_name: c.name, tamil_name: c.ta, phone: c.phone, city: c.city, kyc_verified: c.kyc,
    });
    kngCustomers.push(cust);
    if (c.portal) {
      await createPortalAccount(pool, {
        organizationId: kongu.id,
        customerId: cust.id,
        fullName: cust.full_name,
        city: cust.city,
        phone: c.phone,
        passwordHash: portalHash,
        mustChangePassword: true,
      });
      portalLogins.push({ org: kongu.name, name: cust.full_name, phone: c.phone, password: PORTAL_TEMP_PASSWORD });
    }
  }
  const kngProdId = kngProducts[0]?.id;
  for (let i = 0; i < 8; i += 1) {
    const c = kngCustomers[i];
    const br = i < 4 ? kngCbe.id : i < 7 ? kngSlm.id : kngErd.id;
    const ag = i < 4 ? kngAgCbe.id : i < 7 ? kngAgSlm.id : kngAgErd.id;
    const mgr = i < 4 ? kngMgrCbe.id : kngMgrSlm.id;
    await createLoan(pool, {
      organization_id: kongu.id,
      branch_id: br,
      assigned_to: ag,
      created_by: kngOffCbe.id,
      approved_by: mgr,
      product_id: kngProdId,
      loan_number: `KNG-LN-${3001 + i}`,
      customer_id: c.id,
      loan_type: i % 2 === 0 ? 'Textile Machinery' : 'MSME Working Capital',
      principal_amount: 200000 + i * 50000,
      interest_rate: 16,
      tenure_months: 12,
      disbursement_date: '2026-08-01',
      paid_count: i === 6 ? 6 : i === 7 ? 0 : 3,
      overdue_count: i === 2 || i === 5 ? 1 : 0,
      pipeline_stage: i === 7 ? 'verification' : 'active',
      receipt_number: i < 7 ? `KNG-RCP-${3001 + i}` : null,
      payment_mode: i % 2 === 0 ? 'NEFT' : 'UPI',
    });
  }

  // =========================================================================
  // ORG 4: Nellai Quick Lend (SOLO, 1 Branch: Tirunelveli)
  // =========================================================================
  const nellai = await createOrg(pool, {
    name: 'Nellai Quick Lend',
    slug: 'nellai-lend',
    operating_mode: 'solo',
    phone: '9842677889',
    address: '9 South Bypass Road, Tirunelveli 627005',
    receipt_prefix: 'NEL',
  });
  const nelTen = await createBranch(pool, nellai.id, { name: 'Tirunelveli Main', code: 'TEN-01' });
  const nelRoles = await seedOrganizationRoles(pool, nellai.id);
  const nelProducts = await seedDefaultLoanProducts(pool, nellai.id);

  const nelOwner = await createUser(pool, {
    organizationId: nellai.id, branchId: nelTen.id, branchName: nelTen.name,
    name: 'Muthu Vel', email: 'owner@nellailend.in', passwordHash: staffHash, roleObj: nelRoles.business_owner,
  });
  const nelCustomers = [];
  for (let i = 0; i < 4; i += 1) {
    const cust = await createCustomer(pool, {
      organization_id: nellai.id, branch_id: nelTen.id, assigned_to: nelOwner.id, created_by: nelOwner.id,
      customer_code: `NEL-C0${i + 1}`,
      full_name: ['Esakki Muthu', 'Sornamuthu K', 'Petchiammal R', 'Sudalaimani P'][i],
      tamil_name: ['இசக்கி முத்து', 'சொர்ணமுத்து கே', 'பேச்சியம்மாள் ஆர்', 'சுடலைமணி பி'][i],
      phone: `984261100${i + 1}`,
      city: 'Tirunelveli',
      kyc_verified: i < 3,
    });
    nelCustomers.push(cust);
  }
  const nelProdId = nelProducts[0]?.id;
  for (let i = 0; i < 3; i += 1) {
    await createLoan(pool, {
      organization_id: nellai.id, branch_id: nelTen.id, assigned_to: nelOwner.id, created_by: nelOwner.id, approved_by: nelOwner.id,
      product_id: nelProdId, loan_number: `NEL-LN-${4001 + i}`, customer_id: nelCustomers[i].id,
      loan_type: 'Quick Trade Loan', principal_amount: 40000 + i * 20000, interest_rate: 20, tenure_months: 6,
      disbursement_date: '2026-09-01', paid_count: i === 2 ? 1 : 2, overdue_count: i === 1 ? 1 : 0,
      receipt_number: `NEL-RCP-${4001 + i}`, payment_mode: 'Cash',
    });
  }

  // =========================================================================
  // ORG 5: Chola Agri & Gold Finance (MEDIUM, 2 Branches: Thanjavur, Trichy)
  // =========================================================================
  const chola = await createOrg(pool, {
    name: 'Chola Agri & Gold Finance',
    slug: 'chola-finance',
    operating_mode: 'medium',
    phone: '9842455667',
    address: '55 Medical College Road, Thanjavur 613004',
    receipt_prefix: 'CHL',
  });
  const chlTnj = await createBranch(pool, chola.id, { name: 'Thanjavur Branch', code: 'TNJ-01' });
  const chlTry = await createBranch(pool, chola.id, { name: 'Trichy Branch', code: 'TRY-01' });
  const chlRoles = await seedOrganizationRoles(pool, chola.id);
  const chlProducts = await seedDefaultLoanProducts(pool, chola.id);

  const chlOwner = await createUser(pool, {
    organizationId: chola.id, branchId: chlTnj.id, branchName: chlTnj.name,
    name: 'Rajeshwari Devi', email: 'owner@cholafinance.in', passwordHash: staffHash, roleObj: chlRoles.business_owner,
  });
  const chlMgr = await createUser(pool, {
    organizationId: chola.id, branchId: chlTnj.id, branchName: chlTnj.name,
    name: 'Marimuthu S', email: 'manager.tnj@cholafinance.in', passwordHash: staffHash, roleObj: chlRoles.branch_manager,
  });
  const chlOffTnj = await createUser(pool, {
    organizationId: chola.id, branchId: chlTnj.id, branchName: chlTnj.name,
    name: 'Nandhini K', email: 'officer.tnj@cholafinance.in', passwordHash: staffHash, roleObj: chlRoles.loan_officer,
  });
  const chlOffTry = await createUser(pool, {
    organizationId: chola.id, branchId: chlTry.id, branchName: chlTry.name,
    name: 'Sriram V', email: 'officer.try@cholafinance.in', passwordHash: staffHash, roleObj: chlRoles.loan_officer,
  });
  const chlAgTnj = await createUser(pool, {
    organizationId: chola.id, branchId: chlTnj.id, branchName: chlTnj.name,
    name: 'Thangaraj M', email: 'agent.tnj@cholafinance.in', passwordHash: staffHash, roleObj: chlRoles.collection_agent,
  });
  const chlAgTry = await createUser(pool, {
    organizationId: chola.id, branchId: chlTry.id, branchName: chlTry.name,
    name: 'Kamaraj P', email: 'agent.try@cholafinance.in', passwordHash: staffHash, roleObj: chlRoles.collection_agent,
  });
  await createUser(pool, {
    organizationId: chola.id, branchId: chlTnj.id, branchName: chlTnj.name,
    name: 'Soundararajan R', email: 'auditor@cholafinance.in', passwordHash: staffHash, roleObj: chlRoles.auditor,
  });

  const chlCustSpecs = [
    { code: 'CHL-C01', name: 'Ponnusamy K', ta: 'பொன்னுசாமி கே', phone: '9842411001', city: 'Thanjavur', branch: chlTnj.id, agent: chlAgTnj.id, creator: chlOffTnj.id, kyc: true, portal: true },
    { code: 'CHL-C02', name: 'Valliappan S', ta: 'வள்ளியப்பன் எஸ்', phone: '9842411002', city: 'Thanjavur', branch: chlTnj.id, agent: chlAgTnj.id, creator: chlOffTnj.id, kyc: true, portal: false },
    { code: 'CHL-C03', name: 'Abirami N', ta: 'அபிராமி என்', phone: '9842411003', city: 'Thanjavur', branch: chlTnj.id, agent: chlAgTnj.id, creator: chlOffTnj.id, kyc: false, portal: false },
    { code: 'CHL-C04', name: 'Natarajan V', ta: 'நடராஜன் வி', phone: '9842411004', city: 'Trichy', branch: chlTry.id, agent: chlAgTry.id, creator: chlOffTry.id, kyc: true, portal: false },
    { code: 'CHL-C05', name: 'Maheswari D', ta: 'மகேஸ்வரி டி', phone: '9842411005', city: 'Trichy', branch: chlTry.id, agent: chlAgTry.id, creator: chlOffTry.id, kyc: true, portal: false },
    { code: 'CHL-C06', name: 'Sivakumar T', ta: 'சிவகுமார் டி', phone: '9842411006', city: 'Trichy', branch: chlTry.id, agent: chlAgTry.id, creator: chlOffTry.id, kyc: true, portal: false },
  ];
  const chlCustomers = [];
  for (const c of chlCustSpecs) {
    const cust = await createCustomer(pool, {
      organization_id: chola.id, branch_id: c.branch, assigned_to: c.agent, created_by: c.creator,
      customer_code: c.code, full_name: c.name, tamil_name: c.ta, phone: c.phone, city: c.city, kyc_verified: c.kyc,
    });
    chlCustomers.push(cust);
    if (c.portal) {
      await createPortalAccount(pool, {
        organizationId: chola.id,
        customerId: cust.id,
        fullName: cust.full_name,
        city: cust.city,
        phone: c.phone,
        passwordHash: portalHash,
        mustChangePassword: true,
      });
      portalLogins.push({ org: chola.name, name: cust.full_name, phone: c.phone, password: PORTAL_TEMP_PASSWORD });
    }
  }
  const chlProdId = chlProducts[0]?.id;
  for (let i = 0; i < 5; i += 1) {
    const br = i < 3 ? chlTnj.id : chlTry.id;
    const ag = i < 3 ? chlAgTnj.id : chlAgTry.id;
    const cr = i < 3 ? chlOffTnj.id : chlOffTry.id;
    await createLoan(pool, {
      organization_id: chola.id, branch_id: br, assigned_to: ag, created_by: cr, approved_by: chlMgr.id,
      product_id: chlProdId, loan_number: `CHL-LN-${5001 + i}`, customer_id: chlCustomers[i].id,
      loan_type: i % 2 === 0 ? 'Agri Equipment' : 'Gold Backed Business',
      principal_amount: 120000 + i * 30000, interest_rate: 15, tenure_months: 12,
      disbursement_date: '2026-08-20', paid_count: 2, overdue_count: i === 2 ? 1 : 0,
      receipt_number: `CHL-RCP-${5001 + i}`, payment_mode: 'UPI',
    });
  }

  // Seed initial platform audit logs across orgs
  const auditSeeds = [
    [kaveri.id, superAdmin.id, 'organization.onboard', 'organization', kaveri.id, 'Initial multi-tenant onboarding'],
    [vaigai.id, superAdmin.id, 'organization.onboard', 'organization', vaigai.id, 'Initial multi-tenant onboarding'],
    [kongu.id, superAdmin.id, 'organization.onboard', 'organization', kongu.id, 'Initial multi-tenant onboarding'],
    [nellai.id, superAdmin.id, 'organization.onboard', 'organization', nellai.id, 'Initial multi-tenant onboarding'],
    [chola.id, superAdmin.id, 'organization.onboard', 'organization', chola.id, 'Initial multi-tenant onboarding'],
  ];
  for (const [orgId, actorId, action, resType, resId, reason] of auditSeeds) {
    await pool.query(
      `INSERT INTO audit_logs (organization_id, actor_user_id, action, resource_type, resource_id, reason)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [orgId, actorId, action, resType, resId, reason]
    );
  }

  const summary = await pool.query(`
    SELECT
      (SELECT COUNT(*)::int FROM organizations) AS organizations,
      (SELECT COUNT(*)::int FROM branches) AS branches,
      (SELECT COUNT(*)::int FROM users WHERE role NOT IN ('platform_super_admin', 'super_admin')) AS staff_users,
      (SELECT COUNT(*)::int FROM customers) AS customers,
      (SELECT COUNT(*)::int FROM loans) AS loans,
      (SELECT COUNT(*)::int FROM payments) AS payments,
      (SELECT COUNT(*)::int FROM customer_accounts) AS portal_accounts,
      (SELECT COUNT(*)::int FROM customer_org_links) AS org_links
  `);

  console.log('[Seed] Fresh multi-tenant dataset seeded successfully:', summary.rows[0]);
  console.log('[Seed] Sample Customer Portal Logins:', portalLogins);
  await pool.end();
}

run().catch((err) => {
  console.error('[Seed] Failed:', err);
  process.exit(1);
});
