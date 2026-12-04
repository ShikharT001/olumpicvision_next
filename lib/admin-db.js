import { sendConfirmationEmail, sendRejectionEmail } from './email.js';
import { getAgeCategoryDisplayLabel } from './marathon.js';
import { getPool } from './postgres.js';

const REGISTRATION_ALLOWED_COLUMNS = [
  'full_name', 'email', 'mobile_no', 'emergency_contact', 'date_of_birth', 'gender',
  'school_college_name', 'age_category', 'category_code', 'registration_status', 'bib_number',
  'tshirt_size', 'event_slug', 'pledge_accepted',
  'document_url', 'partner_document_url', 'payment_screenshot_url',
];

async function getClient() {
  const pool = getPool();
  if (!pool) {
    throw new Error('Database connection is not configured. Set DATABASE_URL in environment.');
  }
  return pool.connect();
}

const quoteIdentifier = (value) => `"${String(value).replace(/"/g, '""')}"`;

export async function getDatabaseSnapshot() {
  const pool = getPool();
  if (!pool) return [];
  const client = await pool.connect();

  try {
    const { rows: tableRows } = await client.query(`
      select table_name, table_type
      from information_schema.tables
      where table_schema = 'public'
        and table_name not in ('registration_details', 'payment_transaction_details', 'payment_transactions_details')
      order by table_name asc
    `);

    const tables = [];

    for (const { table_name, table_type } of tableRows) {
      try {
        const { rows, fields } = await client.query(
          `select * from ${quoteIdentifier(table_name)}`
        );

        tables.push({
          name: table_name,
          columns: fields.map((field) => field.name),
          rows,
          count: rows.length,
          readOnly: table_type === 'VIEW' && table_name !== 'registration_details',
        });
      } catch (error) {
        tables.push({
          name: table_name,
          columns: ['error'],
          rows: [{ error: error.message }],
          count: 0,
          readOnly: true,
          error: error.message,
        });
      }
    }

    return tables;
  } finally {
    client.release();
  }
}

export async function deleteRow(tableName, idColumn, idValue) {
  const client = await getClient();
  try {
    const targetTable = tableName === 'registration_details' ? 'registrations' : tableName;
    const result = await client.query(
      `DELETE FROM ${quoteIdentifier(targetTable)} WHERE ${quoteIdentifier(idColumn)} = $1`,
      [idValue]
    );
    return result.rowCount > 0;
  } finally {
    client.release();
  }
}

function normalizePayload(payload) {
  const normalized = { ...payload };
  const enumCols = ['registration_status', 'gender', 'payment_status', 'status'];
  for (const col of enumCols) {
    if (typeof normalized[col] === 'string') {
      normalized[col] = normalized[col].toLowerCase().trim();
    }
  }
  return normalized;
}

export async function updateRow(tableName, idColumn, idValue, payload) {
  const client = await getClient();
  try {
    const targetTable = tableName === 'registration_details' ? 'registrations' : tableName;

    // If it's the view, filter the payload to only include actual columns from registrations
    let finalPayload = normalizePayload(payload);
    if (tableName === 'registration_details') {
      const filtered = {};
      for (const key of Object.keys(finalPayload)) {
        if (REGISTRATION_ALLOWED_COLUMNS.includes(key)) {
          filtered[key] = finalPayload[key];
        }
      }
      finalPayload = filtered;
    }

    const keys = Object.keys(finalPayload);
    if (keys.length === 0) return false;

    let previousStatus = null;
    if (targetTable === 'registrations' && finalPayload.registration_status === 'confirmed') {
      const prevRes = await client.query(
        `SELECT registration_status FROM registrations WHERE ${quoteIdentifier(idColumn)} = $1 LIMIT 1`,
        [idValue]
      );
      previousStatus = prevRes.rows[0]?.registration_status || null;
    }

    const setParts = keys.map((key, i) => `${quoteIdentifier(key)} = $${i + 2}`);
    const values = keys.map((key) => finalPayload[key]);

    const query = `
      UPDATE ${quoteIdentifier(targetTable)}
      SET ${setParts.join(', ')}
      WHERE ${quoteIdentifier(idColumn)} = $1
    `;

    const result = await client.query(query, [idValue, ...values]);

    if (
      result.rowCount > 0 &&
      targetTable === 'registrations' &&
      finalPayload.registration_status === 'confirmed' &&
      previousStatus !== 'confirmed'
    ) {
      await triggerRegistrationConfirmationEmail(client, idValue, idColumn);
    }

    return result.rowCount > 0;
  } finally {
    client.release();
  }
}

