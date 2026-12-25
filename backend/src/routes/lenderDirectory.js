import express from 'express';
import { query } from '../db/index.js';
import { authenticateToken, requireGlobalCustomerAuth } from '../middleware/auth.js';
import { sendServerError } from '../utils/httpErrors.js';

const router = express.Router();

const ADMIN_OWNER_ROLES = ['platform_super_admin', 'super_admin', 'business_owner'];

function isAdminOrOwner(req) {
  const roleSlug = req.auth?.roleSlug || req.auth?.user?.role || req.user?.role;
  return ADMIN_OWNER_ROLES.includes(roleSlug);
}

// GET /api/lender-directory/me
router.get('/me', authenticateToken, async (req, res) => {
  if (!isAdminOrOwner(req)) {
    return res.status(403).json({ error: 'Forbidden: only owner or admin can access directory profile' });
  }
  const orgId = Number(req.user?.organization_id);
  if (!Number.isInteger(orgId) || orgId <= 0) {
    return res.status(400).json({ error: 'Organization context required' });
  }

  try {
    const { rows } = await query(
      `SELECT organization_id, is_listed, is_verified, display_name, area, city, pincode, address,
              latitude, longitude, loan_types, min_amount, max_amount, indicative_rate_note, working_hours,
              created_at, updated_at
       FROM lender_directory_profiles
       WHERE organization_id = $1`,
      [orgId]
    );
    if (rows.length === 0) {
      return res.json({
        organization_id: orgId,
        is_listed: true,
        display_name: '',
        city: '',
        area: '',
        pincode: '',
        loan_types: [],
      });
    }
    return res.json(rows[0]);
  } catch (err) {
    return sendServerError(res, err, 'lenderDirectory.getMe');
  }
});

