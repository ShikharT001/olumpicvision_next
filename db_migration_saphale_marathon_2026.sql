-- ================================================================
-- SAPHALE LIONS HILL MARATHON 2026 - PostgreSQL Migration
-- Organized by: Lions Club of Saphale (District 3231-A3 | Region 6 | Zone 11)
-- Date: Sunday, 27 December 2026 | Time: 6:30 AM
-- Venue: Rajguru H. M. Pandit Vidyalaya, Saphale (Ghat)
-- Route: Rajguru Vidyalaya -> Tandulwadi Ghat -> Rajguru Vidyalaya
-- ================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Ensure race_categories table exists
CREATE TABLE IF NOT EXISTS race_categories (
  code                TEXT PRIMARY KEY,
  label               TEXT NOT NULL,
  distance_km         NUMERIC(4,1) NOT NULL,
  gender_allowed      TEXT NOT NULL CHECK (gender_allowed IN ('male','female','Both','Mixed')),
  description         TEXT,
  payment_required    BOOLEAN NOT NULL DEFAULT false,
  fee_amount_paise    INTEGER NOT NULL DEFAULT 0
);

ALTER TABLE race_categories
  ADD COLUMN IF NOT EXISTS payment_required BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS fee_amount_paise INTEGER NOT NULL DEFAULT 0;

-- Seed Saphale Lions Hill Marathon 2026 categories from official banner (3, 4, 5, 6, 8 KM)
INSERT INTO race_categories
  (code, label, distance_km, gender_allowed, description, payment_required, fee_amount_paise)
VALUES
  ('3km', '3 KM Hill Run', 3.0, 'Both', 'Saphale Lions Hill Marathon 2026 — 3 KM Track (Rajguru Vidyalaya -> Tandulwadi Ghat -> Rajguru Vidyalaya)', false, 0),
  ('4km', '4 KM Hill Run', 4.0, 'Both', 'Saphale Lions Hill Marathon 2026 — 4 KM Track (Rajguru Vidyalaya -> Tandulwadi Ghat -> Rajguru Vidyalaya)', false, 0),
  ('5km', '5 KM Hill Run', 5.0, 'Both', 'Saphale Lions Hill Marathon 2026 — 5 KM Track (Rajguru Vidyalaya -> Tandulwadi Ghat -> Rajguru Vidyalaya)', false, 0),
  ('6km', '6 KM Hill Run', 6.0, 'Both', 'Saphale Lions Hill Marathon 2026 — 6 KM Track (Rajguru Vidyalaya -> Tandulwadi Ghat -> Rajguru Vidyalaya)', false, 0),
  ('8km', '8 KM Hill Run', 8.0, 'Both', 'Saphale Lions Hill Marathon 2026 — 8 KM Track (Rajguru Vidyalaya -> Tandulwadi Ghat -> Rajguru Vidyalaya)', false, 0)
ON CONFLICT (code) DO UPDATE SET
  label = EXCLUDED.label,
  distance_km = EXCLUDED.distance_km,
  gender_allowed = EXCLUDED.gender_allowed,
  description = EXCLUDED.description,
  payment_required = EXCLUDED.payment_required,
  fee_amount_paise = EXCLUDED.fee_amount_paise;

-- 2. Ensure registrations table exists and has required columns
CREATE TABLE IF NOT EXISTS registrations (
  id                     UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  full_name              TEXT NOT NULL,
  email                  TEXT,
  mobile_no              TEXT NOT NULL,
  date_of_birth          DATE NOT NULL,
  gender                 TEXT NOT NULL CHECK (gender IN ('male', 'female', 'other')),
  school_college_name    TEXT,
  age_category           TEXT,
  category_code          TEXT NOT NULL REFERENCES race_categories(code),

  registration_status    TEXT DEFAULT 'pending'
                           CHECK (registration_status IN ('pending','confirmed','cancelled','rejected','payment_pending')),
  bib_number             TEXT UNIQUE,

  payment_required       BOOLEAN NOT NULL DEFAULT false,
  payment_status         TEXT NOT NULL DEFAULT 'not_required'
                           CHECK (payment_status IN ('not_required','payment_pending','paid','failed','cancelled')),
  fee_amount_paise       INTEGER NOT NULL DEFAULT 0,

  tshirt_size            TEXT CHECK (tshirt_size IN ('S', 'M', 'L', 'XL', 'XXL')),
  document_url           TEXT,
  partner_document_url   TEXT,
  payment_screenshot_url TEXT,
  event_slug             TEXT NOT NULL DEFAULT 'saphale-lions-hill-marathon-2026',
  emergency_contact      TEXT,
  pledge_accepted        BOOLEAN NOT NULL DEFAULT true,

  submitted_at           TIMESTAMPTZ DEFAULT NOW(),
  updated_at             TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE registrations
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS payment_required BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'not_required',
  ADD COLUMN IF NOT EXISTS fee_amount_paise INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tshirt_size TEXT,
  ADD COLUMN IF NOT EXISTS document_url TEXT,
  ADD COLUMN IF NOT EXISTS partner_document_url TEXT,
  ADD COLUMN IF NOT EXISTS payment_screenshot_url TEXT,
  ADD COLUMN IF NOT EXISTS event_slug TEXT NOT NULL DEFAULT 'saphale-lions-hill-marathon-2026',
  ADD COLUMN IF NOT EXISTS age_category TEXT,
  ADD COLUMN IF NOT EXISTS emergency_contact TEXT,
  ADD COLUMN IF NOT EXISTS pledge_accepted BOOLEAN NOT NULL DEFAULT true;

-- Ensure updated registration_status constraint supports 'rejected' and 'payment_pending'
ALTER TABLE registrations
  DROP CONSTRAINT IF EXISTS registrations_registration_status_check;
ALTER TABLE registrations
  ADD CONSTRAINT registrations_registration_status_check
  CHECK (registration_status IN ('pending', 'confirmed', 'cancelled', 'rejected', 'payment_pending'));

-- Ensure tshirt_size constraint exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'registrations_tshirt_size_check'
  ) THEN
    ALTER TABLE registrations
      ADD CONSTRAINT registrations_tshirt_size_check
      CHECK (tshirt_size IN ('S', 'M', 'L', 'XL', 'XXL'));
  END IF;
