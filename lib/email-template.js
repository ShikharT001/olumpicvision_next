import { MARATHON_EVENT, getCategoryByCode } from './marathon.js';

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

function getFirstName(fullName) {
  const clean = String(fullName || '').trim();
  if (!clean) return 'Runner';
  return clean.split(/\s+/)[0];
}

function formatRegistrationRef(id) {
  if (!id) return '';
  const str = String(id).trim();
  if (str.length > 12) {
    return `#${str.slice(0, 8).toUpperCase()}`;
  }
  return `#${str}`;
}

const VARIANT_CONFIG = {
  received: {
    pillText: 'REGISTRATION RECEIVED',
    pillBg: '#fef3c7',
    pillColor: '#92400e',
    pillBorder: '#fcd34d',
    accentColor: '#ea580c',
    heroTagline: 'First Hill Marathon in Palghar District',
    statusLabel: 'Registered • BIB Assignment Soon',
    statusColor: '#b45309',
    statusBg: '#fffbeb',
    headline: (firstName) => `Awesome, ${firstName}! You're on the starting list!`,
    intro:
      "We've received your entry for the Saphale Lions Hill Marathon 2026. Lace up and get ready for an unforgettable morning run through the scenic Saphale & Tandulwadi Ghat!",
    subject: 'You’re Registered! Saphale Lions Hill Marathon 2026',
    preheader:
      'Your Saphale Lions Hill Marathon 2026 registration is in! Check your runner pass and race-day schedule.',
  },
  confirmed: {
    pillText: 'OFFICIALLY CONFIRMED',
    pillBg: '#dcfce7',
    pillColor: '#166534',
    pillBorder: '#86efac',
    accentColor: '#16a34a',
    heroTagline: 'Official Runner Pass & BIB Confirmation',
    statusLabel: 'Confirmed • Ready to Run',
    statusColor: '#15803d',
    statusBg: '#f0fdf4',
    headline: (firstName) => `Woohoo, ${firstName}! Your spot is locked in!`,
    intro:
      'Your registration for the Saphale Lions Hill Marathon 2026 is officially confirmed! Bring your energy to the starting line and run with us for health, a drug-free youth, and organ donation awareness.',
    subject: 'Spot Confirmed! Your Saphale Lions Hill Marathon 2026 Pass',
    preheader:
      'You are officially confirmed for Saphale Lions Hill Marathon 2026! View your BIB & race-day reporting info.',
  },
  rejected: {
    pillText: 'REGISTRATION UPDATE',
    pillBg: '#fee2e2',
    pillColor: '#991b1b',
    pillBorder: '#fca5a5',
    accentColor: '#dc2626',
    heroTagline: 'Registration Review Update',
    statusLabel: 'Needs Attention • Not Approved',
    statusColor: '#b91c1c',
    statusBg: '#fef2f2',
    headline: (firstName) => `Hey ${firstName}, quick update on your entry`,
    intro:
      "Thanks for signing up for the Saphale Lions Hill Marathon 2026. Our team reviewed your submission and couldn't approve it right now — check the details below and reach out so we can help sort it out!",
    subject: 'Update on Your Saphale Lions Hill Marathon 2026 Entry',
    preheader:
      'Important update regarding your Saphale Lions Hill Marathon 2026 registration.',
  },
};

function renderDetailRow(label, valueHtml, isLast = false) {
  const borderStyle = isLast ? '' : 'border-bottom: 1px solid #e2e8f0;';
  return `
    <tr>
      <td style="padding: 10px 0; ${borderStyle} color: #64748b; font-size: 13px; font-weight: 600; width: 40%; vertical-align: top;">
        ${escapeHtml(label)}
      </td>
      <td style="padding: 10px 0; ${borderStyle} color: #0f172a; font-size: 14px; font-weight: 700; text-align: right; vertical-align: top;">
        ${valueHtml}
      </td>
    </tr>
  `;
}

/**
 * Renders a vibrant, mobile-friendly HTML email for Saphale Lions Hill Marathon 2026.
 * Supports inline CID logo paths (recommended for Nodemailer) or public HTTPS URLs.
 */
