import { buildMarathonEmail, getDefaultLogoUrls } from './email-template.js';
import { MARATHON_EVENT } from './marathon.js';

const EMAILJS_ENDPOINT = 'https://api.emailjs.com/api/v1.0/email/send';

const DEFAULT_SERVICE_ID = 'service_8ndue9b';
const DEFAULT_TEMPLATE_ID = 'template_4fyhz58';
const DEFAULT_USER_ID = '02ihsDXkbXQuyQT1m';

function resolveClientOrigin() {
  if (typeof window !== 'undefined' && window.location?.origin) {
    const origin = window.location.origin;
    if (!origin.includes('localhost') && !origin.includes('127.0.0.1')) {
      return origin;
    }
  }
  return 'https://olympicvision.in';
}

/**
 * Sends a marathon status email from the browser via EmailJS using template_4fyhz58.
 */
export async function sendMarathonEmailViaEmailJS({
  variant = 'confirmed',
  id,
  fullName,
  email,
  phone,
  mobileNo,
  emergencyContact,
  dob,
  gender,
  school,
  tshirtSize,
  ageCategoryLabel,
  categoryLabel,
  categoryCode,
  bibNumber,
  reason,
  emailConfig,
}) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) {
    return { success: false, error: 'No recipient email address provided.' };
  }

  const serviceId = emailConfig?.serviceId || DEFAULT_SERVICE_ID;
  const templateId = emailConfig?.templateId || DEFAULT_TEMPLATE_ID;
  const userId = emailConfig?.userId || DEFAULT_USER_ID;

  const cleanName = String(fullName || '').trim();
  const cleanPhone = String(mobileNo || phone || '').trim();
  const resolvedDistance = categoryLabel || 'Hill Marathon';
  const resolvedAgeCategory = ageCategoryLabel || 'Participant';
  const eventDateTime = `${MARATHON_EVENT.dateLabel} • 6:30 AM`;
  const siteOrigin = resolveClientOrigin();
  const logoUrls = getDefaultLogoUrls(siteOrigin);

  const { html, text, subject } = buildMarathonEmail({
    variant,
    id,
    fullName: cleanName,
    mobileNo: cleanPhone,
    ageCategoryLabel: resolvedAgeCategory,
    categoryLabel: resolvedDistance,
    categoryCode,
    bibNumber,
    tshirtSize,
    school: String(school || '').trim(),
    reason,
    logoSrcs: logoUrls,
  });

  const statusLabel =
    variant === 'confirmed'
      ? 'Confirmed'
      : variant === 'rejected'
        ? 'Rejected'
        : 'Registered';

  const templateParams = {
    to_email: cleanEmail,
    email: cleanEmail,
    user_email: cleanEmail,
    reply_to: 'olympicvisionindia@gmail.com',
    to_name: cleanName,
    name: cleanName,
    full_name: cleanName,
    player_name: cleanName,
    from_name: MARATHON_EVENT.title,
    registration_id: id ? String(id) : '',
    mobile_no: cleanPhone,
    phone: cleanPhone,
    emergency_contact: emergencyContact || 'N/A',
    dob: dob || '',
    gender: gender || '',
    school: String(school || '').trim(),
    tshirt_size: tshirtSize || 'Not specified',
    age_category: resolvedAgeCategory,
    category: resolvedDistance,
    distance: resolvedDistance,
    bib_number: bibNumber || 'Will be shared at venue',
    status: statusLabel,
    registration_status: statusLabel,
    reason: reason || '',
    event_name: MARATHON_EVENT.title,
    event_date: eventDateTime,
    event_venue: MARATHON_EVENT.venue,
    event_route: MARATHON_EVENT.route,
    logo_url: logoUrls.lionsClub,
    lions_club_logo: logoUrls.lionsClub,
    lions_intl_logo: logoUrls.lionsIntl,
    olympic_vision_logo: logoUrls.olympicVision,
    banner_url: `${siteOrigin}${MARATHON_EVENT.bannerImage}`,
    title: subject,
    subject,
    message: text,
    html_message: html,
    email_html: html,
    html,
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
        user_id: userId,
        template_params: templateParams,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(errorText || `EmailJS request failed with status ${response.status}`);
    }

    return { success: true };
  } catch (error) {
    console.warn('EmailJS email failed:', error);
    return {
      success: false,
      error: error?.message || 'Failed to send email via EmailJS.',
    };
  }
}

export async function sendRegistrationEmailViaEmailJS(params) {
  return sendMarathonEmailViaEmailJS({ variant: 'received', ...params });
}
