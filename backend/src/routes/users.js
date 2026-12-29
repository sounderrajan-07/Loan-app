import express from 'express';
import bcrypt from 'bcryptjs';
import { query, getPool } from '../db/index.js';
import { authenticateToken } from '../middleware/auth.js';
import { requirePermission } from '../middleware/authz.js';
import { writeAuditLog, validateAuditReason } from '../utils/audit.js';
import { sendServerError } from '../utils/httpErrors.js';

const router = express.Router();

const ALLOWED_STAFF_ROLES = ['branch_manager', 'loan_officer', 'collection_agent', 'auditor'];
const SUPER_ADMIN_ROLES = ['platform_super_admin', 'super_admin'];

function isSuperAdmin(auth) {
  return SUPER_ADMIN_ROLES.includes(auth?.user?.role) || SUPER_ADMIN_ROLES.includes(auth?.roleSlug);
}

function isAdminUser(auth) {
  return isSuperAdmin(auth) || auth?.user?.role === 'business_owner' || auth?.roleSlug === 'business_owner';
}

router.get('/', authenticateToken, requirePermission('employees', 'view'), async (req, res) => {
  try {
    const orgId = req.auth.organizationId;
    const [usersRes, rolesRes, branchesRes, activityRes] = await Promise.all([
      query(
        `SELECT u.id, u.name, u.email, u.role, u.branch_id, u.branch_name, u.is_active, u.deactivation_reason, u.created_at,
                r.slug AS role_slug, r.name AS role_name, r.record_scope
         FROM users u
         LEFT JOIN user_roles ur ON ur.user_id = u.id AND ur.organization_id = u.organization_id
         LEFT JOIN roles r ON r.id = ur.role_id AND r.organization_id = u.organization_id
         WHERE u.organization_id = $1
           AND u.role NOT IN ('super_admin', 'platform_super_admin')
           AND COALESCE(r.slug, '') NOT IN ('super_admin', 'platform_super_admin')
         ORDER BY
           CASE
             WHEN u.role = 'business_owner' OR r.slug = 'business_owner' THEN 1
             WHEN u.role = 'branch_manager' OR r.slug = 'branch_manager' THEN 2
             WHEN u.role = 'loan_officer' OR r.slug = 'loan_officer' THEN 3
             WHEN u.role = 'auditor' OR r.slug = 'auditor' THEN 4
             WHEN u.role = 'collection_agent' OR r.slug = 'collection_agent' THEN 5
             ELSE 99
           END ASC,
           LOWER(u.name) ASC,
           u.id ASC`,
        [orgId]
      ),
      query(
        `SELECT id, name, slug, record_scope, approval_limit
         FROM roles
         WHERE organization_id = $1
         ORDER BY id ASC`,
        [orgId]
      ),
      query(
        `SELECT id, name, code, is_active
         FROM branches
         WHERE organization_id = $1 AND is_active = TRUE
         ORDER BY id ASC`,
        [orgId]
      ),
      Promise.all([
        query(`SELECT created_by FROM loans WHERE organization_id = $1`, [orgId]),
        query(`SELECT approved_by FROM loans WHERE organization_id = $1`, [orgId]),
        query(`SELECT assigned_to FROM loans WHERE organization_id = $1`, [orgId]),
        query(`SELECT recorded_by FROM payments WHERE organization_id = $1`, [orgId]),
        query(`SELECT verified_by FROM customer_verifications WHERE organization_id = $1`, [orgId]),
        query(`SELECT created_by FROM customers WHERE organization_id = $1`, [orgId]),
        query(`SELECT assigned_to FROM customers WHERE organization_id = $1`, [orgId]),
        query(`SELECT actor_user_id FROM audit_logs WHERE organization_id = $1`, [orgId]),
      ]).then((results) => ({
        rows: results.flatMap((r) => r.rows),
      })),
    ]);

    const activeUserIds = new Set(
      activityRes.rows.map((r) => Object.values(r)[0]).filter((v) => v != null).map(Number)
    );
    const enrichedUsers = usersRes.rows.map((u) => {
      const hasActivity = activeUserIds.has(Number(u.id));
      return {
        ...u,
        has_activity: hasActivity,
        can_hard_delete: !hasActivity && Number(u.id) !== Number(req.auth.userId),
      };
    });

    const rolePermsRes = await query(
      `SELECT rp.role_id, p.module
       FROM role_permissions rp
       JOIN permissions p ON p.id = rp.permission_id
       JOIN roles r ON r.id = rp.role_id
       WHERE r.organization_id = $1`,
      [orgId]
    );
    const modulesByRole = new Map();
    for (const row of rolePermsRes.rows) {
      if (!modulesByRole.has(row.role_id)) modulesByRole.set(row.role_id, new Set());
      modulesByRole.get(row.role_id).add(row.module);
    }

    const enrichedRoles = rolesRes.rows.map((r) => ({
      ...r,
      modules: Array.from(modulesByRole.get(r.id) || []).sort(),
    }));

    const assignableRoles = isSuperAdmin(req.auth)
      ? enrichedRoles
      : enrichedRoles.filter((r) => ALLOWED_STAFF_ROLES.includes(r.slug));

    res.json({
      users: enrichedUsers,
      roles: assignableRoles,
      all_roles: enrichedRoles,
      branches: branchesRes.rows,
    });
  } catch (err) {
    return sendServerError(res, err, 'users');
  }
});