export function buildMarathonEmail({
  variant = 'received',
  id = '',
  fullName = 'Runner',
  mobileNo = '',
  ageCategoryLabel = '',
  categoryLabel = '',
  categoryCode = '',
  bibNumber = '',
  tshirtSize = '',
  school = '',
  reason = '',
  logoSrcs,
} = {}) {
  const config = VARIANT_CONFIG[variant] || VARIANT_CONFIG.received;
  const siteUrl = getPublicSiteUrl();
  const resolvedLogos = logoSrcs || getDefaultLogoUrls(siteUrl);
  const eventPageUrl = `${siteUrl}/events/${MARATHON_EVENT.slug}`;

  const cleanName = String(fullName || 'Runner').trim();
  const firstName = getFirstName(cleanName);
  const categoryInfo = categoryCode ? getCategoryByCode(categoryCode) : null;
  const trackLabel = categoryLabel || categoryInfo?.label || 'Hill Marathon';
  const trackBadgeColor = categoryInfo?.badgeColor || '#0b2d6b';
  const regRef = formatRegistrationRef(id);

  const detailRows = [];
  if (regRef) {
    detailRows.push({
      label: 'Registration ID',
      valueHtml: `<span style="font-family: 'Courier New', monospace; color: #0b2d6b; background: #e0e7ff; padding: 3px 9px; border-radius: 6px; font-size: 13px;">${escapeHtml(regRef)}</span>`,
    });
  }
  detailRows.push({
    label: 'Runner Name',
    valueHtml: escapeHtml(cleanName),
  });
  if (mobileNo) {
    detailRows.push({
      label: 'Mobile Number',
      valueHtml: escapeHtml(mobileNo),
    });
  }
  if (ageCategoryLabel) {
    detailRows.push({
      label: 'Age Category',
      valueHtml: `<span style="color: #0f766e;">${escapeHtml(ageCategoryLabel)}</span>`,
    });
  }
  detailRows.push({
    label: 'Race Track',
    valueHtml: `<span style="display: inline-block; background-color: ${trackBadgeColor}; color: #ffffff; padding: 4px 11px; border-radius: 999px; font-size: 12px; font-weight: 700; letter-spacing: 0.3px;">${escapeHtml(trackLabel)}</span>`,
  });
  if (tshirtSize) {
    detailRows.push({
      label: 'T-Shirt Size',
      valueHtml: escapeHtml(tshirtSize),
    });
  }
  if (school) {
    detailRows.push({
      label: 'School / Club',
      valueHtml: escapeHtml(school),
    });
  }
  detailRows.push({
    label: 'Entry Status',
    valueHtml: `<span style="display: inline-block; background-color: ${config.statusBg}; color: ${config.statusColor}; border: 1px solid ${config.pillBorder}; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 700;">${escapeHtml(config.statusLabel)}</span>`,
  });

  const rowsHtml = detailRows
    .map((row, idx) => renderDetailRow(row.label, row.valueHtml, idx === detailRows.length - 1))
    .join('');

  const bibCardHtml =
    variant === 'confirmed' && bibNumber
      ? `
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin: 0 0 22px 0; background: linear-gradient(135deg, #092457 0%, #103b8a 100%); background-color: #092457; border-radius: 14px; border: 2px solid #facc15;">
          <tr>
            <td style="padding: 18px 20px; text-align: center;">
              <p style="margin: 0 0 4px 0; font-size: 11px; font-weight: 700; letter-spacing: 1.5px; text-transform: uppercase; color: #fde047;">
                OFFICIAL RUNNER BIB NUMBER
              </p>
              <p style="margin: 0; font-size: 34px; line-height: 1.15; font-weight: 800; letter-spacing: 2px; color: #ffffff; font-family: 'Courier New', monospace;">
                ${escapeHtml(bibNumber)}
              </p>
              <p style="margin: 6px 0 0 0; font-size: 12px; color: #dbeafe;">
                Keep this handy at the BIB counter on race morning!
              </p>
            </td>
          </tr>
        </table>
      `
      : '';

  const reasonCardHtml =
    variant === 'rejected' && reason
      ? `
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin: 0 0 22px 0; background-color: #fef2f2; border: 1px solid #fecaca; border-left: 4px solid #dc2626; border-radius: 10px;">
          <tr>
            <td style="padding: 14px 16px;">
              <p style="margin: 0 0 4px 0; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; color: #991b1b;">
                Review Note
              </p>
              <p style="margin: 0; font-size: 14px; line-height: 1.55; color: #7f1d1d;">
                ${escapeHtml(reason)}
              </p>
            </td>
          </tr>
        </table>
      `
      : '';

  const raceDaySectionHtml =
    variant !== 'rejected'
      ? `
        <!-- Race Day Snapshot -->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin: 0 0 22px 0; background-color: #fffbeb; border: 1px solid #fde68a; border-radius: 14px;">
          <tr>
            <td style="padding: 18px 20px;">
              <p style="margin: 0 0 12px 0; font-size: 13px; font-weight: 800; letter-spacing: 0.8px; text-transform: uppercase; color: #92400e;">
                Race-Day Quick Guide
              </p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size: 13px; line-height: 1.55; color: #1e293b;">
                <tr>
                  <td style="padding: 4px 0; vertical-align: top; width: 26px;">📅</td>
                  <td style="padding: 4px 0;"><strong>Date:</strong> ${escapeHtml(MARATHON_EVENT.dateLabel)}</td>
                </tr>
                <tr>
                  <td style="padding: 4px 0; vertical-align: top;">⏰</td>
                  <td style="padding: 4px 0;"><strong>Flag-Off:</strong> 6:30 AM <span style="color: #92400e;">(Please arrive by 6:00 AM with valid ID proof)</span></td>
                </tr>
                <tr>
                  <td style="padding: 4px 0; vertical-align: top;">📍</td>
                  <td style="padding: 4px 0;"><strong>Venue:</strong> ${escapeHtml(MARATHON_EVENT.venue)}</td>
                </tr>
                <tr>
                  <td style="padding: 4px 0; vertical-align: top;">🛣️</td>
                  <td style="padding: 4px 0;"><strong>Route:</strong> ${escapeHtml(MARATHON_EVENT.route)}</td>
                </tr>
                <tr>
                  <td style="padding: 4px 0; vertical-align: top;">🏅</td>
                  <td style="padding: 4px 0;"><strong>Highlights:</strong> Top 10 Cash Prize + Trophy + Medal &bull; Finisher Medal &amp; E-Certificate for All!</td>
                </tr>
              </table>
            </td>
          </tr>
        </table>

        <!-- Community & Event CTAs -->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin: 0 0 24px 0;">
          <tr>
            <td align="center" style="padding-bottom: 10px;">
              <a href="${WHATSAPP_COMMUNITY_URL}" target="_blank" rel="noopener noreferrer" style="display: inline-block; background-color: #16a34a; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 700; padding: 13px 26px; border-radius: 999px; box-shadow: 0 4px 12px rgba(22, 163, 74, 0.25);">
                Join Runners WhatsApp Community &rarr;
              </a>
            </td>
          </tr>
          <tr>
            <td align="center">
              <a href="${escapeHtml(eventPageUrl)}" target="_blank" rel="noopener noreferrer" style="display: inline-block; color: #103b8a; text-decoration: none; font-size: 13px; font-weight: 700; padding: 6px 14px;">
                View Official Event Page &amp; Updates &rsaquo;
              </a>
            </td>
          </tr>
        </table>
      `
      : `
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin: 0 0 22px 0; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px;">
          <tr>
            <td style="padding: 16px 18px;">
              <p style="margin: 0 0 6px 0; font-size: 14px; font-weight: 700; color: #0f172a;">
                Need help or want to update your details?
              </p>
              <p style="margin: 0 0 12px 0; font-size: 13px; line-height: 1.55; color: #475569;">
                Reply to this email, call us at <strong>${SUPPORT_PHONE}</strong>, or write to <strong>${SUPPORT_EMAIL}</strong> and our team will gladly assist you.
              </p>
              <a href="${escapeHtml(eventPageUrl)}" target="_blank" rel="noopener noreferrer" style="display: inline-block; background-color: #0b2d6b; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 700; padding: 10px 20px; border-radius: 999px;">
                Visit Event Portal &rarr;
              </a>
            </td>
          </tr>
        </table>
      `;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light only" />
  <meta name="supported-color-schemes" content="light only" />
  <title>${escapeHtml(config.subject)}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #e8f0fe; font-family: 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; color: #1e293b; -webkit-font-smoothing: antialiased;">
  <!-- Preheader text (hidden in body, visible in inbox preview) -->
  <div style="display: none; max-height: 0; overflow: hidden; opacity: 0; mso-hide: all;">
    ${escapeHtml(config.preheader)}
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #e8f0fe; padding: 24px 12px;">
    <tr>
      <td align="center">
        <!-- Main Card Container -->
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width: 100%; max-width: 600px; background-color: #ffffff; border-radius: 20px; overflow: hidden; box-shadow: 0 14px 36px rgba(11, 45, 107, 0.14); border: 1px solid #dbeafe;">

          <!-- Hero Header with Dual Logos -->
          <tr>
            <td style="background: linear-gradient(135deg, #092457 0%, #103b8a 60%, #1d4ed8 100%); background-color: #092457; padding: 26px 22px 24px 22px; border-bottom: 5px solid #facc15;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td width="70" align="left" valign="middle" style="width: 70px;">
                    <img
                      src="${escapeHtml(resolvedLogos.lionsIntl)}"
                      alt="Lions International"
                      width="62"
                      height="62"
                      style="display: block; width: 62px; height: 62px; border-radius: 50%; border: 2px solid #facc15; background-color: #0b2d6b; object-fit: cover;"
                    />
                  </td>
                  <td align="center" valign="middle" style="padding: 0 10px;">
                    <p style="margin: 0 0 6px 0; font-size: 10px; font-weight: 700; letter-spacing: 1.2px; text-transform: uppercase; color: #fde047;">
                      LIONS CLUB OF SAPHALE &bull; DIST. 3231-A3
                    </p>
                    <h1 style="margin: 0; font-size: 20px; line-height: 1.22; font-weight: 800; letter-spacing: 0.4px; color: #ffffff;">
                      SAPHALE LIONS HILL MARATHON 2026
                    </h1>
                    <p style="margin: 6px 0 0 0; font-size: 12px; font-weight: 600; color: #dbeafe;">
                      ${escapeHtml(config.heroTagline)}
                    </p>
                  </td>
                  <td width="70" align="right" valign="middle" style="width: 70px;">
                    <img
                      src="${escapeHtml(resolvedLogos.lionsClub)}"
                      alt="Lions Club of Saphale"
                      width="62"
                      height="62"
                      style="display: block; width: 62px; height: 62px; border-radius: 50%; border: 2px solid #facc15; background-color: #ffffff; padding: 2px; object-fit: contain;"
                    />
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding: 28px 26px 10px 26px; background-color: #ffffff;">
              <!-- Status Pill -->
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-bottom: 14px;">
                <tr>
                  <td style="background-color: ${config.pillBg}; color: ${config.pillColor}; border: 1px solid ${config.pillBorder}; border-radius: 999px; padding: 5px 14px; font-size: 11px; font-weight: 800; letter-spacing: 0.8px; text-transform: uppercase;">
                    ${escapeHtml(config.pillText)}
                  </td>
                </tr>
              </table>

              <h2 style="margin: 0 0 10px 0; font-size: 22px; line-height: 1.3; font-weight: 800; color: #092457;">
                ${escapeHtml(config.headline(firstName))}
              </h2>
              <p style="margin: 0 0 22px 0; font-size: 15px; line-height: 1.65; color: #475569;">
                ${escapeHtml(config.intro)}
              </p>

              ${bibCardHtml}
              ${reasonCardHtml}

              <!-- Runner Pass Card -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin: 0 0 20px 0; background-color: #f8fafc; border: 1px solid #e2e8f0; border-top: 4px solid ${config.accentColor}; border-radius: 14px;">
                <tr>
                  <td style="padding: 18px 20px 10px 20px;">
                    <p style="margin: 0 0 8px 0; font-size: 12px; font-weight: 800; letter-spacing: 0.9px; text-transform: uppercase; color: #0b2d6b;">
                      Runner Registration Summary
                    </p>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      ${rowsHtml}
                    </table>
                  </td>
                </tr>
              </table>

              ${raceDaySectionHtml}
            </td>
          </tr>

          <!-- Social Cause Strip -->
          <tr>
            <td style="background-color: #0f172a; padding: 12px 20px; text-align: center;">
              <p style="margin: 0; font-size: 11px; font-weight: 700; letter-spacing: 0.5px; color: #fde047;">
                Run for Health &bull; Addiction-Free Youth &bull; Water-Rich Village &bull; Donate Organs
              </p>
            </td>
          </tr>

          <!-- Organizer & Co-Partner Footer with Olympic Vision Logo -->
          <tr>
            <td style="background-color: #f8fafc; padding: 22px 24px; text-align: center; border-top: 1px solid #e2e8f0;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin: 0 auto 12px auto;">
                <tr>
                  <td style="background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 8px 14px;">
                    <img
                      src="${escapeHtml(resolvedLogos.olympicVision)}"
                      alt="Olympic Vision Sports & Event Management"
                      width="132"
                      height="80"
                      style="display: block; width: 132px; height: auto; max-width: 100%;"
                    />
                  </td>
                </tr>
              </table>

              <p style="margin: 0 0 4px 0; font-size: 13px; font-weight: 700; color: #0b2d6b;">
                Organized by ${escapeHtml(MARATHON_EVENT.organizer)}
              </p>
              <p style="margin: 0 0 10px 0; font-size: 12px; color: #64748b;">
                Managed by ${escapeHtml(MARATHON_EVENT.managedBy)}
              </p>
              <p style="margin: 0; font-size: 12px; color: #475569;">
                <a href="tel:${SUPPORT_PHONE.replace(/\s+/g, '')}" style="color: #0b2d6b; text-decoration: none; font-weight: 600;">${SUPPORT_PHONE}</a>
                &nbsp;&bull;&nbsp;
                <a href="mailto:${SUPPORT_EMAIL}" style="color: #0b2d6b; text-decoration: none; font-weight: 600;">${SUPPORT_EMAIL}</a>
                &nbsp;&bull;&nbsp;
                <a href="${escapeHtml(siteUrl)}" target="_blank" rel="noopener noreferrer" style="color: #0b2d6b; text-decoration: none; font-weight: 600;">olympicvision.in</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textLines = [
    `${MARATHON_EVENT.title}`,
    `${config.pillText}`,
    '',
    config.headline(firstName),
    config.intro,
    '',
    regRef ? `Registration ID: ${regRef}` : null,
    `Runner Name: ${cleanName}`,
    mobileNo ? `Mobile: ${mobileNo}` : null,
    ageCategoryLabel ? `Age Category: ${ageCategoryLabel}` : null,
    `Race Track: ${trackLabel}`,
    bibNumber ? `Official BIB Number: ${bibNumber}` : null,
    tshirtSize ? `T-Shirt Size: ${tshirtSize}` : null,
    school ? `School / Club: ${school}` : null,
    reason ? `Note: ${reason}` : null,
    '',
    variant !== 'rejected' ? `Date: ${MARATHON_EVENT.dateLabel} • 6:30 AM (Report by 6:00 AM)` : null,
    variant !== 'rejected' ? `Venue: ${MARATHON_EVENT.venue}` : null,
    variant !== 'rejected' ? `Route: ${MARATHON_EVENT.route}` : null,
    variant !== 'rejected' ? `Runners WhatsApp Community: ${WHATSAPP_COMMUNITY_URL}` : null,
    '',
    `Questions? Call ${SUPPORT_PHONE} or email ${SUPPORT_EMAIL}`,
  ]
    .filter((line) => line !== null)
    .join('\n');

  return {
    subject: config.subject,
    html,
    text: textLines,
  };
}
