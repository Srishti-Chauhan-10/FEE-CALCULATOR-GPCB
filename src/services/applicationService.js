import crypto from 'node:crypto';
import { getPool, withTransaction } from '../db/pool.js';
import { calculateConsentFee } from './feeCalculator.js';

export const SECTOR_MAP = {
  'Genset as the only source': {
    code: 'genset',
    table: 'sector_genset_details',
    sheetName: 'Genset as the Only Source',
  },
  'Aqua Culture Activities': {
    code: 'aqua_culture',
    table: 'sector_aqua_culture_details',
    sheetName: 'Aqua Culture Activities',
  },
  'Coffee Pulping Activities': {
    code: 'coffee_pulping',
    table: 'sector_coffee_pulping_details',
    sheetName: 'Coffee Pulping Activities',
  },
  'Mining Projects': {
    code: 'mining',
    table: 'sector_mining_details',
    sheetName: 'Mining Projects',
  },
  'Industrial Sectors': {
    code: 'industrial',
    table: 'sector_industrial_details',
    sheetName: 'Industrial Sectors',
  },
  'Local Bodies & Infrastructure Projects': {
    code: 'local_bodies',
    table: 'sector_local_bodies_details',
    sheetName: 'Local Bodies & Infrastructure',
  },
};

export const CODE_TO_SECTOR = Object.fromEntries(
  Object.entries(SECTOR_MAP).map(([name, info]) => [info.code, { name, ...info }])
);

function generateApplicationUid() {
  const year = new Date().getFullYear();
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `GPCB-${year}-${rand}`;
}

