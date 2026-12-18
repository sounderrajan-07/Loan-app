import express from 'express';
import bcrypt from 'bcryptjs';
import { query, getPool, seedOrganizationRoles, seedDefaultLoanProducts } from '../db/index.js';
import { authenticateToken } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';
import { sendServerError } from '../utils/httpErrors.js';

const router = express.Router();

const SUPER_ADMIN_ROLES = ['platform_super_admin', 'super_admin'];
const OWNER_ROLES = [...SUPER_ADMIN_ROLES, 'business_owner'];

const MODE_DEFAULT_MODULES = {
  solo: ['dashboard', 'customers', 'loans', 'payments', 'calculator', 'communications', 'reports', 'settings'],
  small: ['dashboard', 'customers', 'loans', 'payments', 'calculator', 'communications', 'reports', 'audit', 'settings'],
  medium: ['dashboard', 'customers', 'loans', 'payments', 'calculator', 'communications', 'reports', 'branches', 'audit', 'settings'],
  enterprise: ['dashboard', 'customers', 'loans', 'payments', 'calculator', 'communications', 'reports', 'branches', 'audit', 'settings'],
};

function isSuperAdmin(auth) {
  return SUPER_ADMIN_ROLES.includes(auth?.user?.role) || SUPER_ADMIN_ROLES.includes(auth?.roleSlug);
}

function isOwnerOrSuper(auth) {
  return isSuperAdmin(auth) || auth?.user?.role === 'business_owner' || auth?.roleSlug === 'business_owner';
}

// GET /api/organizations (Super Admin only)
router.get('/organizations', authenticateToken, async (req, res) => {
  try {
    if (!isSuperAdmin(req.auth)) {
      return res.status(403).json({ error: 'Only Platform Super Admin can list all organizations' });
    }
    const [orgsRes, ownersRes, recentLogsRes] = await Promise.all([
      query(`
        SELECT o.*,
          (SELECT COUNT(*)::int FROM branches b WHERE b.organization_id = o.id) AS branches_count,
          (SELECT COUNT(*)::int FROM users u WHERE u.organization_id = o.id AND u.role NOT IN ('platform_super_admin', 'super_admin')) AS staff_count,
          (SELECT COUNT(*)::int FROM customers c WHERE c.organization_id = o.id) AS customers_count,
          (SELECT COUNT(*)::int FROM loans l WHERE l.organization_id = o.id AND l.status IN ('active', 'disbursed', 'overdue')) AS active_loans_count,
          (SELECT COUNT(*)::int FROM branches b WHERE b.organization_id = o.id) AS branch_count,
          (SELECT COUNT(*)::int FROM users u WHERE u.organization_id = o.id AND u.role NOT IN ('platform_super_admin', 'super_admin')) AS user_count
        FROM organizations o
        ORDER BY o.id ASC
      `),
      query(`
        SELECT u.organization_id, u.id, u.name, u.email, u.is_active, u.role, r.slug AS role_slug
        FROM users u
        LEFT JOIN user_roles ur ON ur.user_id = u.id AND ur.organization_id = u.organization_id
        LEFT JOIN roles r ON r.id = ur.role_id AND r.organization_id = u.organization_id
        WHERE u.role NOT IN ('platform_super_admin', 'super_admin')
          AND (r.slug = 'business_owner' OR u.role IN ('business_owner', 'admin'))
        ORDER BY u.organization_id ASC,
          CASE WHEN u.role = 'business_owner' THEN 0 ELSE 1 END,
          u.id ASC
      `),
      query(`
        SELECT al.id, al.organization_id, al.action, al.resource_type, al.resource_id, al.reason, al.created_at,
               o.name AS organization_name, u.name AS actor_name, u.email AS actor_email
        FROM audit_logs al
        LEFT JOIN organizations o ON o.id = al.organization_id
        LEFT JOIN users u ON u.id = al.actor_user_id
        ORDER BY al.created_at DESC, al.id DESC
        LIMIT 5
      `),
    ]);

    const ownerByOrg = new Map();
    for (const o of ownersRes.rows) {
      if (!ownerByOrg.has(o.organization_id)) {
        ownerByOrg.set(o.organization_id, o);
      }
    }

    const enriched = orgsRes.rows.map((org) => {
      const owner = ownerByOrg.get(org.id) || null;
      return {
        ...org,
        status: org.status || 'active',
        owner,
        owner_name: owner?.name || null,
        owner_email: owner?.email || null,
      };
    });

    const totals = enriched.reduce(
      (acc, org) => {
        acc.organizations_count += 1;
        if (org.status === 'suspended') acc.suspended_orgs_count += 1;
        else acc.active_orgs_count += 1;
        acc.branches_count += Number(org.branches_count || 0);
        acc.staff_count += Number(org.staff_count || 0);
        acc.customers_count += Number(org.customers_count || 0);
        acc.active_loans_count += Number(org.active_loans_count || 0);
        return acc;
      },
      {
        organizations_count: 0,
        active_orgs_count: 0,
        suspended_orgs_count: 0,
        branches_count: 0,
        staff_count: 0,
        customers_count: 0,
        active_loans_count: 0,
      }
    );

    res.json({
      organizations: enriched,
      totals,
      recent_activity: recentLogsRes.rows,
    });
  } catch (err) {
    return sendServerError(res, err, 'organizations');
  }
});

