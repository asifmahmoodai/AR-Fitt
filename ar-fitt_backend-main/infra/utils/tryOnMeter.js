import { createHmac, timingSafeEqual } from "node:crypto";

const guestCookie = "arfitt_guest_meter";
const providerBase = "https://api.ikawn.com/v1/sessions/";
const finished = new Set(["ended", "expired", "failed", "cancelled", "canceled"]);

export class TryOnMeter {
  constructor(prisma, config) {
    this.db = prisma;
    this.config = config;
  }

  guestSubject(req, res) {
    const secret = this.config.SIGN_ACCESS_TOKEN_PRIVATE_KEY;
    const cookie = (req.headers?.cookie ?? "").split(";").map(part => part.trim())
      .find(part => part.startsWith(guestCookie + "="))?.slice(guestCookie.length + 1);
    const [id, signature] = (cookie ?? "").split(".");
    const sign = value => createHmac("sha256", secret).update(value).digest("hex");
    if (/^[a-f0-9-]{36}$/i.test(id) && /^[a-f0-9]{64}$/.test(signature ?? "") &&
      timingSafeEqual(Buffer.from(signature), Buffer.from(sign(id)))) return "guest:" + id;
    res.set("Set-Cookie", guestCookie + "=" + req.userId + "." + sign(req.userId) +
      "; Max-Age=31536000; Path=/try-on; HttpOnly; SameSite=Lax" + (req.raw?.url?.startsWith("https://") ? "; Secure" : ""));
    return "guest:" + req.userId;
  }

  async memberWindow(userId) {
    const record = await this.db.user_subscription.findUnique({ where: { user_id: userId } });
    if (!record) return null;
    const reply = await fetch("https://api.stripe.com/v1/subscriptions/" + encodeURIComponent(record.subscription_id), {
      headers: { Authorization: "Bearer " + this.config.PAYMENT_SERVICE_API_KEY },
      signal: AbortSignal.timeout(8000),
    });
    if (!reply.ok) throw new Error("Could not verify the subscription allowance.");
    const subscription = await reply.json();
    const item = subscription.items?.data?.[0];
    const recurring = item?.price?.recurring;
    const months = recurring?.interval === "year" ? 12 * recurring.interval_count
      : recurring?.interval === "month" ? recurring.interval_count : 0;
    const start = item?.current_period_start ?? subscription.current_period_start;
    if (!["active", "trialing"].includes(subscription.status) || ![1, 3, 12].includes(months) || !Number.isFinite(start)) return null;
    return { start: new Date(start * 1000), total: months * 600_000 };
  }

  async provider(id, end = false) {
    const reply = await fetch(providerBase + encodeURIComponent(id) + (end ? "/end" : ""), {
      method: end ? "POST" : "GET",
      headers: { Authorization: "Bearer " + this.config.IKAWN_API_KEY },
      signal: AbortSignal.timeout(8000),
    });
    if (!reply.ok) throw new Error("iKawn usage not confirmed.");
    return reply.json();
  }

  async reconcile(row) {
    if (!row.provider_id) {
      if (Date.now() - row.started_at.getTime() > 90_000) await this.close(row.id, row.reserved_ms);
      return;
    }
    const receipt = await this.provider(row.provider_id);
    const seconds = Number(receipt.usage_seconds);
    if (finished.has(receipt.status)) {
      await this.close(row.id, receipt.usage_seconds != null && Number.isFinite(seconds) ? Math.ceil(seconds * 1000) : row.reserved_ms);
      return;
    }
    if (seconds * 1000 >= row.reserved_ms || Date.now() - row.started_at.getTime() > 330_000 + row.reserved_ms) {
      const result = await this.provider(row.provider_id, true);
      if (finished.has(result.status)) {
        const used = Number(result.usage_seconds);
        await this.close(row.id, result.usage_seconds != null && Number.isFinite(used) ? Math.ceil(used * 1000) : row.reserved_ms);
      }
    }
  }

  async close(id, used) {
    await this.db.$executeRaw`UPDATE try_on_meter_session SET used_ms = ${Math.max(0, used)} WHERE id = ${id} AND used_ms IS NULL`;
  }

  async guestExhausted(subject) {
    const [balance] = await this.db.$queryRaw`
      SELECT COALESCE(SUM(used_ms), 0)::int AS used FROM try_on_meter_session WHERE subject = ${subject}
    `;
    return balance.used >= 60_000;
  }

  async reserve(id, subject, window) {
    const [open] = await this.db.$queryRaw`SELECT * FROM try_on_meter_session WHERE subject = ${subject} AND used_ms IS NULL`;
    if (open) {
      if (open.id === id) return { remaining: open.reserved_ms, replay: true };
      await this.reconcile(open);
      const [pending] = await this.db.$queryRaw`SELECT id FROM try_on_meter_session WHERE id = ${open.id} AND used_ms IS NULL`;
      if (pending) return { busy: true };
    }
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const start = window?.start ?? new Date(0);
    return this.db.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${subject}))`;
      const [sum] = await tx.$queryRaw`
        SELECT COALESCE(SUM(used_ms) FILTER (WHERE started_at >= ${start}),0)::int AS period,
               COALESCE(SUM(used_ms) FILTER (WHERE started_at >= ${today}),0)::int AS daily
        FROM try_on_meter_session WHERE subject = ${subject}
      `;
      const remaining = window ? Math.min(window.total - sum.period, 120_000 - sum.daily) : 60_000 - sum.period;
      if (remaining <= 0) return { remaining: 0 };
      const created = await tx.$executeRaw`
        INSERT INTO try_on_meter_session (id, subject, reserved_ms) VALUES (${id}, ${subject}, ${remaining})
        ON CONFLICT DO NOTHING
      `;
      return created ? { remaining } : { busy: true };
    });
  }

  async track(id, providerId) {
    await this.db.$executeRaw`UPDATE try_on_meter_session SET provider_id = ${providerId} WHERE id = ${id} AND used_ms IS NULL`;
    this.watch(id);
  }

  watch(id, attempt = 0) {
    if (attempt >= 180) return;
    setTimeout(async () => {
      try {
        const [row] = await this.db.$queryRaw`SELECT * FROM try_on_meter_session WHERE id = ${id} AND used_ms IS NULL`;
        if (!row) return;
        await this.reconcile(row);
      } catch {
        // A transient provider error must not release the reservation.
      }
      this.watch(id, attempt + 1);
    }, 3000).unref();
  }
}
