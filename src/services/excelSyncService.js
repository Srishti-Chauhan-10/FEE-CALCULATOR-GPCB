import ExcelJS from 'exceljs';
import { createClient } from '@supabase/supabase-js';
import { getPool, isDatabaseConfigured } from '../db/pool.js';
import { CODE_TO_SECTOR } from './applicationService.js';

const WORKBOOK_NAME = process.env.EXCEL_WORKBOOK_NAME || 'GPCB_Database.xlsx';
const BUCKET_NAME = process.env.SUPABASE_STORAGE_BUCKET || 'gpcb-reports';

const COMMON_COLUMNS = [
  { header: 'Application ID', key: 'application_uid', width: 20 },
  { header: 'Sector Name', key: 'sector_name', width: 32 },
  { header: 'Submission Date', key: 'submission_date', width: 20 },
  { header: 'Consent Type', key: 'consent_type', width: 14 },
  { header: 'Years', key: 'years', width: 10 },
  { header: 'Water Act', key: 'water_act', width: 12 },
  { header: 'Air Act', key: 'air_act', width: 12 },
  { header: 'Annual CF (INR)', key: 'annual_cf', width: 16 },
  { header: 'Subtotal Fee (INR)', key: 'subtotal_fee', width: 18 },
  { header: 'Discount %', key: 'discount_percent', width: 12 },
  { header: 'Discount Amount (INR)', key: 'discount_amount', width: 20 },
  { header: 'Final Fee (INR)', key: 'final_fee', width: 18 },
  { header: 'Status', key: 'status', width: 15 },
  { header: 'Applicant Name', key: 'applicant_name', width: 24 },
  { header: 'Applicant Email', key: 'applicant_email', width: 26 },
  { header: 'Applicant Phone', key: 'applicant_phone', width: 16 },
];

const SECTOR_EXTRA_COLUMNS = {
  genset: [
    { header: 'DG Rating (KVA)', key: 'dg_rating_kva', width: 16 },
    { header: 'Fee Slab', key: 'slab_label', width: 28 },
  ],
  industrial: [
    { header: 'DG Rating (KVA)', key: 'dg_rating_kva', width: 16 },
    { header: 'Fee Slab', key: 'slab_label', width: 28 },
  ],
  local_bodies: [
    { header: 'DG Rating (KVA)', key: 'dg_rating_kva', width: 16 },
    { header: 'Fee Slab', key: 'slab_label', width: 28 },
  ],
  aqua_culture: [
    { header: 'Leasehold Area (ha)', key: 'leasehold_area_ha', width: 20 },
    { header: 'Fee Slab', key: 'slab_label', width: 26 },
    { header: 'Pending Confirmation', key: 'pending_confirmation', width: 20 },
  ],
  coffee_pulping: [
    { header: 'Pulping Type', key: 'pulping_label', width: 18 },
    { header: 'Basic Fee (INR)', key: 'basic_fee', width: 16 },
    { header: 'Pulping Factor', key: 'pulping_factor', width: 16 },
  ],
  mining: [
    { header: 'Mineral', key: 'mineral_label', width: 24 },
    { header: 'Mineral Factor (MF)', key: 'mineral_factor', width: 18 },
    { header: 'Leasehold Area (ha)', key: 'leasehold_area_ha', width: 20 },
    { header: 'Area Factor (AF)', key: 'area_factor', width: 16 },
    { header: 'Consented Capacity (t/yr)', key: 'consented_capacity', width: 24 },
    { header: 'Mining Type', key: 'mining_type_label', width: 22 },
    { header: 'Mining Factor (TMF)', key: 'mining_type_factor', width: 18 },
  ],
};

