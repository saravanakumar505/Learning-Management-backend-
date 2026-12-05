const { getTransporter } = require('../config/mailer');
const {
  verificationEmailTemplate,
  passwordResetTemplate,
  genericNoticeTemplate,
} = require('../templates/emailTemplates');

const fromAddress = () =>
  process.env.EMAIL_FROM || 'LearnForge LMS <noreply@learnforge.edu>';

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
  const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';
  const verifyUrl = `${clientUrl}/verify-email?token=${token}`;
  await sendEmail({
    to: user.email,
    subject: 'Verify your LearnForge email',
    html: verificationEmailTemplate(user.name, verifyUrl),
  });
};

const sendPasswordResetEmail = async (user, token) => {
  const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';
  const resetUrl = `${clientUrl}/reset-password?token=${token}`;
  await sendEmail({
    to: user.email,
    subject: 'Reset your LearnForge password',
    html: passwordResetTemplate(user.name, resetUrl),
  });
};

const sendNotificationEmail = async ({ to, name, title, message, link }) => {
  const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';
  const fullLink = link ? `${clientUrl}${link}` : '';
  await sendEmail({
    to,
    subject: `${title} - LearnForge`,
    html: genericNoticeTemplate(name, title, message, fullLink, 'Open in LearnForge'),
  });
};

module.exports = {
  sendEmail,
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendNotificationEmail,
};

