import { MARATHON_EVENT } from './marathon.js';

const DEFAULT_SITE_URL = 'https://olympicvision.in';
const WHATSAPP_COMMUNITY_URL = 'https://chat.whatsapp.com/Kc2CdJqhnC5DnyHUTOZRkg';
const SUPPORT_PHONE = '+91 9284129950';
const SUPPORT_EMAIL = 'olympicvisionindia@gmail.com';

export function getPublicSiteUrl() {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.SITE_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : '') ||
    DEFAULT_SITE_URL;
  return String(raw).replace(/\/+$/, '');
}

export function getDefaultLogoUrls(siteUrl = getPublicSiteUrl()) {
  const base = String(siteUrl || DEFAULT_SITE_URL).replace(/\/+$/, '');
  return {
    lionsIntl: `${base}${MARATHON_EVENT.logos.lionsInternational}`,
    lionsClub: `${base}${MARATHON_EVENT.logos.lionsClubSaphale}`,
    olympicVision: `${base}/images/Olympic_vision_logo_2.png`,
  };
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderDetailRow(label, valueHtml) {
  return `
    <tr>
      <td style="padding: 6px 8px 6px 0; color: #666666; font-size: 14px; width: 38%; vertical-align: top;">
        ${escapeHtml(label)}
      </td>
      <td style="padding: 6px 0; color: #111827; font-size: 14px; font-weight: bold; vertical-align: top;">
        ${valueHtml}
      </td>
    </tr>
  `;
}

/**
 * Builds the Saphale Lions Hill Marathon 2026 HTML & plain-text email
 * styled after the clean dark-gold header + participant card + WhatsApp community layout.
 */
export function buildMarathonEmail({
  variant = 'confirmed',
  id = '',
  fullName = 'Participant',
  mobileNo = '',
  ageCategoryLabel = '',
  categoryLabel = '',
  bibNumber = '',
  tshirtSize = '',
  school = '',
  reason = '',
  logoSrcs,
} = {}) {
  const siteUrl = getPublicSiteUrl();
  const resolvedLogos = logoSrcs || getDefaultLogoUrls(siteUrl);
  const cleanName = String(fullName || 'Participant').trim();
  const trackLabel = categoryLabel || 'Hill Marathon';
  const isRejected = variant === 'rejected';

  const subject = isRejected
    ? `Registration Update - ${MARATHON_EVENT.title}`
    : `Registration Confirmed - ${MARATHON_EVENT.title}`;

  const subtitle = isRejected
    ? 'Registration Status Update'
    : 'Official Registration Confirmation';

  const detailRows = [
    renderDetailRow('Name:', escapeHtml(cleanName)),
    mobileNo ? renderDetailRow('Mobile:', escapeHtml(mobileNo)) : '',
    ageCategoryLabel ? renderDetailRow('Age Category:', escapeHtml(ageCategoryLabel)) : '',
    renderDetailRow('Race Category:', escapeHtml(trackLabel)),
    tshirtSize ? renderDetailRow('T-Shirt Size:', escapeHtml(tshirtSize)) : '',
    school ? renderDetailRow('School / Club:', escapeHtml(school)) : '',
    !isRejected && bibNumber
      ? renderDetailRow(
          'BIB Number:',
          `<span style="font-size: 16px; color: #d97706;">${escapeHtml(bibNumber)}</span>`
        )
      : '',
    !isRejected
      ? renderDetailRow('Date & Time:', 'Sunday, 27 December 2026 &bull; 6:30 AM')
      : '',
    !isRejected
      ? renderDetailRow('Venue:', escapeHtml(MARATHON_EVENT.venue))
      : '',
    isRejected
      ? renderDetailRow('Status:', '<span style="color: #dc2626;">&#10060; Rejected</span>')
      : '',
    isRejected && reason
      ? renderDetailRow('Reason:', escapeHtml(reason))
      : '',
  ]
    .filter(Boolean)
    .join('');

  const bodyContent = isRejected
    ? `
      <p style="margin: 0 0 14px 0;">Dear <strong>${escapeHtml(cleanName)}</strong>,</p>

      <p style="margin: 0 0 18px 0;">
        Thank you for your interest in the <strong>${escapeHtml(MARATHON_EVENT.title)}</strong>. After reviewing your registration, we regret to inform you that your participation could not be approved at this time.
      </p>

      <div style="background-color: #fef2f2; border-left: 4px solid #ef4444; padding: 15px; margin: 20px 0; border-radius: 4px;">
        <p style="margin: 0 0 8px 0; font-size: 15px; color: #111827;"><strong>Registration Details:</strong></p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width: 100%; font-size: 14px; border-collapse: collapse;">
          ${detailRows}
        </table>
      </div>

      <p style="margin: 0 0 16px 0;">
        If you believe this is an error or would like more information, please contact our organizing team directly.
      </p>

      <div style="background-color: #f3f4f6; border-radius: 8px; padding: 15px; margin: 20px 0;">
        <p style="margin: 0 0 6px 0; font-weight: bold; color: #374151;">Contact the Organizing Team:</p>
        <p style="margin: 0; color: #374151; font-size: 14px;">
          Phone: <a href="tel:${SUPPORT_PHONE.replace(/\s+/g, '')}" style="color: #0A3D7A; text-decoration: none; font-weight: bold;">${SUPPORT_PHONE}</a><br />
          Email: <a href="mailto:${SUPPORT_EMAIL}" style="color: #0A3D7A; text-decoration: none; font-weight: bold;">${SUPPORT_EMAIL}</a>
        </p>
      </div>

      <p style="margin: 0 0 16px 0;">We appreciate your enthusiasm and hope to see you participate in future events.</p>
    `
    : `
      <p style="margin: 0 0 14px 0;">Dear <strong>${escapeHtml(cleanName)}</strong>,</p>

      <p style="margin: 0 0 18px 0;">
        We are pleased to inform you that your registration for the <strong>${escapeHtml(MARATHON_EVENT.title)}</strong> has been officially approved and confirmed by our administration team.
      </p>

      <div style="background-color: #f3f4f6; border-left: 4px solid #ffcc00; padding: 15px; margin: 20px 0; border-radius: 4px;">
        <p style="margin: 0 0 8px 0; font-size: 15px; color: #111827;"><strong>Participant Details:</strong></p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width: 100%; font-size: 14px; border-collapse: collapse;">
          ${detailRows}
        </table>
      </div>

      <p style="margin: 0 0 18px 0;">
        If a BIB number has not been assigned yet or says pending, it will be handed over to you along with the runner kit prior to the event start. Details for kit collection will be shared soon.
      </p>

      <div style="background-color: #e8f5e9; border: 1px solid #4caf50; border-radius: 8px; padding: 18px; margin: 20px 0; text-align: center;">
        <h3 style="margin: 0 0 10px 0; color: #1b5e20; font-size: 17px;">
          &#128226; Join Our Official WhatsApp Community
        </h3>
        <p style="margin: 0 0 15px 0; color: #333333; font-size: 14px;">
          Stay updated with important announcements, race day instructions, runner kit details, event timings, and other marathon updates.
        </p>
        <a href="${WHATSAPP_COMMUNITY_URL}" target="_blank" rel="noopener noreferrer"
          style="display: inline-block; background-color: #25D366; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 6px; font-weight: bold; font-size: 15px;">
          Join WhatsApp Community
        </a>
        <p style="margin: 12px 0 0 0; font-size: 12px; color: #666666;">
          If the button doesn&apos;t work, copy and paste this link into your browser:<br />
          <a href="${WHATSAPP_COMMUNITY_URL}" target="_blank" rel="noopener noreferrer" style="color: #0A3D7A; word-break: break-all;">
            ${WHATSAPP_COMMUNITY_URL}
          </a>
        </p>
      </div>

      <p style="margin: 0 0 16px 0;">Please keep this email safe for future reference and verification on the day of the event.</p>
    `;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light only" />
  <meta name="supported-color-schemes" content="light only" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin: 0; padding: 16px 10px; background-color: #f1f5f9; font-family: Arial, sans-serif;">
  <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 10px; background-color: #fcfcfc;">
    <!-- Header -->
    <div style="background: linear-gradient(135deg, #111111, #222222); background-color: #161616; padding: 20px 16px; text-align: center; border-radius: 8px 8px 0 0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td width="54" align="left" valign="middle" style="width: 54px;">
            <img
              src="${escapeHtml(resolvedLogos.lionsIntl)}"
              alt="Lions International"
              width="48"
              height="48"
              style="display: block; width: 48px; height: 48px; border-radius: 50%; border: 2px solid #ffcc00; background-color: #0b2d6b; object-fit: cover;"
            />
          </td>
          <td align="center" valign="middle" style="padding: 0 8px;">
            <h2 style="color: #ffcc00; margin: 0; font-size: 20px; line-height: 1.25; letter-spacing: 0.8px; text-transform: uppercase;">
              SAPHALE LIONS HILL MARATHON 2026
            </h2>
            <p style="color: #ffffff; margin: 6px 0 0 0; font-size: 13px; opacity: 0.9;">
              ${escapeHtml(subtitle)}
            </p>
          </td>
          <td width="54" align="right" valign="middle" style="width: 54px;">
            <img
              src="${escapeHtml(resolvedLogos.lionsClub)}"
              alt="Lions Club of Saphale"
              width="48"
              height="48"
              style="display: block; width: 48px; height: 48px; border-radius: 50%; border: 2px solid #ffcc00; background-color: #ffffff; padding: 2px; object-fit: contain;"
            />
          </td>
        </tr>
      </table>
    </div>

    <!-- Body -->
    <div style="padding: 20px; color: #333333; line-height: 1.6; font-size: 15px;">
      ${bodyContent}

      <p style="margin: 26px 0 0 0;">Best Regards,</p>
      <p style="margin: 2px 0 0 0; font-weight: bold; color: #0A3D7A;">Organizing Committee</p>
      <p style="margin: 2px 0 14px 0; font-size: 12px; color: #777777;">
        ${escapeHtml(MARATHON_EVENT.organizer)} &amp; ${escapeHtml(MARATHON_EVENT.managedBy)}
      </p>

      <div style="margin-top: 10px;">
        <img
          src="${escapeHtml(resolvedLogos.olympicVision)}"
          alt="Olympic Vision Sports & Event Management"
          width="112"
          height="68"
          style="display: inline-block; width: 112px; height: auto;"
        />
      </div>
    </div>

    <!-- Footer -->
    <div style="background-color: #f1f5f9; padding: 14px; text-align: center; border-radius: 0 0 8px 8px; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0;">
      <p style="margin: 0;">This is an automated registration message. Please do not reply directly to this email.</p>
    </div>
  </div>
</body>
</html>`;

  const text = [
    MARATHON_EVENT.title,
    subtitle,
    '',
    `Dear ${cleanName},`,
    '',
    isRejected
      ? `Thank you for your interest in the ${MARATHON_EVENT.title}. After reviewing your registration, we regret to inform you that your participation could not be approved at this time.`
      : `We are pleased to inform you that your registration for the ${MARATHON_EVENT.title} has been officially approved and confirmed by our administration team.`,
    '',
    `Name: ${cleanName}`,
    mobileNo ? `Mobile: ${mobileNo}` : null,
    ageCategoryLabel ? `Age Category: ${ageCategoryLabel}` : null,
    `Race Category: ${trackLabel}`,
    !isRejected && bibNumber ? `BIB Number: ${bibNumber}` : null,
    !isRejected ? `Date & Time: Sunday, 27 December 2026 • 6:30 AM` : null,
    !isRejected ? `Venue: ${MARATHON_EVENT.venue}` : null,
    isRejected && reason ? `Reason: ${reason}` : null,
    id ? `Registration ID: ${id}` : null,
    '',
    isRejected
      ? `Questions? Call ${SUPPORT_PHONE} or email ${SUPPORT_EMAIL}.`
      : `Join Our Official WhatsApp Community: ${WHATSAPP_COMMUNITY_URL}`,
    '',
    'Best Regards,',
    `Organizing Committee - ${MARATHON_EVENT.organizer} & ${MARATHON_EVENT.managedBy}`,
  ]
    .filter((line) => line !== null)
    .join('\n');

  return { subject, html, text };
}