// GET /api/organizations/:id (Super Admin any org; Business Owner own org only)
router.get('/organizations/:id', authenticateToken, async (req, res) => {
  try {
    if (!isOwnerOrSuper(req.auth)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const targetOrgId = Number(req.params.id);
    if (!isSuperAdmin(req.auth) && targetOrgId !== req.auth.organizationId) {
      return res.status(403).json({ error: 'Business Owners can only view their own organization' });
    }

    const orgRes = await query('SELECT * FROM organizations WHERE id = $1', [targetOrgId]);
    const organization = orgRes.rows[0];
    if (!organization) {
      return res.status(404).json({ error: 'Organization not found' });
    }

    const [branchesRes, staffRes, rolesRes, countsRes] = await Promise.all([
      query('SELECT * FROM branches WHERE organization_id = $1 ORDER BY id ASC', [targetOrgId]),
      query(
        `SELECT u.id, u.organization_id, u.branch_id, u.name, u.email, u.role, u.branch_name, u.is_active, u.deactivation_reason, u.created_at,
                r.slug AS role_slug, r.name AS role_name, r.record_scope
         FROM users u
         LEFT JOIN user_roles ur ON ur.user_id = u.id AND ur.organization_id = u.organization_id
         LEFT JOIN roles r ON r.id = ur.role_id AND r.organization_id = u.organization_id
         WHERE u.organization_id = $1
         ORDER BY u.id ASC`,
        [targetOrgId]
      ),
      query('SELECT id, name, slug, record_scope, approval_limit FROM roles WHERE organization_id = $1 ORDER BY id ASC', [
        targetOrgId,
      ]),
      query(
        `SELECT
          (SELECT COUNT(*)::int FROM customers WHERE organization_id = $1) AS customers_count,
          (SELECT COUNT(*)::int FROM loans WHERE organization_id = $1 AND status != 'closed') AS active_loans_count`,
        [targetOrgId]
      ),
    ]);

    const owner = staffRes.rows.find((u) => u.role === 'business_owner' || u.role_slug === 'business_owner') || null;
    res.json({
      organization: {
        ...organization,
        status: organization.status || 'active',
        ...(countsRes.rows[0] || {}),
      },
      branches: branchesRes.rows,
      owner,
      staff: staffRes.rows,
      roles: rolesRes.rows,
    });
  } catch (err) {
    return sendServerError(res, err, 'organizations');
  }
});

// POST /api/organizations (Super Admin only — atomic org + branch + roles + business_owner provisioning)
router.post('/organizations', authenticateToken, async (req, res) => {
  if (!isSuperAdmin(req.auth)) {
    return res.status(403).json({ error: 'Only Platform Super Admin can create organizations' });
  }

  const {
    name,
    branch_name = 'Main Branch',
    branch_code = 'MAIN-01',
    currency = 'INR',
    operating_mode = 'medium',
    enabled_modules,
    owner_name,
    owner_email,
    owner_password,
  } = req.body || {};

  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Organization name is required' });
  }
  if (!owner_name || !owner_email || !owner_password) {
    return res.status(400).json({ error: 'Business Owner name, email, and initial password are required' });
  }
  if (String(owner_password).length < 6) {
    return res.status(400).json({ error: 'Initial password must be at least 6 characters' });
  }
  if (!['solo', 'small', 'medium', 'enterprise'].includes(operating_mode)) {
    return res.status(400).json({ error: 'Invalid operating_mode' });
  }

  const normalizedEmail = String(owner_email).trim().toLowerCase();
  const existingEmail = await query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
  if (existingEmail.rows.length > 0) {
    return res.status(409).json({ error: 'Owner email is already registered' });
  }

  const baseSlug = String(name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'org';
  const slug = `${baseSlug}-${Math.floor(100 + Math.random() * 899)}`;
  const resolvedModules =
    Array.isArray(enabled_modules) && enabled_modules.length > 0
      ? Array.from(new Set([...enabled_modules, 'settings']))
      : MODE_DEFAULT_MODULES[operating_mode];

  const passwordHash = await bcrypt.hash(String(owner_password), 10);
  const pool = await getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const orgRes = await client.query(
      `INSERT INTO organizations (name, slug, operating_mode, enabled_modules, currency, locale, settings)
       VALUES ($1, $2, $3, $4::jsonb, $5, 'en', '{}'::jsonb)
       RETURNING *`,
      [String(name).trim(), slug, operating_mode, JSON.stringify(resolvedModules), currency]
    );
    const org = orgRes.rows[0];

    const branchRes = await client.query(
      `INSERT INTO branches (organization_id, name, code, is_active)
       VALUES ($1, $2, $3, TRUE)
       RETURNING *`,
      [org.id, String(branch_name).trim(), String(branch_code).trim().toUpperCase()]
    );
    const branch = branchRes.rows[0];

    const roles = await seedOrganizationRoles(client, org.id);
    await seedDefaultLoanProducts(client, org.id);

    const ownerUserRes = await client.query(
      `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role, branch_name, preferred_lang)
       VALUES ($1, $2, $3, $4, $5, 'business_owner', $6, 'en')
       RETURNING id, organization_id, branch_id, name, email, role, branch_name, preferred_lang, is_active, created_at`,
      [org.id, branch.id, String(owner_name).trim(), normalizedEmail, passwordHash, branch.name]
    );
    const ownerUser = ownerUserRes.rows[0];

    await client.query(
      `INSERT INTO user_roles (organization_id, user_id, role_id, branch_id)
       VALUES ($1, $2, $3, $4)`,
      [org.id, ownerUser.id, roles.business_owner.id, branch.id]
    );

    await writeAuditLog(client, {
      organizationId: org.id,
      actorUserId: req.auth.userId,
      action: 'organization.created',
      resourceType: 'organization',
      resourceId: org.id,
      reason: `Onboarded ${org.name} (${operating_mode})`,
      afterState: {
        id: org.id,
        name: org.name,
        slug: org.slug,
        operating_mode: org.operating_mode,
        enabled_modules: org.enabled_modules,
        owner_email: ownerUser.email,
      },
      req,
    });

    await client.query('COMMIT');
    res.status(201).json({
      organization: org,
      branch,
      owner: ownerUser,
      credentials: {
        email: normalizedEmail,
        initial_password: owner_password,
        role: 'business_owner',
        organization: org.name,
        branch: branch.name,
      },
    });
  } catch (err) {
    await client.query('ROLLBACK');
    return sendServerError(res, err, 'organizations');
  } finally {
    client.release();
  }
});