async function insertSectorDetails(client, appId, sectorCode, r) {
  const inp = r.inputs || {};
  if (sectorCode === 'genset') {
    const table = CODE_TO_SECTOR[sectorCode].table;
    await client.query(
      `INSERT INTO ${table} (application_id, dg_rating_kva, slab_id, slab_label)
       VALUES ($1, $2, $3, $4)`,
      [appId, inp.dgRatingKva, r.slab.id, r.slab.label]
    );
  } else if (sectorCode === 'industrial') {
    await client.query(
      `INSERT INTO sector_industrial_details (application_id, dg_rating_kva, slab_id, slab_label)
       VALUES ($1, $2, $3, $4)`,
      [
        appId,
        inp.capitalInvestmentRs,
        inp.industryCategoryId || r.slab.id,
        `${inp.industryCategoryLabel} | ₹${inp.capitalInvestmentLakhs} Lakhs | ${r.slab.label}`,
      ]
    );
  } else if (sectorCode === 'local_bodies') {
    const isCte = inp.consentTypeCode === 'CTE';
    await client.query(
      `INSERT INTO sector_local_bodies_details (application_id, dg_rating_kva, slab_id, slab_label)
       VALUES ($1, $2, $3, $4)`,
      isCte
        ? [
            appId,
            inp.capitalInvestmentRs,
            inp.industryCategoryId || r.slab.id,
            `${inp.industryCategoryLabel} | ₹${inp.capitalInvestmentLakhs} Lakhs | ${r.slab.label}`,
          ]
        : [
            appId,
            inp.sewageKld,
            inp.projectTypeId || r.slab.id,
            `${inp.landOwnershipLabel} | ${inp.projectTypeLabel} | ${r.slab.label}`,
          ]
    );
  } else if (sectorCode === 'aqua_culture') {
    await client.query(
      `INSERT INTO sector_aqua_culture_details
       (application_id, leasehold_area_ha, slab_id, slab_label, pending_confirmation)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        appId,
        inp.leaseholdAreaHectares ?? inp.leaseholdAreaHa ?? inp.leaseholdArea,
        r.slab.id,
        r.slab.label,
        Boolean(r.pendingConfirmation),
      ]
    );
  } else if (sectorCode === 'coffee_pulping') {
    await client.query(
      `INSERT INTO sector_coffee_pulping_details
       (application_id, pulping_type, pulping_label, basic_fee, pulping_factor)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        appId,
        inp.pulpingTypeId || inp.pulpingType || r.pulpingType?.id || 'wet',
        inp.pulpingTypeLabel || r.pulpingType?.label || '',
        r.basicFee ?? 5000,
        inp.pulpingFactor ?? r.pulpingFactor ?? r.pulpingType?.factor ?? 1,
      ]
    );
  } else if (sectorCode === 'mining') {
    await client.query(
      `INSERT INTO sector_mining_details
       (application_id, mineral_id, mineral_label, mineral_factor,
        leasehold_area_ha, area_factor_id, area_factor_label, area_factor,
        consented_capacity, mining_type, mining_type_label, mining_type_factor)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        appId,
        inp.mineralId || r.mineral?.id || inp.mineral || '',
        inp.mineralLabel || r.mineral?.label || inp.mineral || '',
        inp.mineralFactor ?? r.mineralFactor ?? r.mineral?.factor ?? 1,
        inp.leaseholdAreaHectares ?? inp.leaseholdAreaHa ?? inp.leaseholdArea,
        r.areaFactorObj?.id || 'area',
        inp.areaTierLabel || r.areaFactorObj?.label || '',
        inp.areaFactor ?? r.areaFactor ?? 1,
        inp.consentedCapacity,
        inp.miningTypeId || r.miningType?.id || inp.miningType || '',
        inp.miningTypeLabel || r.miningType?.label || inp.miningType || '',
        inp.miningTypeFactor ?? r.miningTypeFactor ?? r.miningType?.factor ?? 1,
      ]
    );
  }
}

export async function createApplication(payload, user = null) {
  const outcome = calculateConsentFee(payload);
  if (!outcome.valid) {
    return { ok: false, status: 400, errors: outcome.errors };
  }

  const r = outcome.result;
  const inp = r.inputs || {};
  const activityType = inp.activityType || payload.activityType;
  const sectorInfo = SECTOR_MAP[activityType];
  if (!sectorInfo) {
    return { ok: false, status: 400, errors: { activityType: 'Unsupported sector.' } };
  }

  const appUid = generateApplicationUid();
  const created = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO applications (
        application_uid, sector_code, sector_name, consent_type, years,
        water_act, air_act, annual_cf, subtotal_fee, discount_percent,
        discount_amount, final_fee, pending_confirmation, status,
        applicant_name, applicant_email, applicant_phone, notes,
        created_by, modified_by
      ) VALUES (
        $1, $2, $3, $4, $5,
        $6, $7, $8, $9, $10,
        $11, $12, $13, $14,
        $15, $16, $17, $18,
        $19, $19
      ) RETURNING *`,
      [
        appUid,
        sectorInfo.code,
        activityType,
        inp.consentTypeCode,
        inp.years ?? null,
        Boolean(inp.acts?.water),
        Boolean(inp.acts?.air),
        r.breakup?.annualConsentFee ?? 0,
        r.summary?.subtotal ?? 0,
        r.summary?.stateDiscountPercent ?? 0,
        r.summary?.discountAmount ?? 0,
        r.summary?.finalPayableFee ?? 0,
        Boolean(r.pendingConfirmation),
        'SUBMITTED',
        payload.applicantName?.trim() || null,
        payload.applicantEmail?.trim() || null,
        payload.applicantPhone?.trim() || null,
        payload.notes?.trim() || null,
        user?.id || null,
      ]
    );

    const app = rows[0];
    await insertSectorDetails(client, app.id, sectorInfo.code, r);

    await client.query(
      `INSERT INTO audit_logs (application_id, application_uid, action, performed_by, performed_by_name, new_values)
       VALUES ($1, $2, 'CREATE', $3, $4, $5)`,
      [
        app.id,
        app.application_uid,
        user?.id || null,
        user?.fullName || payload.applicantName?.trim() || 'Public Applicant',
        JSON.stringify({ application: app, calculation: r }),
      ]
    );

    await client.query(
      `INSERT INTO excel_sync_outbox (application_id, application_uid, sector_code, operation)
       VALUES ($1, $2, $3, 'UPSERT')`,
      [app.id, app.application_uid, sectorInfo.code]
    );

    return app;
  });

  return { ok: true, status: 201, application: created };
}

