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

    let emailSent = null;
    let emailError = null;
    if (
      result.rowCount > 0 &&
      targetTable === 'registrations' &&
      finalPayload.registration_status === 'confirmed' &&
      previousStatus !== 'confirmed'
    ) {
      const emailPayload = await getRegistrationEmailPayload(client, idValue, idColumn);
      if (emailPayload) {
        const emailRes = await sendConfirmationEmail(emailPayload);
        emailSent = Boolean(emailRes?.success);
        emailError = emailRes?.error || emailRes?.message || null;
      } else {
        emailSent = false;
        emailError = 'Registration details not found for confirmation email.';
      }
    }

    return {
      updated: result.rowCount > 0,
      emailSent,
      emailError,
    };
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

async function getRegistrationEmailPayload(client, registrationId, idColumn = 'id') {
  try {
    const detailRes = await client.query(
      `SELECT r.id, r.full_name, r.email, r.bib_number, r.mobile_no, r.emergency_contact,
              r.date_of_birth, r.gender, r.age_category, r.category_code, r.tshirt_size,
              r.school_college_name, rc.label AS category_label
       FROM registrations r
       JOIN race_categories rc ON r.category_code = rc.code
       WHERE r.${quoteIdentifier(idColumn)} = $1
       LIMIT 1`,
      [registrationId]
    );
    if (detailRes.rowCount === 0) {
      return null;
    }

    const row = detailRes.rows[0];
    const dob =
      row.date_of_birth instanceof Date
        ? row.date_of_birth.toISOString().slice(0, 10)
        : row.date_of_birth
          ? String(row.date_of_birth).slice(0, 10)
          : '';

    return {
      id: row.id ? String(row.id) : '',
      email: row.email ? String(row.email).trim().toLowerCase() : '',
      fullName: row.full_name || '',
      ageCategoryLabel: getAgeCategoryDisplayLabel(row.age_category, row.gender),
      categoryLabel: row.category_label || '',
      categoryCode: row.category_code || '',
      bibNumber: row.bib_number || '',
      mobileNo: row.mobile_no || '',
      emergencyContact: row.emergency_contact || '',
      dob,
      gender: row.gender || '',
      tshirtSize: row.tshirt_size || '',
      school: row.school_college_name || '',
    };
  } catch (err) {
    console.error('Failed to fetch registration email payload:', err);
    return null;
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

    const emailPayload = await getRegistrationEmailPayload(client, registrationId, 'id');
    if (!emailPayload) {
      return { confirmed: true, emailSent: false, emailError: 'Registration details not found.' };
    }

    const emailRes = await sendConfirmationEmail(emailPayload);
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
    const emailPayload = await getRegistrationEmailPayload(client, registrationId, 'id');
    if (!emailPayload) {
      return { emailSent: false, emailError: 'Registration details not found.' };
    }

    const emailRes = await sendConfirmationEmail(emailPayload);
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

    if (result.rowCount === 0) {
      return { rejected: false, emailSent: false, emailError: 'Registration not found.' };
    }

    const emailPayload = await getRegistrationEmailPayload(client, registrationId, 'id');
    if (!emailPayload) {
      return { rejected: true, emailSent: false, emailError: 'Registration details not found.' };
    }

    const emailRes = await sendRejectionEmail({
      ...emailPayload,
      reason: reason || null,
    });
    return {
      rejected: true,
      emailSent: Boolean(emailRes?.success),
      emailError: emailRes?.error || emailRes?.message || null,
    };
  } finally {
    client.release();
  }
}
