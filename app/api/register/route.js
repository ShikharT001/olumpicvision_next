import { NextResponse } from 'next/server';
import { sendRegistrationReceivedEmail } from '@/lib/email';
import {
  MARATHON_EVENT,
  TSHIRT_SIZES,
  getAgeCategoryDisplayLabel,
  getAutoAssignedAgeCategory,
  getAutoAssignedRaceCategory,
  getCategoryByCode,
  getCategoryFeePaise,
  isAllowedAgeCategoryForParticipant,
  isAllowedCategoryForParticipant,
} from '@/lib/marathon';
import { getDbClient } from '@/lib/postgres';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const maxDuration = 25;

let ageCategoryColumnEnsured = false;

async function ensureAgeCategoryColumn(client) {
  if (ageCategoryColumnEnsured) return;
  try {
    await client.query(`ALTER TABLE registrations ADD COLUMN IF NOT EXISTS age_category TEXT`);
    ageCategoryColumnEnsured = true;
  } catch (err) {
    console.warn('Could not auto-ensure age_category column:', err.message);
  }
}

export async function POST(request) {
  const ip = getClientIp(request);
  const { allowed, retryAfter } = checkRateLimit(ip, 'register', 8, 10 * 60_000);

  if (!allowed) {
    return NextResponse.json(
      { error: `Too many registration attempts. Please wait ${retryAfter} seconds and try again.` },
      {
        status: 429,
        headers: { 'Retry-After': String(retryAfter) },
      }
    );
  }

  let client;

  try {
    const data = await request.json();
    const {
      fullName,
      email,
      phone,
      emergencyContact,
      dob,
      gender,
      school,
      tshirtSize,
      documentUrl,
      pledgeAccepted,
    } = data;

    if (!fullName || !email || !phone || !dob || !gender || !school) {
      return NextResponse.json({ error: 'Please fill in all required fields.' }, { status: 400 });
    }

    const trimmedName = String(fullName).trim();
    if (trimmedName.length < 3) {
      return NextResponse.json({ error: 'Full name must be at least 3 characters.' }, { status: 400 });
    }

    const cleanPhone = String(phone).replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      return NextResponse.json({ error: 'Please enter a valid 10-digit mobile number.' }, { status: 400 });
    }

    const cleanEmergency = emergencyContact ? String(emergencyContact).replace(/\D/g, '') : '';
    if (cleanEmergency && !/^[6-9]\d{9}$/.test(cleanEmergency)) {
      return NextResponse.json(
        { error: 'Emergency contact must be a valid 10-digit mobile number.' },
        { status: 400 }
      );
    }

    const trimmedEmail = String(email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
    }

    const parsedDob = new Date(dob);
    const today = new Date();
    today.setHours(23, 59, 59, 999);
    if (Number.isNaN(parsedDob.getTime()) || parsedDob > today) {
      return NextResponse.json({ error: 'Please enter a valid date of birth.' }, { status: 400 });
    }

    const resolvedAgeCategory =
      getAutoAssignedAgeCategory({ dob, gender })?.value || '';

    if (!resolvedAgeCategory || !isAllowedAgeCategoryForParticipant({ dob, gender, ageCategory: resolvedAgeCategory })) {
      return NextResponse.json(
        { error: 'Participant must be between 5 and 100 years old as of race day (27 Dec 2026).' },
        { status: 400 }
      );
    }

    const resolvedCategory =
      getAutoAssignedRaceCategory({ dob, gender })?.value || '';

    if (!resolvedCategory || !isAllowedCategoryForParticipant({ dob, gender, category: resolvedCategory, ageCategory: resolvedAgeCategory })) {
      return NextResponse.json(
        { error: 'Unable to determine a valid race distance for your Date of Birth and Gender.' },
        { status: 400 }
      );
    }

    if (tshirtSize && !TSHIRT_SIZES.includes(tshirtSize)) {
      return NextResponse.json({ error: 'Invalid T-shirt size selected.' }, { status: 400 });
    }

    if (!documentUrl) {
      return NextResponse.json(
        { error: 'Identity document upload is required for registration.' },
        { status: 400 }
      );
    }

    if (pledgeAccepted !== true) {
      return NextResponse.json(
        { error: 'Please accept the marathon health & safety pledge to continue.' },
        { status: 400 }
      );
    }

    client = await getDbClient();
    await ensureAgeCategoryColumn(client);

    try {
      await client.query('BEGIN');

      // Duplicate check: same phone number cannot register twice for this marathon
      const dupCheck = await client.query(
        `SELECT id FROM registrations WHERE mobile_no = $1 AND event_slug = $2 LIMIT 1`,
        [cleanPhone, MARATHON_EVENT.slug]
      );

      if (dupCheck.rowCount > 0) {
        await client.query('ROLLBACK');
        return NextResponse.json(
          {
            error:
              'A registration with this mobile number already exists for Saphale Lions Hill Marathon 2026.',
          },
          { status: 409 }
        );
      }

      const result = await client.query(
        `INSERT INTO registrations
          (
            full_name, email, mobile_no, emergency_contact, date_of_birth, gender,
            school_college_name, age_category, category_code, event_slug, pledge_accepted,
            registration_status, payment_required, payment_status,
            fee_amount_paise, document_url, tshirt_size
          )
         VALUES
          ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'pending', false, 'not_required', $12, $13, $14)
         RETURNING id, submitted_at`,
        [
          trimmedName,
          trimmedEmail,
          cleanPhone,
          cleanEmergency || null,
          dob,
          gender,
          String(school).trim(),
          resolvedAgeCategory,
          resolvedCategory,
          MARATHON_EVENT.slug,
          true,
          getCategoryFeePaise(resolvedCategory),
          documentUrl,
          tshirtSize || null,
        ]
      );

      await client.query('COMMIT');

      const categoryInfo = getCategoryByCode(resolvedCategory);
      const ageCategoryLabel = getAgeCategoryDisplayLabel(resolvedAgeCategory, gender);
      const registrationId = result.rows[0].id;

      let emailResult = { success: false };
      try {
        emailResult = await sendRegistrationReceivedEmail({
          id: registrationId,
          email: trimmedEmail,
          fullName: trimmedName,
          mobileNo: cleanPhone,
          ageCategoryLabel,
          categoryLabel: categoryInfo?.label || resolvedCategory,
          categoryCode: resolvedCategory,
          tshirtSize: tshirtSize || '',
          school: String(school).trim(),
        });
      } catch (emailErr) {
        console.error('Non-fatal error sending registration email:', emailErr);
      }

      return NextResponse.json({
        success: true,
        message: `Registration submitted for ${MARATHON_EVENT.title} (${ageCategoryLabel} • ${categoryInfo?.label || resolvedCategory})!`,
        id: registrationId,
        submittedAt: result.rows[0].submitted_at,
        ageCategory: resolvedAgeCategory,
        ageCategoryLabel,
        categoryLabel: categoryInfo?.label || resolvedCategory,
        paymentRequired: false,
        emailSent: Boolean(emailResult?.success),
        emailConfig: {
          serviceId: process.env.EMAILJS_SERVICE_ID || 'service_8ndue9b',
          templateId: process.env.EMAILJS_TEMPLATE_ID || 'template_gawl4rr',
          userId: process.env.EMAILJS_USER_ID || process.env.EMAILJS_KEY || '02ihsDXkbXQuyQT1m',
        },
      });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    console.error('Marathon registration error:', error);

    if (error.code === '23505') {
      return NextResponse.json(
        { error: 'A registration with this mobile number already exists.' },
        { status: 409 }
      );
    }

    return NextResponse.json(
      { error: 'Failed to process registration. Please try again.' },
      { status: 500 }
    );
  }
}