router.post('/', authenticateToken, requirePermission('employees', 'create'), async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      role_slug = 'collection_agent',
      branch_id,
      organization_id,
      approval_limit,
    } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and initial password are required' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Initial password must be at least 6 characters' });
    }

    const superAdmin = isSuperAdmin(req.auth);
    if (!superAdmin && !ALLOWED_STAFF_ROLES.includes(role_slug)) {
      return res.status(403).json({
        error: 'Forbidden: Business Owners can only provision branch_manager, loan_officer, collection_agent, or auditor roles',
      });
    }

    const targetOrgId = superAdmin && organization_id ? Number(organization_id) : req.auth.organizationId;

    const existing = await query('SELECT id FROM users WHERE email = $1', [email.trim().toLowerCase()]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'Email already registered' });
    }

    const roleRes = await query(
      `SELECT id, name, slug, record_scope
       FROM roles
       WHERE organization_id = $1 AND slug = $2
       LIMIT 1`,
      [targetOrgId, role_slug]
    );
    const targetRole = roleRes.rows[0];
    if (!targetRole) {
      return res.status(400).json({ error: `Role '${role_slug}' not found in organization` });
    }

    if (
      approval_limit !== undefined &&
      approval_limit !== '' &&
      ['branch_manager', 'loan_officer'].includes(targetRole.slug)
    ) {
      const lim = Number(approval_limit);
      if (Number.isNaN(lim) || lim < 0) {
        return res.status(400).json({ error: 'approval_limit must be a non-negative number' });
      }
      await query(`UPDATE roles SET approval_limit = $1 WHERE id = $2 AND organization_id = $3`, [
        lim,
        targetRole.id,
        targetOrgId,
      ]);
    }

    let resolvedBranchId = branch_id ? Number(branch_id) : req.auth.branchId;
    let resolvedBranchName = req.auth.user.branch_name || 'Main Branch';

    if (resolvedBranchId) {
      const branchRes = await query(
        `SELECT id, name FROM branches WHERE id = $1 AND organization_id = $2 LIMIT 1`,
        [resolvedBranchId, targetOrgId]
      );
      if (!branchRes.rows[0]) {
        return res.status(400).json({ error: 'Selected branch does not belong to target organization' });
      }
      resolvedBranchName = branchRes.rows[0].name;
    } else {
      const fallbackBranch = await query(
        `SELECT id, name FROM branches WHERE organization_id = $1 ORDER BY id ASC LIMIT 1`,
        [targetOrgId]
      );
      if (fallbackBranch.rows[0]) {
        resolvedBranchId = fallbackBranch.rows[0].id;
        resolvedBranchName = fallbackBranch.rows[0].name;
      }
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const normalizedEmail = email.trim().toLowerCase();

    const userRes = await query(
      `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role, branch_name, preferred_lang)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'en')
       RETURNING id, organization_id, branch_id, name, email, role, branch_name, preferred_lang, created_at`,
      [targetOrgId, resolvedBranchId, name.trim(), normalizedEmail, passwordHash, targetRole.slug, resolvedBranchName]
    );
    const createdUser = userRes.rows[0];

    await query(
      `INSERT INTO user_roles (organization_id, user_id, role_id, branch_id)
       VALUES ($1, $2, $3, $4)`,
      [targetOrgId, createdUser.id, targetRole.id, resolvedBranchId]
    );

    await writeAuditLog(null, {
      organizationId: targetOrgId,
      actorUserId: req.auth.userId,
      action: 'user.provisioned',
      resourceType: 'user',
      resourceId: createdUser.id,
      reason: `Provisioned ${targetRole.slug} account`,
      afterState: {
        id: createdUser.id,
        email: createdUser.email,
        role: targetRole.slug,
        branch_id: resolvedBranchId,
        record_scope: targetRole.record_scope,
      },
      req,
    });

    res.status(201).json({
      user: createdUser,
      credentials: {
        email: normalizedEmail,
        initial_password: password,
        role: targetRole.slug,
        branch: resolvedBranchName,
      },
    });
  } catch (err) {
    return sendServerError(res, err, 'users');
  }
});

