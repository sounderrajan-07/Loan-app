import { query } from '../db/index.js';

const SCOPE_RANK = {
  own: 1,
  assigned: 2,
  branch: 3,
  region: 4,
  org: 5,
};

/**
 * Load authenticated user's tenant, active (non-expired) roles, record scope,
 * approval limit, and permission set from the database.
 */
export async function loadAuthContext(userId) {
  const { rows } = await query(
    `SELECT
       u.id, u.organization_id, u.branch_id, u.region_name, u.name, u.email, u.role, u.branch_name, u.preferred_lang, u.is_active,
       ur.role_id, ur.branch_id AS assignment_branch_id, ur.expires_at,
       r.slug, r.name AS role_name, r.record_scope, r.approval_limit,
       p.module AS perm_module, p.action AS perm_action
     FROM users u
     LEFT JOIN user_roles ur
       ON ur.user_id = u.id
      AND ur.organization_id = u.organization_id
      AND (ur.expires_at IS NULL OR ur.expires_at > CURRENT_TIMESTAMP)
     LEFT JOIN roles r
       ON r.id = ur.role_id
      AND r.organization_id = ur.organization_id
     LEFT JOIN role_permissions rp
       ON rp.role_id = r.id
     LEFT JOIN permissions p
       ON p.id = rp.permission_id
     WHERE u.id = $1`,
    [userId]
  );

  if (rows.length === 0) return null;
  const first = rows[0];
  if (first.is_active === false) {
    return { deactivated: true, userId: first.id };
  }

  const user = {
    id: first.id,
    organization_id: first.organization_id,
    branch_id: first.branch_id,
    region_name: first.region_name,
    name: first.name,
    email: first.email,
    role: first.role,
    branch_name: first.branch_name,
    preferred_lang: first.preferred_lang,
    is_active: first.is_active,
  };

  const seenRoleIds = new Set();
  const activeRoles = [];
  const permissionSet = new Set();

  for (const row of rows) {
    if (row.role_id != null && !seenRoleIds.has(row.role_id)) {
      seenRoleIds.add(row.role_id);
      activeRoles.push({
        role_id: row.role_id,
        assignment_branch_id: row.assignment_branch_id,
        expires_at: row.expires_at,
        slug: row.slug,
        role_name: row.role_name,
        record_scope: row.record_scope,
        approval_limit: row.approval_limit,
      });
    }
    if (row.perm_module && row.perm_action) {
      permissionSet.add(`${row.perm_module}:${row.perm_action}`);
    }
  }

  let primaryRole = null;
  let recordScope = 'own'; // Strictest default
  let approvalLimit = 0;

  for (const r of activeRoles) {
    if (!primaryRole || (SCOPE_RANK[r.record_scope] || 0) > (SCOPE_RANK[primaryRole.record_scope] || 0)) {
      primaryRole = r;
    }
    if ((SCOPE_RANK[r.record_scope] || 0) > (SCOPE_RANK[recordScope] || 0)) {
      recordScope = r.record_scope;
    }
    const lim = Number(r.approval_limit || 0);
    if (lim > approvalLimit) approvalLimit = lim;
  }

  return {
    userId: user.id,
    organizationId: user.organization_id,
    branchId: primaryRole?.assignment_branch_id ?? user.branch_id ?? null,
    regionName: user.region_name ?? null,
    roleId: primaryRole?.role_id ?? null,
    roleSlug: primaryRole?.slug ?? null,
    recordScope,
    approvalLimit,
    permissions: permissionSet,
    permissionList: Array.from(permissionSet).sort(),
    user,
  };
}

/**
 * Deny-by-default RBAC middleware.
 */
export function requirePermission(module, action) {
  const key = `${module}:${action}`;
  return (req, res, next) => {
    if (!req.auth || !req.auth.organizationId) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (
      req.auth.isSuperAdmin ||
      ['platform_super_admin', 'super_admin'].includes(req.auth.user?.role) ||
      ['platform_super_admin', 'super_admin'].includes(req.auth.roleSlug)
    ) {
      return next();
    }
    if (!req.auth.permissions || !req.auth.permissions.has(key)) {
      return res.status(403).json({
        error: `Forbidden: missing permission ${key}`,
      });
    }
    next();
  };
}

/**
 * Build parameterized SQL WHERE clause enforcing tenant isolation (`organization_id`)
 * and record scope (`own`, `assigned`, `branch`, `region`, `org`).
 */
export function buildScopeFilter({
  auth,
  alias = '',
  userColumn = 'created_by',
  assigneeColumn = 'assigned_to',
  branchColumn = 'branch_id',
  regionColumn = null,
  startIndex = 1,
}) {
  if (!auth || !auth.organizationId) {
    throw new Error('buildScopeFilter requires authenticated auth context with organizationId');
  }

  const prefix = alias ? `${alias}.` : '';
  const params = [auth.organizationId];
  let idx = startIndex;
  const clauses = [`${prefix}organization_id = $${idx}`];
  idx += 1;

  const scope = auth.recordScope || 'own';

  if (scope === 'org') {
    // Organization-wide visibility within tenant
  } else if (scope === 'region') {
    if (regionColumn && auth.regionName) {
      clauses.push(`${prefix}${regionColumn} = $${idx}`);
      params.push(auth.regionName);
      idx += 1;
    } else if (branchColumn && auth.branchId) {
      clauses.push(`${prefix}${branchColumn} = $${idx}`);
      params.push(auth.branchId);
      idx += 1;
    } else if (userColumn) {
      clauses.push(`${prefix}${userColumn} = $${idx}`);
      params.push(auth.userId);
      idx += 1;
    }
  } else if (scope === 'branch') {
    if (branchColumn && auth.branchId) {
      clauses.push(`${prefix}${branchColumn} = $${idx}`);
      params.push(auth.branchId);
      idx += 1;
    } else if (assigneeColumn && userColumn) {
      clauses.push(`(${prefix}${assigneeColumn} = $${idx} OR ${prefix}${userColumn} = $${idx})`);
      params.push(auth.userId);
      idx += 1;
    } else if (userColumn) {
      clauses.push(`${prefix}${userColumn} = $${idx}`);
      params.push(auth.userId);
      idx += 1;
    }
  } else if (scope === 'assigned') {
    if (assigneeColumn && userColumn) {
      clauses.push(`(${prefix}${assigneeColumn} = $${idx} OR ${prefix}${userColumn} = $${idx})`);
      params.push(auth.userId);
      idx += 1;
    } else if (assigneeColumn) {
      clauses.push(`${prefix}${assigneeColumn} = $${idx}`);
      params.push(auth.userId);
      idx += 1;
    } else if (userColumn) {
      clauses.push(`${prefix}${userColumn} = $${idx}`);
      params.push(auth.userId);
      idx += 1;
    }
  } else {
    // 'own' or any unrecognized scope -> strictest isolation
    const col = userColumn || assigneeColumn;
    if (!col) {
      throw new Error('buildScopeFilter requires userColumn or assigneeColumn for own scope');
    }
    clauses.push(`${prefix}${col} = $${idx}`);
    params.push(auth.userId);
    idx += 1;
  }

  return {
    clause: clauses.join(' AND '),
    params,
    nextIndex: idx,
  };
}
