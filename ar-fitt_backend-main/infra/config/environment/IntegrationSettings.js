import Joi from "joi";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

const dashboard = "https://platform.ikawn.com/";
const secret = Joi.string().max(2048);
const email = Joi.string().trim().email({ tlds: false }).max(254);
export function iosRelease(url, version) {
  if (!url) return null;
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port) return null;
  if (parsed.hostname === "apps.apple.com" && /^\/(?:[a-z]{2}\/)?app\/(?:[^/]+\/)?id[0-9]+\/?$/i.test(parsed.pathname)) {
    return { url: parsed.href, channel: "app-store", ...(version ? { version } : {}) };
  }
  if (parsed.hostname === "testflight.apple.com" && /^\/join\/[a-z0-9]+\/?$/i.test(parsed.pathname)) {
    return { url: parsed.href, channel: "testflight", ...(version ? { version } : {}) };
  }
  return null;
}

const schema = Joi.object({
  IOS_APP_RELEASE_VERSION: Joi.string().trim().max(40).allow(""),
  IOS_APP_RELEASE_URL: Joi.string().trim().max(512).uri({ scheme: "https" })
    .custom((value, helpers) => iosRelease(value)?.url ?? helpers.error("any.invalid"))
    .allow(""),
  OPENAI_API_KEY: secret.trim().pattern(/^sk-[^\s]+$/),
  IKAWN_API_KEY: secret.trim().pattern(/^ik_(live|test)_[^\s]+$/),
  IKAWN_DASHBOARD_URL: Joi.string().trim().max(512).uri({ scheme: "https" }).custom((value, helpers) => {
    const url = new URL(value);
    if (url.origin !== "https://platform.ikawn.com" || url.username || url.password || url.search || url.hash) {
      return helpers.error("any.invalid");
    }
    return url.href;
  }),
  RECOVERY_EMAIL_SENDER: email,
  SMTP_HOST: Joi.string().trim().hostname().max(253),
  SMTP_PORT: Joi.number().integer().valid(465, 587, 2525),
  SMTP_USER: Joi.string().trim().max(254),
  SMTP_PASSWORD: secret,
});

// Accept previously saved files while discarding their retired model field.
const storedSchema = schema.keys({ BODY_SCAN_OPENAI_MODEL: Joi.any().strip() });
const updateSchema = schema.min(1);

export function integrationStatus(config, mail) {
  return {
    iosAppRelease: iosRelease(config.IOS_APP_RELEASE_URL, config.IOS_APP_RELEASE_VERSION),
    openAIConfigured: Boolean(config.OPENAI_API_KEY),
    ikawnConfigured: Boolean(config.IKAWN_API_KEY),
    ikawnDashboardUrl: config.IKAWN_DASHBOARD_URL || dashboard,
    recoverySender: mail.RECOVERY_EMAIL_SENDER || mail.FORGET_PASSWORD_EMAIL_SENDER || mail.SMTP_USER || "",
    smtpHost: mail.SMTP_HOST,
    smtpPort: Number(mail.SMTP_PORT),
    smtpUser: mail.SMTP_USER,
    smtpPasswordConfigured: Boolean(mail.SMTP_PASSWORD),
    smtpConfigured: Boolean(mail.SMTP_HOST && mail.SMTP_USER && mail.SMTP_PASSWORD),
  };
}

export class IntegrationSettings {
  constructor(file) {
    this.file = file;
    this.pending = Promise.resolve();
  }

  async read() {
    this.cached ??= readFile(this.file, "utf8")
      .then(contents => Joi.attempt(JSON.parse(contents), storedSchema))
      .catch(error => {
        if (error.code === "ENOENT") return {};
        this.cached = undefined;
        throw error;
      });
    return this.cached;
  }

  update(input, env = process.env) {
    const { error, value } = updateSchema.validate(input);
    if (error) {
      throw Object.assign(new Error("Invalid setting: " + (error.details[0].path.join(".") || "empty update")), { status: 400 });
    }
    const saving = this.pending.then(async () => {
      const current = await this.read();
      const smtpDestinationChanged = ["SMTP_HOST", "SMTP_PORT", "SMTP_USER"].some(key => {
        const fallback = env[key] || (key === "SMTP_PORT" ? 465 : "");
        return value[key] !== undefined && String(value[key]) !== String(current[key] ?? fallback);
      });
      if (smtpDestinationChanged && (current.SMTP_PASSWORD || env.SMTP_PASSWORD) && !value.SMTP_PASSWORD) {
        throw Object.assign(new Error("Enter the SMTP password when changing the SMTP host, port, or username."), { status: 400 });
      }
      const settings = { ...current, ...value };
      await mkdir(dirname(this.file), { recursive: true, mode: 0o700 });
      const temporary = this.file + "." + randomUUID() + ".tmp";
      try {
        await writeFile(temporary, JSON.stringify(settings), { flag: "wx", mode: 0o600 });
        await rename(temporary, this.file);
      } finally {
        await unlink(temporary).catch(() => {});
      }
      this.cached = Promise.resolve(settings);
      return settings;
    });
    this.pending = saving.catch(() => {});
    return saving;
  }
}

export const integrationSettings = new IntegrationSettings(
  process.env.ARFITT_INTEGRATIONS_FILE || join(homedir(), ".arfitt", "integrations.json")
);