export async function insertRow(tableName, payload) {
  const client = await getClient();
  try {
    const targetTable = tableName === 'registration_details' ? 'registrations' : tableName;

    // Filter payload for view mapping just like updateRow
    let finalPayload = normalizePayload(payload);
    if (tableName === 'registration_details') {
      const filtered = {};
      for (const key of Object.keys(finalPayload)) {
        if (REGISTRATION_ALLOWED_COLUMNS.includes(key)) {
          filtered[key] = finalPayload[key];
        }
      }
      finalPayload = filtered;
    }

    const keys = Object.keys(finalPayload);
    if (keys.length === 0) return false;

    const cols = keys.map(key => quoteIdentifier(key)).join(', ');
    const vals = keys.map((_, i) => `$${i + 1}`).join(', ');
    const values = keys.map(key => finalPayload[key]);

    const query = `INSERT INTO ${quoteIdentifier(targetTable)} (${cols}) VALUES (${vals})`;

    const result = await client.query(query, values);
    return result.rowCount > 0;
  } finally {
    client.release();
  }
}

async function triggerRegistrationConfirmationEmail(client, registrationId, idColumn = 'id') {
  try {
    const detailRes = await client.query(
      `SELECT r.id, r.full_name, r.email, r.bib_number, r.mobile_no, r.gender, r.age_category,
              r.category_code, r.tshirt_size, r.school_college_name, rc.label AS category_label
       FROM registrations r
       JOIN race_categories rc ON r.category_code = rc.code
       WHERE r.${quoteIdentifier(idColumn)} = $1
       LIMIT 1`,
      [registrationId]
    );
    if (detailRes.rowCount === 0) {
      return { success: false, error: 'Registration details not found.' };
    }

    const {
      id,
      full_name,
      email,
      bib_number,
      mobile_no,
      gender,
      age_category,
      category_code,
      tshirt_size,
      school_college_name,
      category_label,
    } = detailRes.rows[0];

    return await sendConfirmationEmail({
      id,
      email,
      fullName: full_name,
      ageCategoryLabel: getAgeCategoryDisplayLabel(age_category, gender),
      categoryLabel: category_label,
      categoryCode: category_code,
      bibNumber: bib_number,
      mobileNo: mobile_no,
      tshirtSize: tshirt_size,
      school: school_college_name,
    });
  } catch (emailErr) {
    console.error('Failed to trigger confirmation email:', emailErr);
    return { success: false, error: emailErr?.message || 'Failed to send confirmation email.' };
  }
}

export async function confirmParticipation(registrationId) {
  const client = await getClient();
  try {
    const result = await client.query(
      `UPDATE registrations
         SET registration_status = 'confirmed',
             payment_status = CASE WHEN payment_required THEN 'paid' ELSE 'not_required' END,
             updated_at = NOW()
       WHERE id = $1
       RETURNING id`,
      [registrationId]
    );

    if (result.rowCount === 0) {
      return { confirmed: false, emailSent: false, emailError: 'Registration not found.' };
    }

    const emailRes = await triggerRegistrationConfirmationEmail(client, registrationId, 'id');
    return {
      confirmed: true,
      emailSent: Boolean(emailRes?.success),
      emailError: emailRes?.error || emailRes?.message || null,
    };
  } finally {
    client.release();
  }
}

export async function resendConfirmationEmail(registrationId) {
  const client = await getClient();
  try {
    const emailRes = await triggerRegistrationConfirmationEmail(client, registrationId, 'id');
    return {
      emailSent: Boolean(emailRes?.success),
      emailError: emailRes?.error || emailRes?.message || null,
    };
  } finally {
    client.release();
  }
}

export async function rejectParticipation(registrationId, reason) {
  const client = await getClient();
  try {
    const result = await client.query(
      `UPDATE registrations
         SET registration_status = 'rejected',
             updated_at = NOW()
       WHERE id = $1
       RETURNING id`,
      [registrationId]
    );

    if (result.rowCount > 0) {
      try {
        const detailRes = await client.query(
          `SELECT r.full_name, r.email, r.mobile_no, r.gender, r.age_category,
                  r.category_code, r.tshirt_size, r.school_college_name, rc.label AS category_label
           FROM registrations r
           JOIN race_categories rc ON r.category_code = rc.code
           WHERE r.id = $1`,
          [registrationId]
        );
        if (detailRes.rowCount > 0) {
          const {
            full_name,
            email,
            mobile_no,
            gender,
            age_category,
            category_code,
            tshirt_size,
            school_college_name,
            category_label,
          } = detailRes.rows[0];
          await sendRejectionEmail({
            id: registrationId,
            email,
            fullName: full_name,
            ageCategoryLabel: getAgeCategoryDisplayLabel(age_category, gender),
            categoryLabel: category_label,
            categoryCode: category_code,
            mobileNo: mobile_no,
            tshirtSize: tshirt_size,
            school: school_college_name,
            reason: reason || null,
          });
        }
      } catch (emailErr) {
        console.error('Failed to trigger rejection email:', emailErr);
      }
    }

    return result.rowCount > 0;
  } finally {
    client.release();
  }
}
