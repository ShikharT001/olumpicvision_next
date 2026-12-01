import nodemailer from 'nodemailer';

/**
 * Sends a confirmation email to the participant when their registration is confirmed by the admin.
 * Uses EMAIL_USER and EMAIL_PASS environment variables.
 */
export async function sendConfirmationEmail({ email, fullName, ageCategoryLabel, categoryLabel, bibNumber, mobileNo }) {
  if (!email) {
    console.warn(`No email found for registration of ${fullName}, skipping confirmation email.`);
    return { success: false, message: 'No email address provided.' };
  }

  const user = process.env.EMAIL_USER;
  const pass = process.env.EMAIL_PASS || process.env.EMAIL_PASSWORD;

  if (!user || !pass || user.includes('placeholder') || pass.includes('placeholder')) {
    console.warn('Nodemailer credentials are not fully configured in env variables. Skipping email send.');
    return { success: false, message: 'Email credentials not configured.' };
  }

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user,
      pass,
    },
  });

  const mailOptions = {
    from: `"Saphale Lions Hill Marathon 2026" <${user}>`,
    to: email,
    subject: 'Registration Confirmed - Saphale Lions Hill Marathon 2026',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 10px; background-color: #fcfcfc;">
        <div style="background: linear-gradient(135deg, #0b2d6b, #114399); padding: 22px; text-align: center; border-radius: 8px 8px 0 0; border-bottom: 4px solid #facc15;">
          <p style="color: #fde047; margin: 0 0 6px 0; font-size: 12px; font-weight: bold; letter-spacing: 1px;">LIONS CLUB OF SAPHALE • DISTRICT 3231-A3</p>
          <h2 style="color: #ffffff; margin: 0; font-size: 22px; letter-spacing: 0.5px;">SAPHALE LIONS HILL MARATHON 2026</h2>
          <p style="color: #e2e8f0; margin: 6px 0 0 0; font-size: 13px;">Official Registration Confirmation</p>
        </div>

        <div style="padding: 20px; color: #333333; line-height: 1.6;">
          <p>Dear <strong>${fullName}</strong>,</p>

          <p>We are pleased to inform you that your registration for the <strong>Saphale Lions Hill Marathon 2026</strong> has been officially confirmed by our organizing committee.</p>

          <div style="background-color: #f3f4f6; border-left: 4px solid #0b2d6b; padding: 15px; margin: 20px 0; border-radius: 4px;">
            <p style="margin: 0 0 8px 0; font-size: 15px;"><strong>Participant &amp; Race Details:</strong></p>
            <table style="width: 100%; font-size: 14px; border-collapse: collapse;">
              <tr>
                <td style="padding: 4px 0; color: #666;">Name:</td>
                <td style="padding: 4px 0; font-weight: bold;">${fullName}</td>
              </tr>
              <tr>
                <td style="padding: 4px 0; color: #666;">Mobile:</td>
                <td style="padding: 4px 0; font-weight: bold;">${mobileNo}</td>
              </tr>
              ${ageCategoryLabel ? `
              <tr>
                <td style="padding: 4px 0; color: #666;">Age Category:</td>
                <td style="padding: 4px 0; font-weight: bold;">${ageCategoryLabel}</td>
              </tr>` : ''}
              <tr>
                <td style="padding: 4px 0; color: #666;">Distance Track:</td>
                <td style="padding: 4px 0; font-weight: bold;">${categoryLabel || 'Hill Marathon'}</td>
              </tr>
              ${bibNumber ? `
              <tr>
                <td style="padding: 4px 0; color: #666;">BIB Number:</td>
                <td style="padding: 4px 0; font-weight: bold; font-size: 16px; color: #d97706;">${bibNumber}</td>
              </tr>` : ''}
              <tr>
                <td style="padding: 4px 0; color: #666;">Date &amp; Time:</td>
                <td style="padding: 4px 0; font-weight: bold;">Sunday, 27 December 2026 • 6:30 AM</td>
              </tr>
              <tr>
                <td style="padding: 4px 0; color: #666;">Venue:</td>
                <td style="padding: 4px 0; font-weight: bold;">Rajguru H. M. Pandit Vidyalaya, Saphale (Ghat)</td>
              </tr>
              <tr>
                <td style="padding: 4px 0; color: #666;">Route:</td>
                <td style="padding: 4px 0; font-weight: bold;">Rajguru Vidyalaya → Tandulwadi Ghat → Rajguru Vidyalaya</td>
              </tr>
            </table>
          </div>

          <p>Please report at the venue at least 30 minutes prior to the flag-off time (6:30 AM) and carry a valid ID proof for BIB verification.</p>

          <p style="margin-top: 24px; margin-bottom: 0;">Best Regards,</p>
          <p style="margin: 0; font-weight: bold; color: #0b2d6b;">Organizing Committee</p>
          <p style="margin: 0; font-size: 12px; color: #64748b;">Lions Club of Saphale &amp; Olympic Vision Sports &amp; Event Management</p>
        </div>

        <div style="background-color: #f1f5f9; padding: 14px; text-align: center; border-radius: 0 0 8px 8px; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0;">
          <p style="margin: 0;">Run for Health • Run for a Drug-Free Society • Save Water • Donate Organs</p>
        </div>
      </div>
    `,
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    console.log(`Confirmation email sent: ${info.messageId} to ${email}`);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error('Failed to send confirmation email via Nodemailer:', error);
    return { success: false, error: error.message };
  }
}

/**
 * Sends a rejection email to the participant when their registration is rejected by the admin.
 */
export async function sendRejectionEmail({ email, fullName, ageCategoryLabel, categoryLabel, mobileNo, reason }) {
  if (!email) {
    console.warn(`No email found for registration of ${fullName}, skipping rejection email.`);
    return { success: false, message: 'No email address provided.' };
  }

  const user = process.env.EMAIL_USER;
  const pass = process.env.EMAIL_PASS || process.env.EMAIL_PASSWORD;

  if (!user || !pass || user.includes('placeholder') || pass.includes('placeholder')) {
    console.warn('Nodemailer credentials are not fully configured in env variables. Skipping email send.');
    return { success: false, message: 'Email credentials not configured.' };
  }

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user,
      pass,
    },
  });

  const mailOptions = {
    from: `"Saphale Lions Hill Marathon 2026" <${user}>`,
    to: email,
    subject: 'Registration Update - Saphale Lions Hill Marathon 2026',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 10px; background-color: #fcfcfc;">
        <div style="background: linear-gradient(135deg, #0b2d6b, #114399); padding: 22px; text-align: center; border-radius: 8px 8px 0 0; border-bottom: 4px solid #facc15;">
          <h2 style="color: #ffffff; margin: 0; font-size: 22px; letter-spacing: 0.5px;">SAPHALE LIONS HILL MARATHON 2026</h2>
          <p style="color: #e2e8f0; margin: 6px 0 0 0; font-size: 13px;">Registration Status Update</p>
        </div>

        <div style="padding: 20px; color: #333333; line-height: 1.6;">
          <p>Dear <strong>${fullName}</strong>,</p>

          <p>Thank you for your interest in the <strong>Saphale Lions Hill Marathon 2026</strong>. After reviewing your submission, we regret to inform you that your registration could not be approved at this time.</p>

          <div style="background-color: #fef2f2; border-left: 4px solid #ef4444; padding: 15px; margin: 20px 0; border-radius: 4px;">
            <p style="margin: 0 0 8px 0; font-size: 15px;"><strong>Registration Details:</strong></p>
            <table style="width: 100%; font-size: 14px; border-collapse: collapse;">
              <tr>
                <td style="padding: 4px 0; color: #666;">Name:</td>
                <td style="padding: 4px 0; font-weight: bold;">${fullName}</td>
              </tr>
              <tr>
                <td style="padding: 4px 0; color: #666;">Mobile:</td>
                <td style="padding: 4px 0; font-weight: bold;">${mobileNo}</td>
              </tr>
              ${ageCategoryLabel ? `
              <tr>
                <td style="padding: 4px 0; color: #666;">Age Category:</td>
                <td style="padding: 4px 0; font-weight: bold;">${ageCategoryLabel}</td>
              </tr>` : ''}
              <tr>
                <td style="padding: 4px 0; color: #666;">Distance Track:</td>
                <td style="padding: 4px 0; font-weight: bold;">${categoryLabel || 'Hill Marathon'}</td>
              </tr>
              <tr>
                <td style="padding: 4px 0; color: #666;">Status:</td>
                <td style="padding: 4px 0; font-weight: bold; color: #dc2626;">Rejected</td>
              </tr>
              ${reason ? `
              <tr>
                <td style="padding: 4px 0; color: #666; vertical-align: top;">Reason:</td>
                <td style="padding: 4px 0; font-weight: bold;">${reason}</td>
              </tr>` : ''}
            </table>
          </div>

          <p>If you believe this is an error or would like to submit corrected details, please contact our organizing team.</p>

          <p style="margin-top: 24px; margin-bottom: 0;">Best Regards,</p>
          <p style="margin: 0; font-weight: bold; color: #0b2d6b;">Organizing Committee</p>
          <p style="margin: 0; font-size: 12px; color: #64748b;">Lions Club of Saphale &amp; Olympic Vision Sports &amp; Event Management</p>
        </div>

        <div style="background-color: #f1f5f9; padding: 14px; text-align: center; border-radius: 0 0 8px 8px; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0;">
          <p style="margin: 0;">This is an automated registration message. Please do not reply directly to this email.</p>
        </div>
      </div>
    `,
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    console.log(`Rejection email sent: ${info.messageId} to ${email}`);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error('Failed to send rejection email via Nodemailer:', error);
    return { success: false, error: error.message };
  }
}
