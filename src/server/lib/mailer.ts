import nodemailer from 'nodemailer';

function getMailer() {
  const host = process.env['SMTP_HOST']?.trim();
  const user = process.env['SMTP_USER']?.trim();
  const pass = process.env['SMTP_PASS']?.trim();
  const port = Number(process.env['SMTP_PORT'] || 587);

  if (!host || !user || !pass) return null;

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });
}

export async function sendSubmissionDecisionEmail(params: {
  to: string;
  title: string;
  status: 'approved' | 'rejected';
  reason?: string | null;
  wallpaperSlug?: string;
}): Promise<boolean> {
  const transporter = getMailer();
  if (!transporter) {
    return false;
  }

  const from = process.env['SMTP_FROM']?.trim() || 'Lumixia <noreply@lumixia.app>';
  const appUrl = (process.env['APP_URL'] || '').replace(/\/+$/, '');
  const subject =
    params.status === 'approved'
      ? `Your wallpaper "${params.title}" is now live on Lumixia`
      : `Update on your Lumixia wallpaper submission "${params.title}"`;

  const bodyText =
    params.status === 'approved'
      ? `Great news! Your wallpaper "${params.title}" has been approved by our moderation team and is now published on Lumixia.${
          appUrl && params.wallpaperSlug ? `\n\nView it here: ${appUrl}/wallpaper/${params.wallpaperSlug}` : ''
        }`
      : `Thank you for submitting "${params.title}" to Lumixia. After review, it was not approved for publication.${
          params.reason ? `\n\nModerator note: ${params.reason}` : ''
        }`;

  try {
    await transporter.sendMail({
      from,
      to: params.to,
      subject,
      text: bodyText,
    });
    return true;
  } catch (err) {
    console.error('Failed to send notification email:', err);
    return false;
  }
}

export async function sendUserVerificationEmail(params: {
  to: string;
  displayName: string;
  verifyUrl: string;
}): Promise<boolean> {
  const transporter = getMailer();
  if (!transporter) {
    return false;
  }
  const from = process.env['SMTP_FROM']?.trim() || 'Lumixia <noreply@lumixia.app>';
  try {
    await transporter.sendMail({
      from,
      to: params.to,
      subject: 'Verify your Lumixia email address',
      text: `Hi ${params.displayName},\n\nPlease verify your email address for your Lumixia account by opening this link (valid for 24 hours):\n\n${params.verifyUrl}\n\nIf you did not create this account, you can safely ignore this email.`,
    });
    return true;
  } catch (err) {
    console.error('Failed to send verification email:', err);
    return false;
  }
}

export async function sendPasswordResetEmail(params: {
  to: string;
  displayName: string;
  resetUrl: string;
}): Promise<boolean> {
  const transporter = getMailer();
  if (!transporter) {
    return false;
  }
  const from = process.env['SMTP_FROM']?.trim() || 'Lumixia <noreply@lumixia.app>';
  try {
    await transporter.sendMail({
      from,
      to: params.to,
      subject: 'Reset your Lumixia password',
      text: `Hi ${params.displayName},\n\nWe received a request to reset your Lumixia password. Use the link below within 1 hour to choose a new password:\n\n${params.resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
    });
    return true;
  } catch (err) {
    console.error('Failed to send password reset email:', err);
    return false;
  }
}
