import { createHash, randomBytes } from 'node:crypto';
import { mountExpressController } from '../../hono/expressCompat.js';
import { EmailServiceAdapter } from '../../email_service/EmailServiceAdapter.js';
import { hashPassword } from '../../../middleware/crypto/passwordHashing.js';

const digest = token => createHash('sha256').update(token).digest('hex');
const requests = new Map();

export class PasswordRecoveryController {
  constructor(context, mail) {
    this.prisma = context.prisma;
    const config = context.recoveryConfig ?? context.config;
    this.config = {
      ...config,
      FORGET_PASSWORD_EMAIL_SENDER: config.RECOVERY_EMAIL_SENDER || config.FORGET_PASSWORD_EMAIL_SENDER,
    };
    this.mail = mail ?? new EmailServiceAdapter(this.config);
  }
  async request(req, res) {
    const email = String(req.body?.email ?? req.query.email ?? '').trim();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ message: 'Enter a valid email address.' });
    // The Node server sits behind the local Nginx proxy, which sets X-Real-IP.
    const key = `${req.headers['x-real-ip'] || req.ip || 'direct'}:${email.toLowerCase()}`;
    const now = Date.now();
    for (const [k, expiry] of requests) if (expiry < now) requests.delete(k);
    if (requests.has(key)) return res.status(429).json({ message: 'Please wait a minute before requesting another reset link.' });
    if (requests.size >= 10000) return res.status(429).json({ message: 'Please try again later.' });
    requests.set(key, now + 60000);
    const smtpReady = this.config.SMTP_HOST && this.config.SMTP_USER && this.config.SMTP_PASSWORD;
    const localDelivery = !smtpReady && this.config.LOCAL_RECOVERY_MAIL_DIR && !this.config.EMAIL_SERVICE_API_KEY_VALUE;
    const user = await this.prisma.user.findFirst({ where: { email: { equals: email, mode: 'insensitive' } } });
    if (!user?.email) return res.status(404).json({ message: 'No account exists for this email address.' });
    const credential = await this.prisma.user_credential.findUnique({ where: { user_email: user.email } });
    if (!credential) return res.status(400).json({ message: 'This account has no password to reset. Use your original sign-in method.' });
    if (!smtpReady && !localDelivery && (!this.config.EMAIL_SERVICE_API_KEY_VALUE || !this.config.FORGET_PASSWORD_EMAIL_SENDER)) return res.status(503).json({ message: 'Password recovery email is temporarily unavailable. Please contact support.' });
    const recent = await this.prisma.password_reset.findFirst({ where: { user_email: user.email, created_at: { gt: new Date(now - 60000) } } });
    if (recent) return res.status(429).json({ message: 'Please wait a minute before requesting another reset link.' });
    const token = randomBytes(32).toString('hex');
    const template = this.config.FORGET_PASSWORD_URL || `${this.config.ALLOWED_ORIGIN_URL}/reset-password?token=%s`;
    const url = new URL(template.replace('%s', token));
    if (user.role === 'admin') url.searchParams.set('admin', '1');
    if (!url.searchParams.has('token')) url.searchParams.set('token', token);
    const token_hash = digest(token);
    await this.prisma.password_reset.deleteMany({ where: { expires_at: { lt: new Date(now) } } });
    await this.prisma.password_reset.create({ data: { token_hash, user_email: user.email, expires_at: new Date(now + 30 * 60000) } });
    const error = await this.mail.sendEmail(user.email, 'Reset your ARFitt password', `Follow this link to reset your password:\n${url}\n\nThis link expires in 30 minutes and can only be used once. If you did not request this, you can ignore this email.`);
    if (error) {
      await this.prisma.password_reset.deleteMany({ where: { token_hash } });
      return res.status(503).json({ message: 'We could not send the recovery email. Please try again later.' });
    }
    const destination = localDelivery
      ? 'A reset link was saved on this PC. Open the newest message in the local recovery folder.'
      : 'A reset link was sent. Check your inbox and spam folder.';
    return res.json({ message: `${destination} The link expires in 30 minutes.` });
  }
  async reset(req, res) {
    // The token identifies the account; never trust a client-supplied email.
    const token = req.body.token || req.headers.authorization?.replace(/^Bearer /, '') || '';
    const password = req.body.password;
    if (!/^[a-f0-9]{64}$/.test(token)) return res.status(400).json({ message: 'This reset link is invalid or expired. Request a new link.' });
    if (typeof password !== 'string' || password.length < 8 || password.length > 128 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) return res.status(400).json({ message: 'Use 8–128 characters with uppercase, lowercase and a number.' });
    const token_hash = digest(token);
    const reset = await this.prisma.password_reset.findUnique({ where: { token_hash } });
    if (!reset || reset.used_at || reset.expires_at <= new Date()) return res.status(400).json({ message: 'This reset link is invalid or expired. Request a new link.' });
    const password_hash = await hashPassword(password);
    await this.prisma.$transaction(async tx => {
      const used = await tx.password_reset.updateMany({ where: { token_hash, used_at: null, expires_at: { gt: new Date() } }, data: { used_at: new Date() } });
      if (used.count !== 1) throw Object.assign(new Error('This reset link has already been used. Request a new link.'), { status: 400 });
      await tx.user_credential.update({ where: { user_email: reset.user_email }, data: { password_hash } });
      await tx.password_reset.updateMany({ where: { user_email: reset.user_email, used_at: null }, data: { used_at: new Date() } });
    });
    return res.json({ message: 'Password updated. You can now sign in with your new password.' });
  }
  static registerRoutes(app, build = context => new PasswordRecoveryController(context)) {
    const router = mountExpressController(app, build);
    const handle = method => async (c, req, res) => {
      res.set('Cache-Control', 'no-store');
      try { return await c[method](req, res); } catch (e) {
        if (!e.status) console.error('Password recovery failed:', e.code || e.name);
        return res.status(e.status || 500).json({ message: e.status ? e.message : 'Unable to process password recovery. Please try again.' });
      }
    };
    router.get('/user/forgetPassword', handle('request'));
    router.post('/user/forgetPassword', handle('request'));
    router.post('/user/resetPassword', handle('reset'));
  }
}
