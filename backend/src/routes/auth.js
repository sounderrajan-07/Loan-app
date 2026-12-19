import express from 'express';
import bcrypt from 'bcryptjs';
import { query, getDbEngine } from '../db/index.js';
import { authenticateToken, signToken } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';
import { sendServerError } from '../utils/httpErrors.js';

const router = express.Router();

router.post('/login', async (req, res) => {
  try {
    const { email, password } =
      req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }
    const { rows } = await query('SELECT * FROM users WHERE email = $1', [email]);
    const user = rows[0];
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    if (user.is_active === false) {
      return res.status(403).json({ error: 'Account is deactivated. Contact your administrator.' });
    }
    const normalizedRole = ['platform_super_admin', 'super_admin'].includes(user.role)
      ? 'super_admin'
      : user.role;
    const token = signToken({ ...user, role: normalizedRole });

    await writeAuditLog(null, {
      organizationId: user.organization_id,
      actorUserId: user.id,
      action: 'auth.login',
      resourceType: 'user',
      resourceId: user.id,
      afterState: { email: user.email },
      req,
    });

    res.json({
      token,
      user: {
        id: user.id,
        organization_id: user.organization_id,
        branch_id: user.branch_id,
        name: user.name,
        email: user.email,
        role: normalizedRole,
        branch_name: user.branch_name,
        preferred_lang: user.preferred_lang,
      },
      dbEngine: getDbEngine(),
    });
  } catch (err) {
    return sendServerError(res, err, 'auth');
  }
});

// Public self-registration is disabled; accounts must be provisioned by an administrator.
router.post('/register', (req, res) => {
  return res.status(403).json({
    error: 'Public registration is disabled. Contact your administrator.',
  });
});

router.get('/me', authenticateToken, async (req, res) => {
  try {
    const isSuper =
      ['platform_super_admin', 'super_admin'].includes(req.auth.user.role) ||
      ['platform_super_admin', 'super_admin'].includes(req.auth.roleSlug);
    res.json({
      user: {
        id: req.auth.userId,
        organization_id: req.auth.organizationId,
        branch_id: req.auth.branchId,
        name: req.auth.user.name,
        email: req.auth.user.email,
        role: isSuper ? 'super_admin' : req.auth.roleSlug || req.auth.user.role,
        branch_name: req.auth.user.branch_name,
        preferred_lang: req.auth.user.preferred_lang,
      },
      record_scope: req.auth.recordScope,
      approval_limit: req.auth.approvalLimit,
      permissions: req.auth.permissionList,
      dbEngine: getDbEngine(),
    });
  } catch (err) {
    return sendServerError(res, err, 'auth');
  }
});

export default router;
