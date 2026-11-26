import nodemailer from 'nodemailer';
const SENDGRID_MAIL_SEND_URL = 'https://api.sendgrid.com/v3/mail/send';

export class EmailServiceAdapter {
  constructor(config) { this.config = config; }
  smtpTransport() {
    const port = Number(this.config.SMTP_PORT || 465);
    return nodemailer.createTransport({
      host: this.config.SMTP_HOST, port,
      secure: port === 465, requireTLS: port !== 465,
      auth: { user: this.config.SMTP_USER, pass: this.config.SMTP_PASSWORD },
      connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000,
    });
  }
  async sendEmail(toEmail, subject, message) {
    try {
      if (this.config.SMTP_HOST && this.config.SMTP_USER && this.config.SMTP_PASSWORD) {
        await this.smtpTransport().sendMail({
          from: this.config.FORGET_PASSWORD_EMAIL_SENDER || this.config.SMTP_USER,
          to: toEmail, subject, text: message,
        });
      } else {
        const response = await fetch(SENDGRID_MAIL_SEND_URL, {
          method: 'POST',
          headers: { Authorization: `Bearer ${this.config.EMAIL_SERVICE_API_KEY_VALUE}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ personalizations: [{ to: [{ email: toEmail }] }], from: { email: this.config.FORGET_PASSWORD_EMAIL_SENDER }, subject, content: [{ type: 'text/plain', value: message }] }),
        });
        if (!response.ok) throw Object.assign(new Error('Email provider rejected the request'), { code: `HTTP_${response.status}` });
      }
      return null;
    } catch (error) {
      // Provider responses can contain recipient addresses; keep logs minimal.
      console.error('Email delivery failed:', error.code || error.name);
      return error;
    }
  }
}
