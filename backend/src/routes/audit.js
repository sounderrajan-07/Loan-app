import express from 'express';
import { query } from '../db/index.js';
import { authenticateToken } from '../middleware/auth.js';
import { requirePermission } from '../middleware/authz.js';
import { computeFieldDiffs } from '../utils/audit.js';
import { sendServerError } from '../utils/httpErrors.js';

const router = express.Router();

router.get('/', authenticateToken, requirePermission('audit', 'view'), async (req, res) => {
  try {
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const { rows } = await query(
      `SELECT al.*, u.name AS actor_name, u.email AS actor_email, u.role AS actor_role
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.actor_user_id
       WHERE al.organization_id = $1
       ORDER BY al.created_at DESC, al.id DESC
       LIMIT $2`,
      [req.auth.organizationId, limit]
    );
    const enriched = rows.map((row) => ({
      ...row,
      actor_role: row.metadata?.actor_role || row.actor_role,
      changes: row.metadata?.changes || computeFieldDiffs(row.before_state, row.after_state),
    }));
    res.json(enriched);
  } catch (err) {
    return sendServerError(res, err, 'audit');
  }
});

router.patch('/*', authenticateToken, (_req, res) => {
  res.status(405).json({ error: 'Audit logs are append-only and immutable' });
});
router.put('/*', authenticateToken, (_req, res) => {
  res.status(405).json({ error: 'Audit logs are append-only and immutable' });
});

export default router;
