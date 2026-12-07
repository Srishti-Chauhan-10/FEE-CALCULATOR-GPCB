-- GPCB Fee Calculator Centralized Cloud PostgreSQL Schema
-- Compatible with Supabase / Neon PostgreSQL 15+

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Users & Authentication
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username VARCHAR(64) NOT NULL UNIQUE,
  email VARCHAR(255) NOT NULL UNIQUE,
  full_name VARCHAR(150) NOT NULL,
  password_hash TEXT NOT NULL,
  role VARCHAR(20) NOT NULL CHECK (role IN ('admin', 'staff')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  failed_login_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  ip_address VARCHAR(64),
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

-- 2. Core Applications Table
CREATE TABLE IF NOT EXISTS applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_uid VARCHAR(32) NOT NULL UNIQUE,
  sector_code VARCHAR(40) NOT NULL CHECK (sector_code IN (
    'genset',
    'aqua_culture',
    'coffee_pulping',
    'mining',
    'industrial',
    'local_bodies'
  )),
  sector_name VARCHAR(100) NOT NULL,
  consent_type VARCHAR(10) NOT NULL CHECK (consent_type IN ('CTE', 'CTO')),
  years INTEGER,
  water_act BOOLEAN NOT NULL DEFAULT FALSE,
  air_act BOOLEAN NOT NULL DEFAULT FALSE,
  annual_cf NUMERIC(14, 2) NOT NULL DEFAULT 0,
  subtotal_fee NUMERIC(14, 2) NOT NULL DEFAULT 0,
  discount_percent NUMERIC(5, 2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  final_fee NUMERIC(14, 2) NOT NULL DEFAULT 0,
  pending_confirmation BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(30) NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED')),
  applicant_name VARCHAR(200),
  applicant_email VARCHAR(255),
  applicant_phone VARCHAR(30),
  notes TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  submission_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  modified_by UUID REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_at_least_one_act CHECK (water_act OR air_act)
);

CREATE INDEX IF NOT EXISTS idx_applications_sector_code ON applications(sector_code);
CREATE INDEX IF NOT EXISTS idx_applications_submission_date ON applications(submission_date DESC);
CREATE INDEX IF NOT EXISTS idx_applications_status ON applications(status);

-- 3. Six Sector-Specific Detail Tables (1-to-1 with applications)
CREATE TABLE IF NOT EXISTS sector_genset_details (
  application_id UUID PRIMARY KEY REFERENCES applications(id) ON DELETE CASCADE,
  dg_rating_kva NUMERIC(12, 2) NOT NULL CHECK (dg_rating_kva > 0),
  slab_id VARCHAR(50) NOT NULL,
  slab_label VARCHAR(120) NOT NULL
);

CREATE TABLE IF NOT EXISTS sector_industrial_details (
  application_id UUID PRIMARY KEY REFERENCES applications(id) ON DELETE CASCADE,
  dg_rating_kva NUMERIC(12, 2) NOT NULL CHECK (dg_rating_kva > 0),
  slab_id VARCHAR(50) NOT NULL,
  slab_label VARCHAR(120) NOT NULL
);

CREATE TABLE IF NOT EXISTS sector_local_bodies_details (
  application_id UUID PRIMARY KEY REFERENCES applications(id) ON DELETE CASCADE,
  dg_rating_kva NUMERIC(12, 2) NOT NULL CHECK (dg_rating_kva > 0),
  slab_id VARCHAR(50) NOT NULL,
  slab_label VARCHAR(120) NOT NULL
);

CREATE TABLE IF NOT EXISTS sector_aqua_culture_details (
  application_id UUID PRIMARY KEY REFERENCES applications(id) ON DELETE CASCADE,
  leasehold_area_ha NUMERIC(12, 2) NOT NULL CHECK (leasehold_area_ha > 0),
  slab_id VARCHAR(50) NOT NULL,
  slab_label VARCHAR(120) NOT NULL,
  pending_confirmation BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS sector_coffee_pulping_details (
  application_id UUID PRIMARY KEY REFERENCES applications(id) ON DELETE CASCADE,
  pulping_type VARCHAR(20) NOT NULL CHECK (pulping_type IN ('wet', 'dry')),
  pulping_label VARCHAR(60) NOT NULL,
  basic_fee NUMERIC(12, 2) NOT NULL,
  pulping_factor NUMERIC(6, 2) NOT NULL
);

CREATE TABLE IF NOT EXISTS sector_mining_details (
  application_id UUID PRIMARY KEY REFERENCES applications(id) ON DELETE CASCADE,
  mineral_id VARCHAR(80) NOT NULL,
  mineral_label VARCHAR(120) NOT NULL,
  mineral_factor NUMERIC(6, 2) NOT NULL,
  leasehold_area_ha NUMERIC(12, 2) NOT NULL CHECK (leasehold_area_ha > 0),
  area_factor_id VARCHAR(50) NOT NULL,
  area_factor_label VARCHAR(100) NOT NULL,
  area_factor NUMERIC(6, 2) NOT NULL,
  consented_capacity NUMERIC(14, 2) NOT NULL CHECK (consented_capacity > 0),
  mining_type VARCHAR(30) NOT NULL CHECK (mining_type IN ('open_cast', 'underground')),
  mining_type_label VARCHAR(80) NOT NULL,
  mining_type_factor NUMERIC(6, 2) NOT NULL
);

-- 4. Audit Logs (Immutable history)
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID,
  application_uid VARCHAR(32),
  action VARCHAR(20) NOT NULL CHECK (action IN ('CREATE', 'UPDATE', 'DELETE')),
  performed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  performed_by_name VARCHAR(150),
  performed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  previous_values JSONB,
  new_values JSONB
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_app_id ON audit_logs(application_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_performed_at ON audit_logs(performed_at DESC);

-- 5. Transactional Outbox for Excel Synchronization
CREATE TABLE IF NOT EXISTS excel_sync_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL,
  application_uid VARCHAR(32) NOT NULL,
  sector_code VARCHAR(40) NOT NULL,
  operation VARCHAR(20) NOT NULL CHECK (operation IN ('UPSERT', 'DELETE')),
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SUCCESS', 'FAILED')),
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  synced_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_excel_outbox_status ON excel_sync_outbox(status, created_at);

-- 6. State Discounts
CREATE TABLE IF NOT EXISTS state_discounts (
  activity_type VARCHAR(100) PRIMARY KEY,
  percent NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (percent >= 0 AND percent <= 100),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL
);

-- 7. Row Level Security (Supabase compatibility)
-- Backend connects with service role / pooler; RLS prevents direct anon key access.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE excel_sync_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE state_discounts ENABLE ROW LEVEL SECURITY;