END $$;

-- Helpful index for duplicate phone check per event
CREATE INDEX IF NOT EXISTS idx_registrations_event_mobile
  ON registrations(event_slug, mobile_no);

-- 3. Ensure payment_transactions exists
CREATE TABLE IF NOT EXISTS payment_transactions (
  id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  registration_id       UUID NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  category_code         TEXT NOT NULL REFERENCES race_categories(code),
  amount_paise          INTEGER NOT NULL DEFAULT 0,
  currency              TEXT NOT NULL DEFAULT 'INR',
  provider              TEXT NOT NULL DEFAULT 'phonepe',
  provider_order_id     TEXT UNIQUE,
  provider_payment_id   TEXT,
  provider_signature    TEXT,
  status                TEXT NOT NULL DEFAULT 'created'
                          CHECK (status IN ('created','captured','failed','cancelled')),
  failure_reason        TEXT,
  raw_response          JSONB,
  paid_at               TIMESTAMPTZ,
  created_at            TIMESTAMPTZ DEFAULT NOW(),
  updated_at            TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_registration_id
  ON payment_transactions(registration_id);

-- 4. Refresh registration_details view
DROP VIEW IF EXISTS registration_details;

CREATE OR REPLACE VIEW registration_details AS
SELECT
  r.id,
  r.event_slug,
  r.full_name,
  r.email,
  r.mobile_no,
  r.emergency_contact,
  r.gender,
  r.date_of_birth,
  DATE_PART('year', AGE(r.date_of_birth))::INT AS age,
  r.school_college_name,
  r.age_category,
  r.category_code,
  rc.label AS category_label,
  rc.distance_km,
  r.registration_status,
  r.bib_number,
  r.payment_required,
  r.payment_status,
  r.fee_amount_paise,
  (r.fee_amount_paise / 100.0)::NUMERIC(10,2) AS fee_amount_rupees,
  r.tshirt_size,
  r.pledge_accepted,
  r.document_url,
  r.partner_document_url,
  r.payment_screenshot_url,
  pt.provider_order_id,
  pt.provider_payment_id,
  pt.status AS transaction_status,
  pt.paid_at,
  r.submitted_at
FROM registrations r
JOIN race_categories rc ON r.category_code = rc.code
LEFT JOIN LATERAL (
  SELECT *
  FROM payment_transactions pt
  WHERE pt.registration_id = r.id
  ORDER BY pt.created_at DESC
  LIMIT 1
) pt ON true;

-- 5. Auto-update updated_at triggers
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_registrations_updated ON registrations;
CREATE TRIGGER trg_registrations_updated
  BEFORE UPDATE ON registrations
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_payment_transactions_updated ON payment_transactions;
CREATE TRIGGER trg_payment_transactions_updated
  BEFORE UPDATE ON payment_transactions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 6. Row Level Security (Supabase RLS)
ALTER TABLE race_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public categories select" ON race_categories;
CREATE POLICY "Public categories select"
  ON race_categories FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Public registration insert" ON registrations;
CREATE POLICY "Public registration insert"
  ON registrations FOR INSERT
  WITH CHECK (true);

DROP POLICY IF EXISTS "Admin read registrations" ON registrations;
CREATE POLICY "Admin read registrations"
  ON registrations FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Admin read payment transactions" ON payment_transactions;
CREATE POLICY "Admin read payment transactions"
  ON payment_transactions FOR SELECT
  USING (true);