function getSupabaseStorage() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function generateWorkbookBuffer(onlySectorCode = null) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'GPCB Fee Calculator System';
  workbook.created = new Date();

  const pool = getPool();
  const sectorCodes = onlySectorCode ? [onlySectorCode] : Object.keys(CODE_TO_SECTOR);

  for (const code of sectorCodes) {
    const info = CODE_TO_SECTOR[code];
    if (!info) continue;

    const sheet = workbook.addWorksheet(info.sheetName, {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    const columns = [...COMMON_COLUMNS, ...(SECTOR_EXTRA_COLUMNS[code] || [])];
    sheet.columns = columns;

    const headerRow = sheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E3A5F' },
    };

    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: columns.length },
    };

    const { rows } = await pool.query(
      `SELECT a.*, d.*
       FROM applications a
       LEFT JOIN ${info.table} d ON d.application_id = a.id
       WHERE a.sector_code = $1
       ORDER BY a.submission_date DESC`,
      [code]
    );

    for (const row of rows) {
      sheet.addRow({
        ...row,
        submission_date: row.submission_date ? new Date(row.submission_date).toISOString().slice(0, 10) : '',
        water_act: row.water_act ? 'Yes' : 'No',
        air_act: row.air_act ? 'Yes' : 'No',
        pending_confirmation: row.pending_confirmation ? 'Yes' : 'No',
        annual_cf: Number(row.annual_cf || 0),
        subtotal_fee: Number(row.subtotal_fee || 0),
        discount_percent: Number(row.discount_percent || 0),
        discount_amount: Number(row.discount_amount || 0),
        final_fee: Number(row.final_fee || 0),
      });
    }
  }

  return workbook.xlsx.writeBuffer();
}

export async function runExcelSync() {
  if (!isDatabaseConfigured()) return { ok: false, reason: 'Database not configured' };
  const pool = getPool();

  const { rows: pending } = await pool.query(
    `SELECT id FROM excel_sync_outbox
     WHERE status = 'PENDING' OR (status = 'FAILED' AND retry_count < 5)
     ORDER BY created_at ASC
     LIMIT 50`
  );

  if (pending.length === 0) {
    return { ok: true, processed: 0 };
  }

  try {
    const buffer = await generateWorkbookBuffer();
    const supabase = getSupabaseStorage();

    if (supabase) {
      const { error } = await supabase.storage
        .from(BUCKET_NAME)
        .upload(WORKBOOK_NAME, buffer, {
          contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          upsert: true,
        });
      if (error) throw new Error(`Supabase Storage upload failed: ${error.message}`);
    }

    const ids = pending.map((r) => r.id);
    await pool.query(
      `UPDATE excel_sync_outbox
       SET status = 'SUCCESS', synced_at = NOW(), last_error = NULL
       WHERE id = ANY($1::uuid[])`,
      [ids]
    );

    return { ok: true, processed: ids.length, cloudUploaded: Boolean(supabase) };
  } catch (err) {
    const ids = pending.map((r) => r.id);
    await pool.query(
      `UPDATE excel_sync_outbox
       SET status = 'FAILED', retry_count = retry_count + 1, last_error = $2
       WHERE id = ANY($1::uuid[])`,
      [ids, err.message]
    );
    return { ok: false, error: err.message };
  }
}

export async function getExcelSyncStatus() {
  const pool = getPool();
  const [summary, errors] = await Promise.all([
    pool.query(
      `SELECT
        COUNT(*) FILTER (WHERE status = 'PENDING')::int AS pending,
        COUNT(*) FILTER (WHERE status = 'FAILED')::int AS failed,
        COUNT(*) FILTER (WHERE status = 'SUCCESS')::int AS success,
        MAX(synced_at) FILTER (WHERE status = 'SUCCESS') AS last_synced_at
       FROM excel_sync_outbox`
    ),
    pool.query(
      `SELECT id, application_uid, sector_code, operation, retry_count, last_error, created_at
       FROM excel_sync_outbox
       WHERE status = 'FAILED'
       ORDER BY created_at DESC LIMIT 10`
    ),
  ]);

  return {
    ...summary.rows[0],
    cloudStorageConfigured: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
    workbookName: WORKBOOK_NAME,
    recentErrors: errors.rows,
  };
}

let syncTimer = null;
export function startExcelSyncWorker() {
  if (syncTimer || !isDatabaseConfigured()) return;
  const intervalMs = Number(process.env.EXCEL_SYNC_INTERVAL_MS) || 15000;
  syncTimer = setInterval(() => {
    runExcelSync().catch((err) => console.error('Excel sync worker error:', err.message));
  }, intervalMs);
  syncTimer.unref();
}