// PUT /api/lender-directory/me
router.put('/me', authenticateToken, async (req, res) => {
  if (!isAdminOrOwner(req)) {
    return res.status(403).json({ error: 'Forbidden: only owner or admin can update directory profile' });
  }
  const orgId = Number(req.user?.organization_id);
  if (!Number.isInteger(orgId) || orgId <= 0) {
    return res.status(400).json({ error: 'Organization context required' });
  }

  try {
    const {
      is_listed,
      display_name,
      area,
      city,
      pincode,
      address,
      latitude,
      longitude,
      loan_types,
      min_amount,
      max_amount,
      indicative_rate_note,
      working_hours,
    } = req.body || {};

    const cleanDisplayName = typeof display_name === 'string' ? display_name.trim() : '';
    const cleanCity = typeof city === 'string' ? city.trim() : '';
    const cleanPincode = typeof pincode === 'string' ? pincode.trim() : '';

    if (!cleanDisplayName) {
      return res.status(400).json({ error: 'display_name is required' });
    }
    if (!cleanCity) {
      return res.status(400).json({ error: 'city is required' });
    }
    if (!cleanPincode) {
      return res.status(400).json({ error: 'pincode is required' });
    }

    let latVal = null;
    let lngVal = null;
    const hasLat = latitude !== undefined && latitude !== null && String(latitude).trim() !== '';
    const hasLng = longitude !== undefined && longitude !== null && String(longitude).trim() !== '';
    if (hasLat !== hasLng) {
      return res.status(400).json({ error: 'Both latitude and longitude must be provided together' });
    }
    if (hasLat && hasLng) {
      latVal = Number(latitude);
      lngVal = Number(longitude);
      if (!Number.isFinite(latVal) || latVal < -90 || latVal > 90) {
        return res.status(400).json({ error: 'latitude must be between -90 and 90' });
      }
      if (!Number.isFinite(lngVal) || lngVal < -180 || lngVal > 180) {
        return res.status(400).json({ error: 'longitude must be between -180 and 180' });
      }
    }

    let minAmt = null;
    let maxAmt = null;
    if (min_amount !== undefined && min_amount !== null && String(min_amount).trim() !== '') {
      minAmt = Number(min_amount);
      if (!Number.isFinite(minAmt) || minAmt < 0) {
        return res.status(400).json({ error: 'min_amount must be a non-negative number' });
      }
    }
    if (max_amount !== undefined && max_amount !== null && String(max_amount).trim() !== '') {
      maxAmt = Number(max_amount);
      if (!Number.isFinite(maxAmt) || maxAmt < 0) {
        return res.status(400).json({ error: 'max_amount must be a non-negative number' });
      }
    }
    if (minAmt !== null && maxAmt !== null && minAmt > maxAmt) {
      return res.status(400).json({ error: 'min_amount cannot exceed max_amount' });
    }

    let cleanLoanTypes = [];
    if (loan_types !== undefined) {
      if (!Array.isArray(loan_types)) {
        return res.status(400).json({ error: 'loan_types must be an array of strings' });
      }
      cleanLoanTypes = loan_types
        .map((t) => (typeof t === 'string' ? t.trim() : ''))
        .filter(Boolean);
    }

    const cleanArea = typeof area === 'string' && area.trim() ? area.trim() : null;
    const cleanAddress = typeof address === 'string' && address.trim() ? address.trim() : null;
    const cleanRateNote =
      typeof indicative_rate_note === 'string' && indicative_rate_note.trim() ? indicative_rate_note.trim() : null;
    const cleanHours = typeof working_hours === 'string' && working_hours.trim() ? working_hours.trim() : null;
    const listedBool = is_listed === undefined ? true : Boolean(is_listed);

    const { rows } = await query(
      `INSERT INTO lender_directory_profiles
       (organization_id, is_listed, is_verified, display_name, area, city, pincode, address,
        latitude, longitude, loan_types, min_amount, max_amount, indicative_rate_note, working_hours)
       VALUES ($1, $2, false, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $13, $14)
       ON CONFLICT (organization_id) DO UPDATE
         SET is_listed = EXCLUDED.is_listed,
             display_name = EXCLUDED.display_name,
             area = EXCLUDED.area,
             city = EXCLUDED.city,
             pincode = EXCLUDED.pincode,
             address = EXCLUDED.address,
             latitude = EXCLUDED.latitude,
             longitude = EXCLUDED.longitude,
             loan_types = EXCLUDED.loan_types,
             min_amount = EXCLUDED.min_amount,
             max_amount = EXCLUDED.max_amount,
             indicative_rate_note = EXCLUDED.indicative_rate_note,
             working_hours = EXCLUDED.working_hours,
             updated_at = NOW()
       RETURNING organization_id, is_listed, is_verified, display_name, area, city, pincode, address,
                 latitude, longitude, loan_types, min_amount, max_amount, indicative_rate_note, working_hours,
                 created_at, updated_at`,
      [
        orgId,
        listedBool,
        cleanDisplayName,
        cleanArea,
        cleanCity,
        cleanPincode,
        cleanAddress,
        latVal,
        lngVal,
        JSON.stringify(cleanLoanTypes),
        minAmt,
        maxAmt,
        cleanRateNote,
        cleanHours,
      ]
    );

    return res.json(rows[0]);
  } catch (err) {
    return sendServerError(res, err, 'lenderDirectory.updateMe');
  }
});

