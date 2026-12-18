import express from 'express';
import { query } from '../db/index.js';
import { authenticateToken } from '../middleware/auth.js';
import { requirePermission } from '../middleware/authz.js';
import { writeAuditLog } from '../utils/audit.js';
import { sendServerError } from '../utils/httpErrors.js';

const router = express.Router();

router.get('/', authenticateToken, requirePermission('loan_products', 'view'), async (req, res) => {
  try {
    const activeOnly = req.query.active === 'true';
    const sql = activeOnly
      ? `SELECT * FROM loan_products WHERE organization_id = $1 AND is_active = TRUE ORDER BY id ASC`
      : `SELECT * FROM loan_products WHERE organization_id = $1 ORDER BY id ASC`;
    const { rows } = await query(sql, [req.auth.organizationId]);
    res.json(rows);
  } catch (err) {
    return sendServerError(res, err, 'loanProducts');
  }
});

router.post('/', authenticateToken, requirePermission('loan_products', 'create'), async (req, res) => {
  try {
    const {
      name,
      code,
      product_type = 'monthly_emi',
      min_principal = 5000,
      max_principal = 5000000,
      default_interest_rate = 18,
      interest_method = 'reducing',
      repayment_frequency = 'monthly',
      min_tenure = 1,
      max_tenure = 60,
      processing_fee_type = 'percent',
      processing_fee_value = 0,
      grace_period_days = 0,
      late_penalty_rate = 0,
      rounding_rule = 'nearest_rupee',
      required_documents = ['Aadhaar', 'PAN'],
      is_active = true,
    } = req.body;

    if (!name || !code) {
      return res.status(400).json({ error: 'Product name and code are required' });
    }

    const { rows } = await query(
      `INSERT INTO loan_products
       (organization_id, name, code, product_type, min_principal, max_principal, default_interest_rate, interest_method, repayment_frequency, min_tenure, max_tenure, processing_fee_type, processing_fee_value, grace_period_days, late_penalty_rate, rounding_rule, required_documents, is_active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18)
       RETURNING *`,
      [
        req.auth.organizationId,
        name.trim(),
        code.trim().toUpperCase(),
        product_type,
        min_principal,
        max_principal,
        default_interest_rate,
        interest_method,
        repayment_frequency,
        min_tenure,
        max_tenure,
        processing_fee_type,
        processing_fee_value,
        grace_period_days,
        late_penalty_rate,
        rounding_rule,
        JSON.stringify(required_documents),
        Boolean(is_active),
      ]
    );

    await writeAuditLog(null, {
      organizationId: req.auth.organizationId,
      actorUserId: req.auth.userId,
      action: 'loan_product.created',
      resourceType: 'loan_product',
      resourceId: rows[0].id,
      afterState: rows[0],
      req,
    });

    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Loan product code already exists in organization' });
    }
    return sendServerError(res, err, 'loanProducts');
  }
});

router.patch('/:id', authenticateToken, requirePermission('loan_products', 'edit'), async (req, res) => {
  try {
    const roleSlug = req.auth.roleSlug || req.auth.user?.role;
    if (!['platform_super_admin', 'super_admin', 'business_owner'].includes(roleSlug)) {
      return res.status(403).json({ error: 'Only Super Admin or Business Owner can edit loan products' });
    }
    const { id } = req.params;
    const beforeRes = await query(
      'SELECT * FROM loan_products WHERE id = $1 AND organization_id = $2',
      [id, req.auth.organizationId]
    );
    if (!beforeRes.rows[0]) {
      return res.status(404).json({ error: 'Loan product not found' });
    }

    const {
      name,
      default_interest_rate,
      min_principal,
      max_principal,
      processing_fee_type,
      processing_fee_value,
      grace_period_days,
      late_penalty_rate,
      rounding_rule,
      is_active,
    } = req.body;

    const { rows } = await query(
      `UPDATE loan_products
       SET name = COALESCE($1, name),
           default_interest_rate = COALESCE($2, default_interest_rate),
           min_principal = COALESCE($3, min_principal),
           max_principal = COALESCE($4, max_principal),
           processing_fee_type = COALESCE($5, processing_fee_type),
           processing_fee_value = COALESCE($6, processing_fee_value),
           grace_period_days = COALESCE($7, grace_period_days),
           late_penalty_rate = COALESCE($8, late_penalty_rate),
           rounding_rule = COALESCE($9, rounding_rule),
           is_active = COALESCE($10, is_active),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $11 AND organization_id = $12
       RETURNING *`,
      [
        name ?? null,
        default_interest_rate ?? null,
        min_principal ?? null,
        max_principal ?? null,
        processing_fee_type ?? null,
        processing_fee_value ?? null,
        grace_period_days ?? null,
        late_penalty_rate ?? null,
        rounding_rule ?? null,
        is_active ?? null,
        id,
        req.auth.organizationId,
      ]
    );

    await writeAuditLog(null, {
      organizationId: req.auth.organizationId,
      actorUserId: req.auth.userId,
      action: 'loan_product.updated',
      resourceType: 'loan_product',
      resourceId: rows[0].id,
      beforeState: beforeRes.rows[0],
      afterState: rows[0],
      req,
    });

    res.json(rows[0]);
  } catch (err) {
    return sendServerError(res, err, 'loanProducts');
  }
});

export default router;
