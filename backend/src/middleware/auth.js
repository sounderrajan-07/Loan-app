import jwt from 'jsonwebtoken';
import { query } from '../db/index.js';
import { loadAuthContext } from './authz.js';
import { isPerfEnabled, getPerfMetrics } from '../utils/perf.js';

const RAW_JWT_SECRET = process.env.JWT_SECRET;
if (process.env.NODE_ENV === 'production' && (!RAW_JWT_SECRET || RAW_JWT_SECRET.length < 32)) {
  throw new Error('JWT_SECRET must be set (>= 32 characters) in production');
}
export const JWT_SECRET = RAW_JWT_SECRET || 'financepro_dev_secret_change_in_production';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '1d';

export async function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    if (decoded.tokenType === 'customer' || decoded.tokenType === 'global_customer' || decoded.tokenType !== 'staff') {
      return res.status(403).json({ error: 'Invalid token type for staff endpoint' });
    }
    const authT0 = performance.now();
    const authBeforeQ = getPerfMetrics()?.queries ?? 0;
    const auth = await loadAuthContext(decoded.id);
    if (isPerfEnabled()) {
      const authAfterQ = getPerfMetrics()?.queries ?? 0;
      console.log(`[perf] loadAuthContext ${(performance.now() - authT0).toFixed(1)}ms queries=${authAfterQ - authBeforeQ}`);
    }
    if (!auth) {
      return res.status(401).json({ error: 'User no longer exists' });
    }
    if (auth.deactivated) {
      return res.status(403).json({ error: 'Account is deactivated. Contact your administrator.' });
    }

    const isSuper =
      ['platform_super_admin', 'super_admin'].includes(auth.user?.role) ||
      ['platform_super_admin', 'super_admin'].includes(auth.roleSlug);
    if (isSuper) {
      auth.isSuperAdmin = true;
      auth.recordScope = 'org';
      auth.approvalLimit = 1000000000;
      const headerOrgId = req.headers['x-organization-id'];
      if (headerOrgId !== undefined && String(headerOrgId).trim() !== '') {
        const targetOrgId = Number(headerOrgId);
        if (!Number.isInteger(targetOrgId) || targetOrgId <= 0) {
          return res.status(400).json({ error: 'Invalid X-Organization-Id header' });
        }
        const orgContextRes = await query(
          `SELECT
             o.id AS org_id,
             s.id AS session_id,
             s.scope AS session_scope,
             s.expires_at AS session_expires_at,
             b.id AS first_branch_id
           FROM organizations o
           LEFT JOIN support_access_sessions s
             ON s.organization_id = o.id
            AND s.super_admin_id = $2
            AND s.revoked_at IS NULL
            AND s.expires_at > NOW()
           LEFT JOIN branches b
             ON b.organization_id = o.id
           WHERE o.id = $1
           ORDER BY s.id DESC, b.id ASC
           LIMIT 1`,
          [targetOrgId, auth.userId]
        );
        const orgCtx = orgContextRes.rows[0];
        if (!orgCtx || orgCtx.org_id == null) {
          return res.status(404).json({ error: 'Target organization not found' });
        }
        if (!orgCtx.session_id) {
          return res.status(403).json({
            error: 'Support access session expired or not authorized',
            code: 'SUPPORT_ACCESS_REQUIRED',
          });
        }
        const session = {
          id: orgCtx.session_id,
          scope: orgCtx.session_scope,
          expires_at: orgCtx.session_expires_at,
        };

        const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase());
        const isRevokeCall = req.originalUrl?.includes('/support-access/revoke');
        if (session.scope === 'read_only' && isMutating && !isRevokeCall) {
          return res.status(403).json({
            error: 'Read-only support access blocks mutating requests',
            code: 'SUPPORT_ACCESS_READ_ONLY',
          });
        }

        auth.organizationId = targetOrgId;
        auth.actingAsOrg = true;
        auth.supportSessionId = session.id;
        auth.supportSession = {
          session_id: session.id,
          organization_id: targetOrgId,
          scope: session.scope,
          expires_at: session.expires_at,
        };
        auth.branchId = orgCtx.first_branch_id ?? null;
      } else {
        const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase());
        const urlPath = (req.originalUrl || req.url || '').split('?')[0];
        const isPlatformRoute = [
          '/api/organizations',
          '/api/roles',
          '/api/me',
          '/api/auth',
          '/api/audit-logs',
        ].some((prefix) => urlPath === prefix || urlPath.startsWith(`${prefix}/`));
        if (isMutating && !isPlatformRoute) {
          return res.status(400).json({
            error: 'X-Organization-Id header with an active support access session is required for tenant write operations',
            code: 'ORG_CONTEXT_REQUIRED',
          });
        }
      }
    }

    req.auth = auth;
    req.user = {
      id: auth.userId,
      organization_id: auth.organizationId,
      branch_id: auth.branchId,
      email: auth.user.email,
      name: auth.user.name,
      role: isSuper ? 'super_admin' : auth.roleSlug || auth.user.role,
      branch_name: auth.user.branch_name,
    };
    next();
  } catch {
    return res.status(403).json({ error: 'Invalid or expired token' });
  }
}

