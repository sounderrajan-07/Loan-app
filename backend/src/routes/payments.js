import express from 'express';
import { query } from '../db/index.js';
import { authenticateToken } from '../middleware/auth.js';
import { generateBilingualReminder } from '../utils/loanMath.js';

const router = express.Router();

router.get('/', authenticateToken, async (req, res) => {
  try {
    const { rows } = await query(`
      SELECT p.*, l.loan_number, c.full_name AS customer_name, c.tamil_name AS customer_tamil_name, c.phone
      FROM payments p
      JOIN loans l ON l.id = p.loan_id
      JOIN customers c ON c.id = p.customer_id
      ORDER BY p.payment_date DESC, p.id DESC
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', authenticateToken, async (req, res) => {
  try {
    const {
      loan_id,
      amount,
      payment_mode = 'UPI',
      reference_no = '',
      payment_date,
      notes = '',
    } = req.body;

    const payAmount = Number(amount);
    if (!loan_id || !payAmount || payAmount <= 0) {
      return res.status(400).json({ error: 'Valid loan_id and positive amount are required' });
    }

    const loanRes = await query(
      `SELECT l.*, c.full_name, c.tamil_name, c.phone
       FROM loans l JOIN customers c ON c.id = l.customer_id
       WHERE l.id = $1`,
      [loan_id]
    );
    const loan = loanRes.rows[0];
    if (!loan) return res.status(404).json({ error: 'Loan not found' });

    const payDate = payment_date || new Date().toISOString().slice(0, 10);

    // Allocate payment across unpaid schedule rows (interest first, then principal)
    const schedRes = await query(
      `SELECT * FROM repayment_schedule
       WHERE loan_id = $1 AND status != 'paid'
       ORDER BY installment_no ASC`,
      [loan_id]
    );

    let remaining = payAmount;
    let totalPrincipalComponent = 0;
    let totalInterestComponent = 0;

    for (const inst of schedRes.rows) {
      if (remaining <= 0.01) break;

      const remInterest = Math.max(0, Number(inst.interest_due) - Number(inst.interest_paid));
      const remPrincipal = Math.max(0, Number(inst.principal_due) - Number(inst.principal_paid));

      const iPay = Math.min(remaining, remInterest);
      remaining = +(remaining - iPay).toFixed(2);
      const pPay = Math.min(remaining, remPrincipal);
      remaining = +(remaining - pPay).toFixed(2);

      totalInterestComponent = +(totalInterestComponent + iPay).toFixed(2);
      totalPrincipalComponent = +(totalPrincipalComponent + pPay).toFixed(2);

      const newIPaid = +(Number(inst.interest_paid) + iPay).toFixed(2);
      const newPPaid = +(Number(inst.principal_paid) + pPay).toFixed(2);
      const isFullyPaid =
        newIPaid + 0.5 >= Number(inst.interest_due) &&
        newPPaid + 0.5 >= Number(inst.principal_due);

      await query(
        `UPDATE repayment_schedule
         SET interest_paid = $1, principal_paid = $2, status = $3, paid_date = $4
         WHERE id = $5`,
        [
          newIPaid,
          newPPaid,
          isFullyPaid ? 'paid' : 'partially_paid',
          isFullyPaid ? payDate : inst.paid_date,
          inst.id,
        ]
      );
    }

    // If borrower overpaid beyond schedule, apply remainder to principal
    if (remaining > 0.01) {
      totalPrincipalComponent = +(totalPrincipalComponent + remaining).toFixed(2);
    }

    const receiptNumber = 'RCPT-' + Math.floor(1000 + Math.random() * 8999);
    const paymentRes = await query(
      `INSERT INTO payments
       (receipt_number, loan_id, customer_id, amount, principal_component, interest_component, payment_mode, reference_no, payment_date, notes, recorded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING *`,
      [
        receiptNumber,
        loan.id,
        loan.customer_id,
        payAmount,
        totalPrincipalComponent,
        totalInterestComponent,
        payment_mode,
        reference_no,
        payDate,
        notes,
        req.user.id,
      ]
    );

    // Update loan totals & status
    const newPrincipalPaid = Math.min(
      Number(loan.principal_amount),
      +(Number(loan.principal_paid) + totalPrincipalComponent).toFixed(2)
    );
    const newInterestPaid = Math.min(
      Number(loan.total_interest),
      +(Number(loan.interest_paid) + totalInterestComponent).toFixed(2)
    );

    const nextDueRes = await query(
      `SELECT due_date, status FROM repayment_schedule
       WHERE loan_id = $1 AND status != 'paid'
       ORDER BY installment_no ASC`,
      [loan.id]
    );

    let newStatus = 'active';
    let nextDueDate = null;
    if (nextDueRes.rows.length === 0) {
      newStatus = 'closed';
    } else {
      nextDueDate = nextDueRes.rows[0].due_date;
      const hasOverdue = nextDueRes.rows.some((r) => r.status === 'overdue');
      newStatus = hasOverdue ? 'overdue' : 'active';
    }

    await query(
      `UPDATE loans
       SET principal_paid = $1, interest_paid = $2, next_due_date = $3, status = $4
       WHERE id = $5`,
      [newPrincipalPaid, newInterestPaid, nextDueDate, newStatus, loan.id]
    );

    // Fulfill pending promises if any
    await query(
      `UPDATE promise_to_pay SET status = 'fulfilled' WHERE loan_id = $1 AND status = 'pending'`,
      [loan.id]
    );

    const bilingualReceiptText = generateBilingualReminder({
      customerName: loan.full_name,
      tamilName: loan.tamil_name,
      loanNumber: loan.loan_number,
      principalDue: totalPrincipalComponent,
      interestDue: totalInterestComponent,
      totalDue: payAmount,
      dueDate: payDate,
      tone: 'receipt',
      language: 'bilingual',
    });

    res.status(201).json({
      payment: paymentRes.rows[0],
      bilingual_receipt: bilingualReceiptText,
      updated_loan_status: newStatus,
      remaining_principal: +(Number(loan.principal_amount) - newPrincipalPaid).toFixed(2),
      remaining_interest: +(Number(loan.total_interest) - newInterestPaid).toFixed(2),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
