import fs from 'node:fs/promises';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { buildMarathonEmail, getDefaultLogoUrls } from './email-template.js';
import { MARATHON_EVENT } from './marathon.js';

const LOGO_FILES = [
  {
    key: 'lionsIntl',
    cid: 'lions-intl@olympicvision.in',
    filename: 'lion_international.jpeg',
    contentType: 'image/jpeg',
    relPath: ['public', 'images', 'Marathon', 'lion_international.jpeg'],
  },
  {
    key: 'lionsClub',
    cid: 'lions-club@olympicvision.in',
    filename: 'lions_club.jpeg',
    contentType: 'image/jpeg',
    relPath: ['public', 'images', 'Marathon', 'lions_club.jpeg'],
  },
  {
    key: 'olympicVision',
    cid: 'olympic-vision@olympicvision.in',
    filename: 'Olympic_vision_logo_2.png',
    contentType: 'image/png',
    relPath: ['public', 'images', 'Olympic_vision_logo_2.png'],
  },
];

function getEmailCredentials() {
  const user = process.env.EMAIL_USER;
  const pass = process.env.EMAIL_PASS || process.env.EMAIL_PASSWORD;

  if (!user || !pass || user.includes('placeholder') || pass.includes('placeholder')) {
    return null;
  }

  return { user, pass };
}

function createTransporter({ user, pass }) {
  return nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 12000,
  });
}

async function loadLogoAssets() {
  const fallbackUrls = getDefaultLogoUrls();
  const logoSrcs = { ...fallbackUrls };
  const attachments = [];

  await Promise.all(
    LOGO_FILES.map(async (logo) => {
      try {
        const fullPath = path.join(process.cwd(), ...logo.relPath);
        const content = await fs.readFile(fullPath);
        attachments.push({
          filename: logo.filename,
          content,
          contentType: logo.contentType,
          cid: logo.cid,
          contentDisposition: 'inline',
        });
        logoSrcs[logo.key] = `cid:${logo.cid}`;
      } catch {
        // Keep public HTTPS fallback URL if local file is unavailable
      }
    })
  );

  return { logoSrcs, attachments };
}

async function sendMarathonEmail(variant, payload) {
  const cleanEmail = String(payload?.email || '').trim().toLowerCase();
  if (!cleanEmail) {
    console.warn(`No email found for registration of ${payload?.fullName || 'participant'}, skipping ${variant} email.`);
    return { success: false, message: 'No email address provided.' };
  }

  const credentials = getEmailCredentials();
  if (!credentials) {
    console.warn('Nodemailer credentials are not fully configured in env variables. Skipping email send.');
    return { success: false, message: 'Email credentials not configured.' };
  }

  try {
    const transporter = createTransporter(credentials);
    const { logoSrcs, attachments } = await loadLogoAssets();
    const { subject, html, text } = buildMarathonEmail({
      variant,
      ...payload,
      logoSrcs,
    });

    const info = await transporter.sendMail({
      from: `"${MARATHON_EVENT.title}" <${credentials.user}>`,
      to: cleanEmail,
      replyTo: 'olympicvisionindia@gmail.com',
      subject,
      html,
      text,
      attachments,
    });

    console.log(`${variant} email sent: ${info.messageId} to ${cleanEmail}`);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error(`Failed to send ${variant} email via Nodemailer:`, error);
    return { success: false, error: error.message };
  }
}

/**
 * Sends an instant registration acknowledgment email when a runner submits the form.
 */
export async function sendRegistrationReceivedEmail({
  id,
  email,
  fullName,
  mobileNo,
  ageCategoryLabel,
  categoryLabel,
  categoryCode,
  tshirtSize,
  school,
}) {
  return sendMarathonEmail('received', {
    id,
    email,
    fullName,
    mobileNo,
    ageCategoryLabel,
    categoryLabel,
    categoryCode,
    tshirtSize,
    school,
  });
}

/**
 * Sends a confirmation email with BIB details when registration is confirmed by admin.
 */
export async function sendConfirmationEmail({
  id,
  email,
  fullName,
  ageCategoryLabel,
  categoryLabel,
  categoryCode,
  bibNumber,
  mobileNo,
  tshirtSize,
  school,
}) {
  return sendMarathonEmail('confirmed', {
    id,
    email,
    fullName,
    ageCategoryLabel,
    categoryLabel,
    categoryCode,
    bibNumber,
    mobileNo,
    tshirtSize,
    school,
  });
}

/**
 * Sends a supportive update email when registration is rejected by admin.
 */
export async function sendRejectionEmail({
  id,
  email,
  fullName,
  ageCategoryLabel,
  categoryLabel,
  categoryCode,
  mobileNo,
  tshirtSize,
  school,
  reason,
}) {
  return sendMarathonEmail('rejected', {
    id,
    email,
    fullName,
    ageCategoryLabel,
    categoryLabel,
    categoryCode,
    mobileNo,
    tshirtSize,
    school,
    reason,
  });
}