// PATCH /api/organizations/:id
router.patch('/organizations/:id', authenticateToken, async (req, res) => {
  try {
    if (!isOwnerOrSuper(req.auth)) {
      return res.status(403).json({ error: 'Only Super Admin or Business Owner can update organization settings' });
    }
    const targetOrgId = Number(req.params.id);
    const superAdmin = isSuperAdmin(req.auth);
    if (!superAdmin && targetOrgId !== req.auth.organizationId) {
      return res.status(403).json({ error: 'Business Owners can only edit their own organization' });
    }

    const beforeRes = await query('SELECT * FROM organizations WHERE id = $1', [targetOrgId]);
    if (!beforeRes.rows[0]) {
      return res.status(404).json({ error: 'Organization not found' });
    }

    const {
      name,
      operating_mode,
      enabled_modules,
      currency,
      locale,
      status,
      phone,
      address,
      receipt_prefix,
      settings,
      reason = null,
    } = req.body || {};
    if (
      !superAdmin &&
      (operating_mode !== undefined || enabled_modules !== undefined || currency !== undefined || status !== undefined)
    ) {
      return res.status(403).json({
        error: 'Only Platform Super Admin can change operating mode, enabled modules, currency, or status',
      });
    }
    if (status !== undefined && !['active', 'suspended'].includes(status)) {
      return res.status(400).json({ error: "status must be 'active' or 'suspended'" });
    }

    const baseSettings =
      settings && typeof settings === 'object'
        ? { ...(beforeRes.rows[0].settings || {}), ...settings }
        : { ...(beforeRes.rows[0].settings || {}) };
    if (phone !== undefined) baseSettings.phone = phone;
    if (address !== undefined) baseSettings.address = address;
    if (receipt_prefix !== undefined) baseSettings.loan_prefix = receipt_prefix;

    const { rows } = await query(
      `UPDATE organizations
       SET name = COALESCE($1, name),
           operating_mode = COALESCE($2, operating_mode),
           enabled_modules = COALESCE($3::jsonb, enabled_modules),
           currency = COALESCE($4, currency),
           locale = COALESCE($5, locale),
           status = COALESCE($6, status),
           phone = COALESCE($7, phone),
           address = COALESCE($8, address),
           receipt_prefix = COALESCE($9, receipt_prefix),
           settings = $10::jsonb,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $11
       RETURNING *`,
      [
        name ?? null,
        operating_mode ?? null,
        enabled_modules ? JSON.stringify(enabled_modules) : null,
        currency ?? null,
        locale ?? null,
        status ?? null,
        phone ?? null,
        address ?? null,
        receipt_prefix ?? null,
        JSON.stringify(baseSettings),
        targetOrgId,
      ]
    );

    await writeAuditLog(null, {
      organizationId: targetOrgId,
      actorUserId: req.auth.userId,
      action: 'organization.updated',
      resourceType: 'organization',
      resourceId: targetOrgId,
      reason: typeof reason === 'string' && reason.trim() ? reason.trim() : null,
      beforeState: beforeRes.rows[0],
      afterState: rows[0],
      req,
    });

    res.json({ organization: rows[0] });
  } catch (err) {
    return sendServerError(res, err, 'organizations');
  }
});