export function signToken(user) {
  return jwt.sign(
    {
      tokenType: 'staff',
      id: user.id,
      organization_id: user.organization_id,
      branch_id: user.branch_id ?? null,
      email: user.email,
      name: user.name,
      role: user.role,
      branch_name: user.branch_name,
    },
    JWT_SECRET,
    { algorithm: 'HS256', expiresIn: JWT_EXPIRES_IN }
  );
}

export function signCustomerToken(account) {
  return jwt.sign(
    {
      tokenType: 'customer',
      accountId: account.id,
      customerId: account.customer_id,
      organizationId: account.organization_id,
      mustChangePassword: Boolean(account.must_change_password),
    },
    JWT_SECRET,
    { algorithm: 'HS256', expiresIn: JWT_EXPIRES_IN }
  );
}

export async function requireCustomerAuth(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) {
    return res.status(401).json({ error: 'Customer authentication required' });
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    if (decoded.tokenType !== 'customer') {
      return res.status(403).json({ error: 'Only customer portal tokens are permitted here' });
    }
    const { rows } = await query(
      `SELECT id, organization_id, customer_id, login_phone, must_change_password, is_active
       FROM customer_portal_accounts
       WHERE id = $1 AND customer_id = $2 AND organization_id = $3`,
      [decoded.accountId, decoded.customerId, decoded.organizationId]
    );
    const account = rows[0];
    if (!account) {
      return res.status(401).json({ error: 'Customer portal account not found' });
    }
    if (account.is_active === false) {
      return res.status(403).json({ error: 'Portal access is disabled. Contact your branch.' });
    }
    req.customerAuth = {
      accountId: account.id,
      customerId: account.customer_id,
      organizationId: account.organization_id,
      loginPhone: account.login_phone,
      mustChangePassword: Boolean(account.must_change_password),
    };
    next();
  } catch {
    return res.status(403).json({ error: 'Invalid or expired customer token' });
  }
}

export function signGlobalCustomerToken(account) {
  return jwt.sign(
    {
      tokenType: 'global_customer',
      borrowerAccountId: account.id,
    },
    JWT_SECRET,
    { algorithm: 'HS256', expiresIn: JWT_EXPIRES_IN }
  );
}

export async function requireGlobalCustomerAuth(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) {
    return res.status(401).json({ error: 'Borrower authentication required' });
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    if (decoded.tokenType !== 'global_customer') {
      return res.status(403).json({ error: 'Only global borrower tokens are permitted here' });
    }
    const { rows } = await query(
      `SELECT id, full_name, phone, email, city, area, pincode, is_active
       FROM customer_accounts
       WHERE id = $1 AND is_active = true`,
      [decoded.borrowerAccountId]
    );
    const account = rows[0];
    if (!account) {
      return res.status(401).json({ error: 'Borrower account not found or inactive' });
    }
    req.borrowerAccount = {
      id: account.id,
      full_name: account.full_name,
      phone: account.phone,
      email: account.email,
      city: account.city,
      area: account.area,
      pincode: account.pincode,
    };
    next();
  } catch {
    return res.status(403).json({ error: 'Invalid or expired borrower token' });
  }
}