export async function getApplicationById(id) {
  const pool = getPool();
  const { rows } = await pool.query('SELECT * FROM applications WHERE id = $1', [id]);
  if (rows.length === 0) return null;

  const app = rows[0];
  const table = CODE_TO_SECTOR[app.sector_code]?.table;
  let details = null;
  if (table) {
    const det = await pool.query(`SELECT * FROM ${table} WHERE application_id = $1`, [app.id]);
    details = det.rows[0] || null;
  }
  return { ...app, details };
}

export async function updateApplication(id, payload, user) {
  const existing = await getApplicationById(id);
  if (!existing) {
    return { ok: false, status: 404, error: 'Application not found.' };
  }

  const expectedVersion = Number(payload.version);
  if (Number.isInteger(expectedVersion) && expectedVersion !== existing.version) {
    return {
      ok: false,
      status: 409,
      conflict: true,
      error: 'This record was modified by another user. Please review the latest version.',
      latestRecord: existing,
    };
  }

  const outcome = calculateConsentFee(payload);
  if (!outcome.valid) {
    return { ok: false, status: 400, errors: outcome.errors };
  }

  const r = outcome.result;
  const sectorInfo = SECTOR_MAP[r.activityType];
  if (!sectorInfo || sectorInfo.code !== existing.sector_code) {
    return {
      ok: false,
      status: 400,
      error: 'Changing sector of an existing application is not permitted.',
    };
  }

  const updated = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE applications SET
        consent_type = $1,
        years = $2,
        water_act = $3,
        air_act = $4,
        annual_cf = $5,
        subtotal_fee = $6,
        discount_percent = $7,
        discount_amount = $8,
        final_fee = $9,
        pending_confirmation = $10,
        status = $11,
        applicant_name = $12,
        applicant_email = $13,
        applicant_phone = $14,
        notes = $15,
        version = version + 1,
        updated_at = NOW(),
        modified_by = $16
      WHERE id = $17 AND version = $18
      RETURNING *`,
      [
        r.consentType.shortCode,
        r.years ?? null,
        Boolean(r.acts.water),
        Boolean(r.acts.air),
        r.annualConsentFee ?? 0,
        r.subtotalFee ?? 0,
        r.discountPercent ?? 0,
        r.discountAmount ?? 0,
        r.finalFee ?? 0,
        Boolean(r.pendingConfirmation),
        payload.status || existing.status,
        payload.applicantName !== undefined ? payload.applicantName?.trim() || null : existing.applicant_name,
        payload.applicantEmail !== undefined ? payload.applicantEmail?.trim() || null : existing.applicant_email,
        payload.applicantPhone !== undefined ? payload.applicantPhone?.trim() || null : existing.applicant_phone,
        payload.notes !== undefined ? payload.notes?.trim() || null : existing.notes,
        user.id,
        id,
        existing.version,
      ]
    );

    if (rows.length === 0) {
      throw new Error('CONFLICT');
    }

    const app = rows[0];
    await client.query(`DELETE FROM ${sectorInfo.table} WHERE application_id = $1`, [id]);
    await insertSectorDetails(client, id, sectorInfo.code, r);

    await client.query(
      `INSERT INTO audit_logs (application_id, application_uid, action, performed_by, performed_by_name, previous_values, new_values)
       VALUES ($1, $2, 'UPDATE', $3, $4, $5, $6)`,
      [
        app.id,
        app.application_uid,
        user.id,
        user.fullName,
        JSON.stringify(existing),
        JSON.stringify({ application: app, calculation: r }),
      ]
    );

    await client.query(
      `INSERT INTO excel_sync_outbox (application_id, application_uid, sector_code, operation)
       VALUES ($1, $2, $3, 'UPSERT')`,
      [app.id, app.application_uid, sectorInfo.code]
    );

    return app;
  }).catch(async (err) => {
    if (err.message === 'CONFLICT') return null;
    throw err;
  });

  if (!updated) {
    const latestRecord = await getApplicationById(id);
    return {
      ok: false,
      status: 409,
      conflict: true,
      error: 'Concurrent edit detected. Please review the latest record.',
      latestRecord,
    };
  }

  return { ok: true, status: 200, application: updated };
}

export async function deleteApplication(id, user) {
  const existing = await getApplicationById(id);
  if (!existing) {
    return { ok: false, status: 404, error: 'Application not found.' };
  }

  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO audit_logs (application_id, application_uid, action, performed_by, performed_by_name, previous_values)
       VALUES ($1, $2, 'DELETE', $3, $4, $5)`,
      [existing.id, existing.application_uid, user.id, user.fullName, JSON.stringify(existing)]
    );

    await client.query(
      `INSERT INTO excel_sync_outbox (application_id, application_uid, sector_code, operation)
       VALUES ($1, $2, $3, 'DELETE')`,
      [existing.id, existing.application_uid, existing.sector_code]
    );

    await client.query('DELETE FROM applications WHERE id = $1', [id]);
  });

  return { ok: true, status: 200 };
}