// PATCH /api/roles/:id
router.patch('/roles/:id', authenticateToken, async (req, res) => {
  try {
    if (!isOwnerOrSuper(req.auth)) {
      return res.status(403).json({ error: 'Only Super Admin or Business Owner can update role approval limits' });
    }
    const roleId = Number(req.params.id);
    const beforeRes = await query('SELECT * FROM roles WHERE id = $1', [roleId]);
    const targetRole = beforeRes.rows[0];
    if (!targetRole) {
      return res.status(404).json({ error: 'Role not found' });
    }
    const superAdmin = isSuperAdmin(req.auth);
    if (!superAdmin && targetRole.organization_id !== req.auth.organizationId) {
      return res.status(403).json({ error: 'Cannot edit roles outside your organization' });
    }
    if (!superAdmin && ['business_owner', 'super_admin', 'platform_super_admin'].includes(targetRole.slug)) {
      return res.status(403).json({ error: 'Business Owners can only update subordinate role limits' });
    }

    const { approval_limit, name, reason = null } = req.body || {};
    if (approval_limit !== undefined && (Number.isNaN(Number(approval_limit)) || Number(approval_limit) < 0)) {
      return res.status(400).json({ error: 'approval_limit must be a non-negative number' });
    }

    const { rows } = await query(
      `UPDATE roles
       SET approval_limit = COALESCE($1, approval_limit),
           name = COALESCE($2, name),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $3
       RETURNING *`,
      [approval_limit !== undefined ? Number(approval_limit) : null, name ?? null, roleId]
    );

    await writeAuditLog(null, {
      organizationId: targetRole.organization_id,
      actorUserId: req.auth.userId,
      action: 'role.updated',
      resourceType: 'role',
      resourceId: roleId,
      reason: typeof reason === 'string' && reason.trim() ? reason.trim() : null,
      beforeState: targetRole,
      afterState: rows[0],
      req,
    });

    res.json({ role: rows[0] });
  } catch (err) {
    return sendServerError(res, err, 'organizations');
  }
});

// GET /api/organizations/:id/support-access — List support access sessions (Super Admin or that org's Business Owner)
router.get('/organizations/:id/support-access', authenticateToken, async (req, res) => {
  try {
    const orgId = Number(req.params.id);
    if (!Number.isInteger(orgId) || orgId <= 0) {
      return res.status(400).json({ error: 'Invalid organization id' });
    }
    const superUser = isSuperAdmin(req.auth);
    const isOwnOwner =
      (req.auth.roleSlug === 'business_owner' || req.auth.user?.role === 'business_owner') &&
      Number(req.auth.organizationId) === orgId;
    if (!superUser && !isOwnOwner) {
      return res.status(403).json({ error: 'Only Super Admin or Business Owner can view support access sessions' });
    }

    const { rows } = await query(
      `SELECT s.*, u.name AS super_admin_name, u.email AS super_admin_email
       FROM support_access_sessions s
       JOIN users u ON u.id = s.super_admin_id
       WHERE s.organization_id = $1
       ORDER BY s.created_at DESC, s.id DESC
       LIMIT 25`,
      [orgId]
    );
    res.json({ sessions: rows });
  } catch (err) {
    return sendServerError(res, err, 'organizations');
  }
});