// Edit Staff / User (Super Admin any org; Business Owner own org subordinate roles only)
router.patch('/:id', authenticateToken, requirePermission('employees', 'update'), async (req, res) => {
  try {
    if (!isAdminUser(req.auth)) {
      return res.status(403).json({ error: 'Only Super Admin or Business Owner can edit user accounts' });
    }
    const targetId = Number(req.params.id);
    const superAdmin = isSuperAdmin(req.auth);

    const existingRes = superAdmin
      ? await query(`SELECT * FROM users WHERE id = $1`, [targetId])
      : await query(`SELECT * FROM users WHERE id = $1 AND organization_id = $2`, [
          targetId,
          req.auth.organizationId,
        ]);
    const targetUser = existingRes.rows[0];
    if (!targetUser) {
      return res.status(404).json({ error: 'User not found' });
    }
    if (!superAdmin && SUPER_ADMIN_ROLES.includes(targetUser.role)) {
      return res.status(403).json({ error: 'Business Owners cannot edit a Super Admin account' });
    }

    const { full_name, name, role_id, role_slug, branch_id, password, is_active, reason = null } = req.body;
    const nextName = (full_name ?? name ?? '').trim() || targetUser.name;
    const targetOrgId = targetUser.organization_id;

    // Resolve role change if requested
    let nextRole = null;
    if (role_id !== undefined || role_slug !== undefined) {
      if (targetId === req.auth.userId) {
        return res.status(400).json({ error: 'You cannot change your own role' });
      }
      const roleLookup = role_id
        ? await query(`SELECT id, name, slug, record_scope FROM roles WHERE id = $1 AND organization_id = $2`, [
            Number(role_id),
            targetOrgId,
          ])
        : await query(`SELECT id, name, slug, record_scope FROM roles WHERE slug = $1 AND organization_id = $2`, [
            role_slug,
            targetOrgId,
          ]);
      nextRole = roleLookup.rows[0];
      if (!nextRole) {
        return res.status(400).json({ error: 'Target role not found in organization' });
      }
      if (!superAdmin && !ALLOWED_STAFF_ROLES.includes(nextRole.slug)) {
        return res.status(403).json({
          error: 'Forbidden: Business Owners can only assign subordinate staff roles',
        });
      }
    }

    // Resolve branch change if requested
    let nextBranchId = targetUser.branch_id;
    let nextBranchName = targetUser.branch_name;
    if (branch_id !== undefined && branch_id !== null && branch_id !== '') {
      const bRes = await query(`SELECT id, name FROM branches WHERE id = $1 AND organization_id = $2`, [
        Number(branch_id),
        targetOrgId,
      ]);
      if (!bRes.rows[0]) {
        return res.status(400).json({ error: 'Selected branch does not belong to target organization' });
      }
      nextBranchId = bRes.rows[0].id;
      nextBranchName = bRes.rows[0].name;
    }

    let nextPasswordHash = targetUser.password_hash;
    if (password !== undefined && password !== '') {
      if (String(password).length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters' });
      }
      nextPasswordHash = await bcrypt.hash(String(password), 10);
    }

    const nextActive = typeof is_active === 'boolean' ? is_active : targetUser.is_active;
    if (targetId === req.auth.userId && nextActive === false) {
      return res.status(400).json({ error: 'You cannot deactivate your own account' });
    }

    const pool = await getPool();
    const client = await pool.connect();
    let updatedUser;
    try {
      await client.query('BEGIN');
      const updRes = await client.query(
        `UPDATE users
         SET name = $1,
             role = COALESCE($2, role),
             branch_id = $3,
             branch_name = $4,
             password_hash = $5,
             is_active = $6
         WHERE id = $7 AND organization_id = $8
         RETURNING id, organization_id, branch_id, name, email, role, branch_name, is_active, created_at`,
        [
          nextName,
          nextRole ? nextRole.slug : null,
          nextBranchId,
          nextBranchName,
          nextPasswordHash,
          nextActive,
          targetId,
          targetOrgId,
        ]
      );
      updatedUser = updRes.rows[0];

      if (nextRole) {
        await client.query(`DELETE FROM user_roles WHERE user_id = $1 AND organization_id = $2`, [
          targetId,
          targetOrgId,
        ]);
        await client.query(
          `INSERT INTO user_roles (organization_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`,
          [targetOrgId, targetId, nextRole.id, nextBranchId]
        );
      } else if (branch_id !== undefined) {
        await client.query(`UPDATE user_roles SET branch_id = $1 WHERE user_id = $2 AND organization_id = $3`, [
          nextBranchId,
          targetId,
          targetOrgId,
        ]);
      }

      await writeAuditLog(client, {
        organizationId: targetOrgId,
        actorUserId: req.auth.userId,
        action: 'user.updated',
        resourceType: 'user',
        resourceId: targetId,
        reason: typeof reason === 'string' && reason.trim() ? reason.trim() : null,
        beforeState: {
          name: targetUser.name,
          role: targetUser.role,
          branch_id: targetUser.branch_id,
          is_active: targetUser.is_active,
        },
        afterState: {
          name: updatedUser.name,
          role: updatedUser.role,
          branch_id: updatedUser.branch_id,
          is_active: updatedUser.is_active,
          password_reset: Boolean(password),
        },
        req,
      });
      await client.query('COMMIT');
    } catch (txErr) {
      await client.query('ROLLBACK');
      throw txErr;
    } finally {
      client.release();
    }

    res.json({ user: updatedUser });
  } catch (err) {
    return sendServerError(res, err, 'users');
  }
});

