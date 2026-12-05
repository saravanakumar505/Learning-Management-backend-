const platformName = () => process.env.PLATFORM_NAME || 'LearnForge';

const wrapTemplate = (title, bodyHtml) => `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f8fafc; color: #0f172a; margin: 0; padding: 24px; }
    .card { max-width: 560px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 32px; }
    .brand { font-size: 20px; font-weight: 700; color: #4f46e5; margin-bottom: 16px; }
    h1 { font-size: 22px; margin: 0 0 12px; color: #0f172a; }
    p { line-height: 1.6; color: #475569; margin: 0 0 16px; }
    .btn { display: inline-block; background: #4f46e5; color: #ffffff !important; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; margin: 8px 0 16px; }
    .footer { margin-top: 24px; padding-top: 16px; border-top: 1px solid #e2e8f0; font-size: 12px; color: #94a3b8; }
  </style>
</head>
<body>
  <div class="card">
    <div class="brand">${platformName()}</div>
    <h1>${title}</h1>
    ${bodyHtml}
    <div class="footer">&copy; ${new Date().getFullYear()} ${platformName()} LMS. All rights reserved.</div>
  </div>
</body>
</html>
`;

const verificationEmailTemplate = (name, verifyUrl) =>
  wrapTemplate(
    'Verify your email address',
    `<p>Hi ${name},</p>
     <p>Welcome to ${platformName()}. Please confirm your email address to activate all learning features.</p>
     <a href="${verifyUrl}" class="btn">Verify Email</a>
     <p>If the button does not work, copy this link: ${verifyUrl}</p>`
  );

const passwordResetTemplate = (name, resetUrl) =>
  wrapTemplate(
    'Reset your password',
    `<p>Hi ${name},</p>
     <p>We received a request to reset your ${platformName()} account password. This link expires in 1 hour.</p>
     <a href="${resetUrl}" class="btn">Reset Password</a>
     <p>If you did not request this, you can safely ignore this email.</p>`
  );

const genericNoticeTemplate = (name, title, message, ctaUrl, ctaText) =>
  wrapTemplate(
    title,
    `<p>Hi ${name},</p>
     <p>${message}</p>
     ${ctaUrl ? `<a href="${ctaUrl}" class="btn">${ctaText || 'View Details'}</a>` : ''}`
  );

module.exports = {
  verificationEmailTemplate,
  passwordResetTemplate,
  genericNoticeTemplate,
};

