import { TryOnMeter } from "../../../infra/utils/tryOnMeter.js";
import { cleanProductImage, ProductImageCleanupError } from "../../../infra/utils/cleanProductImage.js";
import { createHash } from "node:crypto";
import { mountExpressController } from "../../hono/expressCompat.js";
import { AuthServiceMiddleware } from "../../../middleware/authorization_service/usecases/AuthServiceMiddleware.js";
import { CommonConstants } from "../../../infra/utils/common/Constants.js";

const cleanupAttempts = new Map();
const maxGarmentBytes = 12 * 1024 * 1024;
const mirrorAttempts = new Map();
let guestBudget = { day: "", started: 0 };
const mirrorCooldownMs = 120_000;
const mirrorRetryDelayMs = 1_000;

export class TryOnController {
  constructor({ prisma, config }) {
    this.prisma = prisma;
    this.mirrorKey = config.IKAWN_API_KEY;
    this.openAIKey = config.OPENAI_API_KEY;
    this.meter = new TryOnMeter(prisma, config);
    this.auth = new AuthServiceMiddleware(config);
  }

  async personalAccess(req, res, catalog = false) {
    res.set("Cache-Control", "no-store");
    const user = await this.prisma.user.findUnique({
      where: { id: req.userId },
      select: { is_verified: true, is_subscribed: true },
    });
    if (!user) return res.status(401).json({ message: "Sign in to use Personal Try On." });
    if (catalog && req.userType === CommonConstants.GUEST_USER_TYPE) {
      const subject = this.meter.guestSubject(req, res);
      if (await this.meter.guestExhausted(subject)) {
        return res.status(401).json({ code: "guest_trial_used", message: "Sign in to continue Try On." });
      }
      return this.mirrorKey ? res.json({ allowed: true }) : res.status(503).json({ code: "cloud_not_configured" });
    }
    if (!user.is_verified) return res.status(403).json({ message: "Verify your account to use Personal Try On." });
    if (!user.is_subscribed) {
      return res.status(402).json({ message: "Personal Try On requires an active subscription." });
    }
    if (req.query?.preview === "cloud" && !this.mirrorKey) {
      return res.status(503).json({ code: "cloud_not_configured" });
    }
    return res.json({ allowed: true });
  }