// Toggle user active/deactivated status (Soft Delete / Reactivate)
router.patch('/:id/status', authenticateToken, requirePermission('employees', 'update'), async (req, res) => {
  try {
    if (!isAdminUser(req.auth)) {
      return res.status(403).json({ error: 'Only Super Admin or Business Owner can change user status' });
    }
    const targetId = Number(req.params.id);
    if (targetId === req.auth.userId) {
      return res.status(400).json({ error: 'You cannot deactivate your own account' });
    }
    const { is_active, reason } = req.body || {};
    if (typeof is_active !== 'boolean') {
      return res.status(400).json({ error: 'is_active boolean is required' });
    }
    const validReason = validateAuditReason(reason);
    if (!validReason) {
      return res.status(400).json({ error: 'A reason (at least 5 characters) is required.' });
    }

    const superAdmin = isSuperAdmin(req.auth);
    const existingRes = superAdmin
      ? await query(`SELECT id, organization_id, name, email, role, is_active FROM users WHERE id = $1`, [targetId])
      : await query(
          `SELECT id, organization_id, name, email, role, is_active
           FROM users WHERE id = $1 AND organization_id = $2`,
          [targetId, req.auth.organizationId]
        );
    const targetUser = existingRes.rows[0];
    if (!targetUser) {
      return res.status(404).json({ error: 'User not found' });
    }
    if (!superAdmin && SUPER_ADMIN_ROLES.includes(targetUser.role)) {
      return res.status(403).json({ error: 'Business Owners cannot modify a Super Admin account' });
    }

    const { rows } = await query(
      `UPDATE users
       SET is_active = $1,
           deactivation_reason = $2
       WHERE id = $3 AND organization_id = $4
       RETURNING id, organization_id, branch_id, name, email, role, branch_name, is_active, deactivation_reason, created_at`,
      [is_active, is_active ? null : validReason, targetId, targetUser.organization_id]
    );

    await writeAuditLog(null, {
      organizationId: targetUser.organization_id,
      actorUserId: req.auth.userId,
      action: is_active ? 'user.reactivated' : 'user.deactivated',
      resourceType: 'user',
      resourceId: targetId,
      reason: validReason,
      beforeState: { is_active: targetUser.is_active },
      afterState: { is_active },
      req,
    });

    res.json({ user: rows[0] });
  } catch (err) {
    return sendServerError(res, err, 'users');
  }
});

