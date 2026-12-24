import { query } from '../../src/db/index.js';

const SCOPE_RANK = {
  own: 1,
  assigned: 2,
  branch: 3,
  region: 4,
  org: 5,
};

/**
 * Legacy multi-query loadAuthContext preserved strictly for parity testing.
 */
export async function legacyLoadAuthContext(userId) {
  const userRes = await query(
    `SELECT id, organization_id, branch_id, region_name, name, email, role, branch_name, preferred_lang, is_active
     FROM users
     WHERE id = $1`,
    [userId]
  );
  const user = userRes.rows[0];
  if (!user) return null;
  if (user.is_active === false) {
    return { deactivated: true, userId: user.id };
  }

  const rolesRes = await query(
    `SELECT ur.role_id, ur.branch_id AS assignment_branch_id, ur.expires_at,
            r.slug, r.name AS role_name, r.record_scope, r.approval_limit
     FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id AND r.organization_id = ur.organization_id
     WHERE ur.user_id = $1
       AND ur.organization_id = $2
       AND (ur.expires_at IS NULL OR ur.expires_at > CURRENT_TIMESTAMP)`,
    [user.id, user.organization_id]
  );

  const activeRoles = rolesRes.rows;
  let primaryRole = null;
  let recordScope = 'own';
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

  const permissionSet = new Set();
  if (activeRoles.length > 0) {
    const roleIds = activeRoles.map((r) => r.role_id);
    const placeholders = roleIds.map((_, idx) => `$${idx + 1}`).join(',');
    const permRes = await query(
      `SELECT DISTINCT p.module, p.action
       FROM role_permissions rp
       JOIN permissions p ON p.id = rp.permission_id
       WHERE rp.role_id IN (${placeholders})`,
      roleIds
    );
    for (const p of permRes.rows) {
      permissionSet.add(`${p.module}:${p.action}`);
    }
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