  async start(req, res) {
    res.set("Cache-Control", "no-store");
    if (req.userType === CommonConstants.GUEST_USER_TYPE) {
      return res.status(401).json({ message: "Sign in to use live try-on." });
    }
    const [user, product] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: req.userId },
        select: { is_verified: true, is_subscribed: true },
      }),
      this.prisma.inventory_item.findUnique({
        where: { id: req.params.productId },
        select: { lens_id: true, imageUrls: { select: { image_url: true } } },
      }),
    ]);
    if (!user) return res.status(401).json({ message: "Sign in to use live try-on." });
    if (!product || (!product.lens_id?.trim() && !product.imageUrls.some(image => image.image_url.trim()))) {
      return res.status(404).json({ message: "Live try-on is unavailable for this item." });
    }

    if (!user.is_verified) return res.status(403).json({ message: "Verify your account to use live try-on." });
    if (!user.is_subscribed) {
      return res.status(402).json({ code: "subscription_required", message: "Live try-on requires an active subscription." });
    }
    return res.json({ remaining: null });
  }

  async cleanGarmentPhoto(req, res) {
    res.set("Cache-Control", "no-store");
    if (!this.openAIKey) {
      return res.status(503).json({ message: "Garment cleanup requires OpenAI to be configured on the server." });
    }
    const user = await this.prisma.user.findUnique({
      where: { id: req.userId }, select: { is_verified: true, is_subscribed: true },
    });
    if (!user?.is_verified || !user.is_subscribed) {
      return res.status(403).json({ message: "Garment cleanup requires a verified subscriber account." });
    }

    const reader = req.raw.body?.getReader();
    if (!reader) return res.status(400).json({ message: "Choose a garment photo." });
    const chunks = [];
    let length = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > maxGarmentBytes) {
          await reader.cancel();
          return res.status(413).json({ message: "Choose a photo up to 12 MB." });
        }
        chunks.push(value);
      }
    } catch {
      return res.status(400).json({ message: "Could not read the garment upload." });
    } finally {
      reader.releaseLock();
    }

    const image = Buffer.concat(chunks, length);
    const now = Date.now();
    for (const [id, expiries] of cleanupAttempts) {
      const active = expiries.filter(expiry => expiry > now);
      if (active.length) cleanupAttempts.set(id, active);
      else cleanupAttempts.delete(id);
    }
    const recent = cleanupAttempts.get(req.userId) ?? [];
    if (recent.length >= 2) {
      return res.status(429).json({ message: "Please wait a minute before cleaning another photo." });
    }
    cleanupAttempts.set(req.userId, [...recent, now + 60_000]);

    try {
      const cleaned = await cleanProductImage(image, this.openAIKey, req.raw.signal, true);
      return res.json({ image: cleaned.toString("base64") });
    } catch (error) {
      if (error instanceof ProductImageCleanupError) return res.status(error.status).json({ message: error.message });
      return res.status(502).json({ message: "Could not clean the garment photo." });
    }
  }

  async createMirrorSession(req, res) {
    res.set("Cache-Control", "no-store");
    if (!this.mirrorKey) return res.status(503).json({ message: "Cloud Try On is not configured." });

    const key = req.headers["idempotency-key"];
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(key || "") || typeof req.body?.queue !== "boolean") {
      return res.status(400).json({ message: "Invalid cloud preview request." });
    }
    const productId = req.params.productId;
    const guest = Boolean(productId && req.userType === CommonConstants.GUEST_USER_TYPE);
    const [user, product] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: req.userId }, select: { is_verified: true, is_subscribed: true } }),
      productId ? this.prisma.inventory_item.findUnique({
        where: { id: productId },
        select: { imageUrls: { select: { image_url: true } } },
      }) : undefined,
    ]);
    if (!user) return res.status(401).json({ message: "Sign in to use Cloud Try On." });
    if (!guest && !user.is_verified) return res.status(403).json({ message: "Verify your account to use Cloud Try On." });
    if (!guest && !user.is_subscribed) return res.status(402).json({ message: "Cloud Try On requires an active subscription." });
    if (productId && !product?.imageUrls.some(image => image.image_url.trim())) {
      return res.status(404).json({ message: "This product has no reference image for Cloud Try On." });
    }

    // Scope upstream idempotency to this account and product. A caller cannot
    // retrieve another customer's queued or active session by guessing a key.
    const scopedKey = createHash("sha256").update(JSON.stringify([req.userId, productId, key])).digest("hex");
    const now = Date.now();
    const subject = guest ? this.meter.guestSubject(req, res) : "member:" + req.userId;
    const day = new Date(now).toISOString().slice(0, 10);
    if (guest && guestBudget.day !== day) guestBudget = { day, started: 0 };
    if (guest && guestBudget.started >= 20) return res.status(429).json({ message: "Guest previews are full today. Sign in to continue." });
    let allowance;
    try {
      const window = guest ? null : await this.meter.memberWindow(req.userId);
      if (!guest && !window) return res.status(402).json({ message: "An active plan is required for Try On." });
      allowance = await this.meter.reserve(scopedKey, subject, window);
    } catch {
      return res.status(503).json({ message: "Could not verify your Try On balance. Please try again." });
    }
    if (allowance.busy) return res.status(409).json({ message: "Your previous preview is still closing. Please try again shortly." });
    if (!allowance.remaining) return res.status(guest ? 401 : 429).json({
      code: guest ? "guest_trial_used" : "try_on_time_used",
      message: guest ? "Your free minute has been used. Sign in to continue Try On." : "Your daily or billing-period Try On time has been used.",
    });
    if (guest && !allowance.replay) guestBudget.started++;
    for (const [userId, entry] of mirrorAttempts) {
      if (entry.expires <= now) mirrorAttempts.delete(userId);
    }
    const previous = mirrorAttempts.get(req.userId);
    if (previous && previous.key === scopedKey && now - previous.last < mirrorRetryDelayMs) {
      res.set("Retry-After", String(Math.max(1, Math.ceil((previous.expires - now) / 1000))));
      return res.status(429).json({ message: "Please wait before starting another cloud preview." });
    }
    mirrorAttempts.set(req.userId, {
      key: scopedKey, queue: req.body.queue, last: now, expires: previous?.expires ?? now + mirrorCooldownMs,
    });

    try {
      const upstream = await fetch("https://api.ikawn.com/v1/sessions", {
        method: "POST",
        headers: { Authorization: "Bearer " + this.mirrorKey, "Content-Type": "application/json", "Idempotency-Key": scopedKey },
        body: JSON.stringify({ capability: "tryon", queue: guest ? false : req.body.queue }),
        signal: AbortSignal.timeout(20_000),
      });
      if ([200, 201, 202].includes(upstream.status)) {
        const session = await upstream.json();
        if (upstream.status === 200 && !session?.connection && session?.status !== "queued") {
          await this.meter.close(scopedKey, Number.isFinite(Number(session?.usage_seconds)) ? Math.ceil(Number(session.usage_seconds) * 1000) : allowance.remaining);
          return res.status(409).json({ code: "cloud_session_ended", message: "This cloud connection has ended. Please start a new preview." });
        }
        const providerId = session?.id ?? session?.session_id;
        if (typeof providerId === "string") {
          await this.meter.track(scopedKey, providerId);
          return res.status(upstream.status).json({ ...session, arfitt_remaining_ms: allowance.remaining });
        }
      }
      if (upstream.status === 402 || upstream.status === 429) await this.meter.close(scopedKey, 0);
      if (upstream.status === 402) return res.status(503).json({ message: "Cloud Try On is temporarily out of provider credits." });
      if (upstream.status === 429) return res.status(429).json({ message: "Cloud Try On is busy. Please try again shortly." });
    } catch {
      // Upstream response bodies and credentials must never be logged.
    }
    return res.status(502).json({ message: "Could not connect to Cloud Try On. Please try again." });
  }

  static registerRoutes(app) {
    const router = mountExpressController(app, context => new TryOnController(context));
    router.get(
      "/try-on/personal/access",
      (c, req, res, next) => {
        res.set("Cache-Control", "no-store");
        return c.auth.verifyToken([CommonConstants.REGISTERED_USER_TYPE], req, res, next);
      },
      (c, req, res) => c.personalAccess(req, res),
    );
    router.get("/try-on/catalog/access",
      (c, req, res, next) => c.auth.verifyToken([CommonConstants.REGISTERED_USER_TYPE, CommonConstants.GUEST_USER_TYPE], req, res, next),
      (c, req, res) => c.personalAccess(req, res, true));
    router.post(
      "/try-on/personal/clean-garment",
      { skipBodyParse: true },
      (c, req, res, next) => {
        res.set("Cache-Control", "no-store");
        return c.auth.verifyToken([CommonConstants.REGISTERED_USER_TYPE], req, res, next);
      },
      (c, req, res) => c.cleanGarmentPhoto(req, res),
    );
    for (const path of ["/try-on/ikawn-session", "/try-on/:productId/ikawn-session"]) {
      router.post(
        path,
        (c, req, res, next) => {
          res.set("Cache-Control", "no-store");
          const types = path.includes(":productId")
            ? [CommonConstants.REGISTERED_USER_TYPE, CommonConstants.GUEST_USER_TYPE]
            : [CommonConstants.REGISTERED_USER_TYPE];
          return c.auth.verifyToken(types, req, res, next);
        },
        (c, req, res) => c.createMirrorSession(req, res),
      );
    }
    router.post(
      "/try-on/:productId/start",
      (c, req, res, next) => c.auth.verifyToken([CommonConstants.REGISTERED_USER_TYPE], req, res, next),
      (c, req, res) => c.start(req, res),
    );
  }
}