// Safe Hard Delete (allowed ONLY when user has zero operational history)
router.delete('/:id', authenticateToken, requirePermission('employees', 'delete'), async (req, res) => {
  try {
    if (!isAdminUser(req.auth)) {
      return res.status(403).json({ error: 'Only Super Admin or Business Owner can delete user accounts' });
    }
    const targetId = Number(req.params.id);
    if (targetId === req.auth.userId) {
      return res.status(400).json({ error: 'You cannot delete your own account' });
    }
    const validReason = validateAuditReason(req.body?.reason);
    if (!validReason) {
      return res.status(400).json({ error: 'A reason (at least 5 characters) is required.' });
    }

    const existingRes = await query(
      `SELECT id, organization_id, name, email, role, is_active
       FROM users WHERE id = $1 AND organization_id = $2`,
      [targetId, req.auth.organizationId]
    );
    const targetUser = existingRes.rows[0];
    if (!targetUser) {
      return res.status(404).json({ error: 'User not found' });
    }
    if (!isSuperAdmin(req.auth) && SUPER_ADMIN_ROLES.includes(targetUser.role)) {
      return res.status(403).json({ error: 'Business Owners cannot delete a Super Admin account' });
    }

    const activityRes = await query(
      `SELECT
        (SELECT COUNT(*)::int FROM loans WHERE organization_id = $2 AND (created_by = $1 OR approved_by = $1 OR assigned_to = $1)) AS loan_refs,
        (SELECT COUNT(*)::int FROM payments WHERE organization_id = $2 AND recorded_by = $1) AS payment_refs,
        (SELECT COUNT(*)::int FROM customer_verifications WHERE organization_id = $2 AND verified_by = $1) AS verification_refs,
        (SELECT COUNT(*)::int FROM customers WHERE organization_id = $2 AND (created_by = $1 OR assigned_to = $1)) AS customer_refs,
        (SELECT COUNT(*)::int FROM audit_logs WHERE organization_id = $2 AND actor_user_id = $1) AS audit_refs`,
      [targetId, req.auth.organizationId]
    );
    const act = activityRes.rows[0];
    const totalActivity =
      Number(act.loan_refs || 0) +
      Number(act.payment_refs || 0) +
      Number(act.verification_refs || 0) +
      Number(act.customer_refs || 0) +
      Number(act.audit_refs || 0);

    if (totalActivity > 0) {
      return res.status(409).json({
        error: 'User has operational history and cannot be permanently deleted. Deactivate the account instead.',
        code: 'HAS_ACTIVITY',
      });
    }

    const pool = await getPool();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM user_roles WHERE user_id = $1 AND organization_id = $2', [
        targetId,
        req.auth.organizationId,
      ]);
      await client.query('DELETE FROM users WHERE id = $1 AND organization_id = $2', [
        targetId,
        req.auth.organizationId,
      ]);
      await writeAuditLog(client, {
        organizationId: req.auth.organizationId,
        actorUserId: req.auth.userId,
        action: 'user.deleted',
        resourceType: 'user',
        resourceId: targetId,
        reason: validReason,
        beforeState: { id: targetUser.id, email: targetUser.email, role: targetUser.role },
        req,
      });
      await client.query('COMMIT');
    } catch (txErr) {
      await client.query('ROLLBACK');
      throw txErr;
    } finally {
      client.release();
    }

    res.json({ deleted: true, id: targetId });
  } catch (err) {
    return sendServerError(res, err, 'users');
  }
});

export default router;