// GET /api/lender-directory/search
router.get('/search', requireGlobalCustomerAuth, async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
    const pincode = typeof req.query.pincode === 'string' ? req.query.pincode.trim() : '';
    const loanType = typeof req.query.loan_type === 'string' ? req.query.loan_type.trim() : '';
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const hasLat = req.query.lat !== undefined && String(req.query.lat).trim() !== '';
    const hasLng = req.query.lng !== undefined && String(req.query.lng).trim() !== '';
    let userLat = null;
    let userLng = null;
    if (hasLat && hasLng) {
      const parsedLat = Number(req.query.lat);
      const parsedLng = Number(req.query.lng);
      if (
        Number.isFinite(parsedLat) &&
        parsedLat >= -90 &&
        parsedLat <= 90 &&
        Number.isFinite(parsedLng) &&
        parsedLng >= -180 &&
        parsedLng <= 180
      ) {
        userLat = parsedLat;
        userLng = parsedLng;
      }
    }

    let radiusKm = null;
    if (req.query.radius_km !== undefined && String(req.query.radius_km).trim() !== '') {
      const parsedRadius = Number(req.query.radius_km);
      if (Number.isFinite(parsedRadius) && parsedRadius > 0 && parsedRadius <= 500) {
        radiusKm = parsedRadius;
      }
    }

    const params = [];
    const whereClauses = ['is_listed = true'];

    if (q) {
      params.push(`%${q}%`);
      const pIdx = params.length;
      whereClauses.push(
        `(city ILIKE $${pIdx} OR COALESCE(area, '') ILIKE $${pIdx} OR pincode ILIKE $${pIdx} OR display_name ILIKE $${pIdx})`
      );
    }

    if (city) {
      params.push(`%${city}%`);
      whereClauses.push(`city ILIKE $${params.length}`);
    }

    if (pincode) {
      params.push(pincode);
      whereClauses.push(`pincode = $${params.length}`);
    }

    if (loanType) {
      params.push(JSON.stringify([loanType]));
      whereClauses.push(`loan_types @> $${params.length}::jsonb`);
    }

    let distanceSelect = 'NULL::double precision AS distance_km';
    let orderBy = 'is_verified DESC, display_name ASC';

    if (userLat !== null && userLng !== null) {
      params.push(userLat, userLng);
      const latIdx = params.length - 1;
      const lngIdx = params.length;
      const cosDot = `COS(RADIANS(CAST($${latIdx} AS DOUBLE PRECISION))) * COS(RADIANS(latitude)) * COS(RADIANS(longitude) - RADIANS(CAST($${lngIdx} AS DOUBLE PRECISION))) + SIN(RADIANS(CAST($${latIdx} AS DOUBLE PRECISION))) * SIN(RADIANS(latitude))`;
      const clampedDot = `CASE WHEN (${cosDot}) > 1.0 THEN 1.0 WHEN (${cosDot}) < -1.0 THEN -1.0 ELSE (${cosDot}) END`;
      const haversineExpr = `(6371.0 * ACOS(${clampedDot}))`;
      distanceSelect = `CASE WHEN latitude IS NOT NULL AND longitude IS NOT NULL THEN ${haversineExpr} ELSE NULL END AS distance_km`;
      orderBy = 'distance_km ASC NULLS LAST, is_verified DESC, display_name ASC';

      if (radiusKm !== null) {
        params.push(radiusKm);
        whereClauses.push(
          `latitude IS NOT NULL AND longitude IS NOT NULL AND ${haversineExpr} <= CAST($${params.length} AS DOUBLE PRECISION)`
        );
      }
    }

    params.push(limit, offset);
    const limitIdx = params.length - 1;
    const offsetIdx = params.length;

    const sql = `
      SELECT
        organization_id,
        display_name,
        is_verified,
        area,
        city,
        pincode,
        address,
        latitude,
        longitude,
        loan_types,
        min_amount,
        max_amount,
        indicative_rate_note,
        working_hours,
        ${distanceSelect}
      FROM lender_directory_profiles
      WHERE ${whereClauses.join(' AND ')}
      ORDER BY ${orderBy}
      LIMIT $${limitIdx} OFFSET $${offsetIdx}
    `;

    const { rows } = await query(sql, params);
    return res.json({
      lenders: rows.map((row) => ({
        ...row,
        distance_km: row.distance_km === null || row.distance_km === undefined ? null : +Number(row.distance_km).toFixed(2),
      })),
    });
  } catch (err) {
    return sendServerError(res, err, 'lenderDirectory.search');
  }
});

export default router;
