const { getTransporter } = require('../config/mailer');
const {
  verificationEmailTemplate,
  passwordResetTemplate,
  genericNoticeTemplate,
} = require('../templates/emailTemplates');

const getPlatformName = () => process.env.PLATFORM_NAME || 'LearnForge';

const getPrimaryClientUrl = () =>
  (process.env.CLIENT_URL || 'http://localhost:5173')
    .split(',')[0]
    .trim()
    .replace(/\/+$/, '');

const fromAddress = () =>
  process.env.EMAIL_FROM || `${getPlatformName()} LMS <noreply@learnforge.edu>`;

const sendEmail = async ({ to, subject, html }) => {
  try {
    const transporter = getTransporter();
    await transporter.sendMail({
      from: fromAddress(),
      to,
      subject,
      html,
    });
  } catch (err) {
    console.error('[EmailService Error]', err.message);
  }
};

const sendVerificationEmail = async (user, token) => {
  const clientUrl = getPrimaryClientUrl();
  const verifyUrl = `${clientUrl}/verify-email?token=${token}`;
  await sendEmail({
    to: user.email,
    subject: `Verify your ${getPlatformName()} email`,
    html: verificationEmailTemplate(user.name, verifyUrl),
  });
};

const sendPasswordResetEmail = async (user, token) => {
  const clientUrl = getPrimaryClientUrl();
  const resetUrl = `${clientUrl}/reset-password?token=${token}`;
  await sendEmail({
    to: user.email,
    subject: `Reset your ${getPlatformName()} password`,
    html: passwordResetTemplate(user.name, resetUrl),
  });
};

const sendNotificationEmail = async ({ to, name, title, message, link }) => {
  const clientUrl = getPrimaryClientUrl();
  const fullLink = link ? `${clientUrl}${link}` : '';
  await sendEmail({
    to,
    subject: `${title} - ${getPlatformName()}`,
    html: genericNoticeTemplate(name, title, message, fullLink, `Open in ${getPlatformName()}`),
  });
};

module.exports = {
  sendEmail,
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendNotificationEmail,
};

