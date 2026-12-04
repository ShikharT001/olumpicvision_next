import { MARATHON_EVENT } from './marathon.js';

const EMAILJS_ENDPOINT = 'https://api.emailjs.com/api/v1.0/email/send';

const DEFAULT_SERVICE_ID = 'service_8ndue9b';
const DEFAULT_TEMPLATE_ID = 'template_gawl4rr';
const DEFAULT_PUBLIC_KEY = '02ihsDXkbXQuyQT1m';

/**
 * Sends a registration acknowledgment email from the browser via EmailJS
 * immediately after a participant's registration succeeds.
 */
export async function sendRegistrationEmailViaEmailJS({
  id,
  fullName,
  email,
  phone,
  emergencyContact,
  dob,
  gender,
  school,
  tshirtSize,
  ageCategoryLabel,
  categoryLabel,
}) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) {
    return { success: false, error: 'No recipient email address provided.' };
  }

  const serviceId = process.env.NEXT_PUBLIC_EMAILJS_SERVICE_ID || DEFAULT_SERVICE_ID;
  const templateId = process.env.NEXT_PUBLIC_EMAILJS_TEMPLATE_ID || DEFAULT_TEMPLATE_ID;
  const publicKey = process.env.NEXT_PUBLIC_EMAILJS_PUBLIC_KEY || DEFAULT_PUBLIC_KEY;

  const cleanName = String(fullName || '').trim();
  const resolvedDistance = categoryLabel || 'Hill Marathon';
  const resolvedAgeCategory = ageCategoryLabel || 'Participant';
  const eventDateTime = `${MARATHON_EVENT.dateLabel} • 6:30 AM`;

  const summaryMessage = [
    `Thank you for registering for ${MARATHON_EVENT.title}!`,
    id ? `Registration ID: #${id}` : null,
    `Participant Name: ${cleanName}`,
    `Mobile: ${phone || 'N/A'}`,
    `Age Category: ${resolvedAgeCategory}`,
    `Distance Track: ${resolvedDistance}`,
    `Date & Time: ${eventDateTime}`,
    `Venue: ${MARATHON_EVENT.venue}`,
  ]
    .filter(Boolean)
    .join('\n');

  const templateParams = {
    to_email: cleanEmail,
    email: cleanEmail,
    user_email: cleanEmail,
    reply_to: cleanEmail,
    to_name: cleanName,
    name: cleanName,
    full_name: cleanName,
    player_name: cleanName,
    from_name: MARATHON_EVENT.title,
    registration_id: id ? String(id) : '',
    mobile_no: phone || '',
    phone: phone || '',
    emergency_contact: emergencyContact || 'N/A',
    dob: dob || '',
    gender: gender || '',
    school: String(school || '').trim(),
    tshirt_size: tshirtSize || 'Not specified',
    age_category: resolvedAgeCategory,
    category: resolvedDistance,
    distance: resolvedDistance,
    event_name: MARATHON_EVENT.title,
    event_date: eventDateTime,
    event_venue: MARATHON_EVENT.venue,
    event_route: MARATHON_EVENT.route,
    title: `Registration Received - ${MARATHON_EVENT.title}`,
    message: summaryMessage,
  };

  try {
    const response = await fetch(EMAILJS_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        service_id: serviceId,
        template_id: templateId,
        user_id: publicKey,
        template_params: templateParams,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(errorText || `EmailJS request failed with status ${response.status}`);
    }

    return { success: true };
  } catch (error) {
    console.warn('EmailJS registration email failed:', error);
    return {
      success: false,
      error: error?.message || 'Failed to send registration email via EmailJS.',
    };
  }
}