export async function listApplications({
  sectorCode = '',
  search = '',
  status = '',
  dateFrom = '',
  dateTo = '',
  page = 1,
  limit = 20,
} = {}) {
  const pool = getPool();
  const where = [];
  const params = [];
  let idx = 1;

  if (sectorCode) {
    where.push(`sector_code = $${idx++}`);
    params.push(sectorCode);
  }
  if (status) {
    where.push(`status = $${idx++}`);
    params.push(status);
  }
  if (search) {
    where.push(`(application_uid ILIKE $${idx} OR applicant_name ILIKE $${idx} OR applicant_email ILIKE $${idx})`);
    params.push(`%${search.trim()}%`);
    idx++;
  }
  if (dateFrom) {
    where.push(`submission_date >= $${idx++}`);
    params.push(dateFrom);
  }
  if (dateTo) {
    where.push(`submission_date <= $${idx++}`);
    params.push(dateTo);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const offset = (Math.max(1, Number(page)) - 1) * Math.min(100, Math.max(1, Number(limit)));
  const pageSize = Math.min(100, Math.max(1, Number(limit)));

  const sectorInfo = sectorCode ? CODE_TO_SECTOR[sectorCode] : null;
  const joinSql = sectorInfo ? `LEFT JOIN ${sectorInfo.table} d ON d.application_id = a.id` : '';
  const selectSql = sectorInfo ? 'a.*, d.*' : 'a.*';

  const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM applications a ${whereSql}`, params);
  const dataRes = await pool.query(
    `SELECT ${selectSql} FROM applications a ${joinSql} ${whereSql} ORDER BY a.submission_date DESC LIMIT $${idx++} OFFSET $${idx++}`,
    [...params, pageSize, offset]
  );

  return {
    total: countRes.rows[0].total,
    page: Math.max(1, Number(page)),
    limit: pageSize,
    items: dataRes.rows,
  };
}

export async function getDashboardStats() {
  const pool = getPool();
  const [totalRes, bySectorRes, recentRes, syncRes] = await Promise.all([
    pool.query('SELECT COUNT(*)::int AS total FROM applications'),
    pool.query(
      `SELECT sector_code, sector_name, COUNT(*)::int AS count, COALESCE(SUM(final_fee), 0)::numeric AS total_fees
       FROM applications GROUP BY sector_code, sector_name`
    ),
    pool.query(
      `SELECT id, application_uid, sector_name, consent_type, final_fee, status, submission_date, updated_at
       FROM applications ORDER BY updated_at DESC LIMIT 8`
    ),
    pool.query(
      `SELECT
        COUNT(*) FILTER (WHERE status = 'PENDING')::int AS pending,
        COUNT(*) FILTER (WHERE status = 'FAILED')::int AS failed,
        MAX(synced_at) FILTER (WHERE status = 'SUCCESS') AS last_synced_at
       FROM excel_sync_outbox`
    ),
  ]);

  return {
    totalApplications: totalRes.rows[0].total,
    bySector: bySectorRes.rows,
    recentApplications: recentRes.rows,
    excelSync: syncRes.rows[0],
  };
}

export async function listAuditLogs(limit = 50) {
  const { rows } = await getPool().query(
    `SELECT id, application_id, application_uid, action, performed_by_name, performed_at, previous_values, new_values
     FROM audit_logs ORDER BY performed_at DESC LIMIT $1`,
    [Math.min(200, Math.max(1, Number(limit)))]
  );
  return rows;
}
