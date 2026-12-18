import express from 'express';
import { query } from '../db/index.js';
import { authenticateToken } from '../middleware/auth.js';
import { requirePermission, buildScopeFilter } from '../middleware/authz.js';
import { generateBilingualReminder, toIsoDate } from '../utils/loanMath.js';
import { writeAuditLog } from '../utils/audit.js';
import { sendServerError } from '../utils/httpErrors.js';

const router = express.Router();

router.get('/', authenticateToken, requirePermission('communications', 'view'), async (req, res) => {
  try {
    const commScope = buildScopeFilter({
      auth: req.auth,
      alias: 'cm',
      userColumn: 'created_by',
      assigneeColumn: null,
      branchColumn: null,
      startIndex: 1,
    });

    const commsRes = await query(
      `SELECT cm.*, c.full_name AS customer_name, c.tamil_name AS customer_tamil_name, c.phone, c.whatsapp_number, l.loan_number
       FROM communications cm
       JOIN customers c ON c.id = cm.customer_id AND c.organization_id = cm.organization_id
       LEFT JOIN loans l ON l.id = cm.loan_id AND l.organization_id = cm.organization_id
       WHERE ${commScope.clause}
       ORDER BY cm.created_at DESC, cm.id DESC`,
      commScope.params
    );

    const ptpScope = buildScopeFilter({
      auth: req.auth,
      alias: 'ptp',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: null,
      startIndex: 1,
    });

    const promisesRes = await query(
      `SELECT ptp.*, c.full_name AS customer_name, c.tamil_name AS customer_tamil_name, c.phone, l.loan_number
       FROM promise_to_pay ptp
       JOIN customers c ON c.id = ptp.customer_id AND c.organization_id = ptp.organization_id
       JOIN loans l ON l.id = ptp.loan_id AND l.organization_id = ptp.organization_id
       WHERE ${ptpScope.clause}
       ORDER BY CASE WHEN ptp.status = 'pending' THEN 0 ELSE 1 END, ptp.promised_date ASC`,
      ptpScope.params
    );

    res.json({
      communications: commsRes.rows,
      promises: promisesRes.rows,
    });
  } catch (err) {
    return sendServerError(res, err, 'communications');
  }
});

router.post('/generate', authenticateToken, requirePermission('communications', 'create'), async (req, res) => {
  try {
    const { loan_id, tone = 'polite', language = 'bilingual' } = req.body;
    const scope = buildScopeFilter({
      auth: req.auth,
      alias: 'l',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 2,
    });

    const loanRes = await query(
      `SELECT l.*, c.full_name, c.tamil_name, c.phone, c.whatsapp_number
       FROM loans l
       JOIN customers c ON c.id = l.customer_id AND c.organization_id = l.organization_id
       WHERE l.id = $1 AND ${scope.clause}`,
      [loan_id, ...scope.params]
    );
    const loan = loanRes.rows[0];
    if (!loan) return res.status(404).json({ error: 'Loan not found' });

    const nextRowRes = await query(
      `SELECT * FROM repayment_schedule
       WHERE loan_id = $1 AND organization_id = $2 AND status != 'paid'
       ORDER BY installment_no ASC LIMIT 1`,
      [loan_id, req.auth.organizationId]
    );

    const row = nextRowRes.rows[0];
    const principalDue = row
      ? Math.max(0, Number(row.principal_due) - Number(row.principal_paid))
      : Math.max(0, Number(loan.principal_amount) - Number(loan.principal_paid));
    const interestDue = row
      ? Math.max(0, Number(row.interest_due) - Number(row.interest_paid))
      : Math.max(0, Number(loan.total_interest) - Number(loan.interest_paid));
    const totalDue = +(principalDue + interestDue).toFixed(2);
    const dueDate = row ? toIsoDate(row.due_date, 'Immediate') : toIsoDate(loan.next_due_date, 'Immediate');

    const message = generateBilingualReminder({
      customerName: loan.full_name,
      tamilName: loan.tamil_name,
      loanNumber: loan.loan_number,
      principalDue,
      interestDue,
      totalDue,
      dueDate,
      tone,
      language,
    });

    const cleanPhone = (loan.whatsapp_number || loan.phone || '').replace(/\D/g, '');
    const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;

    res.json({
      message,
      whatsapp_url: `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`,
      breakdown: { principalDue, interestDue, totalDue, dueDate },
    });
  } catch (err) {
    return sendServerError(res, err, 'communications');
  }
});