// POST /api/organizations/:id/support-access — Start time-bound, scoped support access (Super Admin only)
router.post('/organizations/:id/support-access', authenticateToken, async (req, res) => {
  try {
    if (!isSuperAdmin(req.auth)) {
      return res.status(403).json({ error: 'Only Platform Super Admin can initiate support access' });
    }
    const orgId = Number(req.params.id);
    if (!Number.isInteger(orgId) || orgId <= 0) {
      return res.status(400).json({ error: 'Invalid organization id' });
    }

    const { reason, duration_minutes = 30, scope = 'read_only' } = req.body || {};
    const trimmedReason = typeof reason === 'string' ? reason.trim() : '';
    if (trimmedReason.length < 5) {
      return res.status(400).json({ error: 'A support access reason (at least 5 characters) is required' });
    }
    const duration = Number(duration_minutes);
    if (![15, 30, 60].includes(duration)) {
      return res.status(400).json({ error: 'duration_minutes must be 15, 30, or 60' });
    }
    if (!['read_only', 'full_support'].includes(scope)) {
      return res.status(400).json({ error: 'scope must be read_only or full_support' });
    }

    const orgRes = await query('SELECT id, name FROM organizations WHERE id = $1', [orgId]);
    if (!orgRes.rows[0]) {
      return res.status(404).json({ error: 'Organization not found' });
    }

    // Revoke any prior open session for this admin + org
    await query(
      `UPDATE support_access_sessions
       SET revoked_at = CURRENT_TIMESTAMP
       WHERE super_admin_id = $1 AND organization_id = $2 AND revoked_at IS NULL`,
      [req.auth.userId, orgId]
    );

    const expiresAt = new Date(Date.now() + duration * 60 * 1000);
    const { rows } = await query(
      `INSERT INTO support_access_sessions
       (super_admin_id, organization_id, reason, scope, expires_at)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [req.auth.userId, orgId, trimmedReason, scope, expiresAt]
    );
    const session = rows[0];

    await writeAuditLog(null, {
      organizationId: orgId,
      actorUserId: req.auth.userId,
      actorRole: 'super_admin',
      supportSessionId: session.id,
      action: 'SUPPORT_ACCESS_STARTED',
      resourceType: 'support_access_session',
      resourceId: session.id,
      reason: trimmedReason,
      metadata: {
        scope,
        duration_minutes: duration,
        expires_at: session.expires_at,
        target_organization: orgRes.rows[0].name,
      },
      req,
    });

    res.status(201).json({
      session_id: session.id,
      organization_id: session.organization_id,
      scope: session.scope,
      reason: session.reason,
      expires_at: session.expires_at,
    });
  } catch (err) {
    return sendServerError(res, err, 'organizations');
  }
});

// POST /api/organizations/:id/support-access/revoke — Revoke active support access (Super Admin or org's Business Owner)
router.post('/organizations/:id/support-access/revoke', authenticateToken, async (req, res) => {
  try {
    const orgId = Number(req.params.id);
    if (!Number.isInteger(orgId) || orgId <= 0) {
      return res.status(400).json({ error: 'Invalid organization id' });
    }
    const superUser = isSuperAdmin(req.auth);
    const isOwnOwner =
      (req.auth.roleSlug === 'business_owner' || req.auth.user?.role === 'business_owner') &&
      Number(req.auth.organizationId) === orgId;
    if (!superUser && !isOwnOwner) {
      return res.status(403).json({ error: 'Only Super Admin or the organization Business Owner can revoke support access' });
    }

    const { rows } = await query(
      `UPDATE support_access_sessions
       SET revoked_at = CURRENT_TIMESTAMP
       WHERE organization_id = $1
         AND revoked_at IS NULL
         AND expires_at > NOW()
       RETURNING *`,
      [orgId]
    );

    if (rows.length > 0) {
      await writeAuditLog(null, {
        organizationId: orgId,
        actorUserId: req.auth.userId,
        actorRole: superUser ? 'super_admin' : 'business_owner',
        supportSessionId: rows[0].id,
        action: 'SUPPORT_ACCESS_REVOKED',
        resourceType: 'support_access_session',
        resourceId: rows[0].id,
        reason: typeof req.body?.reason === 'string' && req.body.reason.trim() ? req.body.reason.trim() : 'Support access revoked',
        metadata: { revoked_count: rows.length },
        req,
      });
    }

    res.json({ revoked_count: rows.length, revoked: true });
  } catch (err) {
    return sendServerError(res, err, 'organizations');
  }
});

export default router;
