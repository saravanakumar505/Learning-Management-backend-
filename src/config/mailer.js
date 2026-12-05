const nodemailer = require('nodemailer');

let transporter = null;

const getTransporter = () => {
  if (transporter) return transporter;

  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  } else {
    transporter = {
      sendMail: async (options) => {
        if (process.env.NODE_ENV !== 'test') {
          console.log(
            `[Mailer Dev Mode] To: ${options.to} | Subject: ${options.subject}`
          );
        }
        return { messageId: `dev-${Date.now()}` };
      },
    };
  }
  return transporter;
};

module.exports = { getTransporter };