router.post('/', authenticateToken, requirePermission('communications', 'create'), async (req, res) => {
  try {
    const {
      customer_id,
      loan_id,
      channel = 'WhatsApp',
      direction = 'outbound',
      language = 'bilingual',
      tone = 'polite',
      message_text,
      outcome = 'Sent',
      promised_amount,
      promised_date,
    } = req.body;

    if (!customer_id || !message_text) {
      return res.status(400).json({ error: 'customer_id and message_text are required' });
    }

    // Verify customer belongs to org
    const custRes = await query(
      'SELECT id FROM customers WHERE id = $1 AND organization_id = $2',
      [customer_id, req.auth.organizationId]
    );
    if (!custRes.rows[0]) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    if (loan_id) {
      const loanRes = await query(
        'SELECT id FROM loans WHERE id = $1 AND organization_id = $2',
        [loan_id, req.auth.organizationId]
      );
      if (!loanRes.rows[0]) {
        return res.status(404).json({ error: 'Loan not found' });
      }
    }

    const cmRes = await query(
      `INSERT INTO communications
       (organization_id, created_by, customer_id, loan_id, channel, direction, language, tone, message_text, outcome, staff_name)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING *`,
      [
        req.auth.organizationId,
        req.auth.userId,
        customer_id,
        loan_id || null,
        channel,
        direction,
        language,
        tone,
        message_text,
        outcome,
        req.auth.user.name || 'Staff',
      ]
    );

    let promise = null;
    if (outcome === 'Promise to Pay' && loan_id && promised_amount && promised_date) {
      const ptpRes = await query(
        `INSERT INTO promise_to_pay (organization_id, assigned_to, created_by, customer_id, loan_id, promised_amount, promised_date, status, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'pending',$8) RETURNING *`,
        [
          req.auth.organizationId,
          req.auth.userId,
          req.auth.userId,
          customer_id,
          loan_id,
          promised_amount,
          promised_date,
          message_text.slice(0, 180),
        ]
      );
      promise = ptpRes.rows[0];
    }

    await writeAuditLog(null, {
      organizationId: req.auth.organizationId,
      actorUserId: req.auth.userId,
      action: 'communication.logged',
      resourceType: 'communication',
      resourceId: cmRes.rows[0].id,
      afterState: { communication: cmRes.rows[0], promise },
      req,
    });

    res.status(201).json({ communication: cmRes.rows[0], promise });
  } catch (err) {
    return sendServerError(res, err, 'communications');
  }
});

router.patch('/promises/:id', authenticateToken, requirePermission('communications', 'edit'), async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const scope = buildScopeFilter({
      auth: req.auth,
      alias: '',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: null,
      startIndex: 3,
    });

    const { rows } = await query(
      `UPDATE promise_to_pay SET status = $1 WHERE id = $2 AND ${scope.clause} RETURNING *`,
      [status, id, ...scope.params]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Promise record not found' });

    await writeAuditLog(null, {
      organizationId: req.auth.organizationId,
      actorUserId: req.auth.userId,
      action: 'promise_to_pay.updated',
      resourceType: 'promise_to_pay',
      resourceId: rows[0].id,
      afterState: rows[0],
      req,
    });

    res.json(rows[0]);
  } catch (err) {
    return sendServerError(res, err, 'communications');
  }
});

export default router;
