import { jwtVerify } from 'jose';
import { mountExpressController } from '../../hono/expressCompat.js';
import { CommonConstants } from '../../../infra/utils/common/Constants.js';
import { curateApparel, normalizeSize, recommendationValues } from '../../../usecases/inventory_item/CurateApparel.js';

export class RecommendationController {
  constructor(context) { this.prisma = context.prisma; this.config = context.config; }
  async list(req, res) {
    res.set('Cache-Control', 'no-store');
    let userId;
    try {
      const { payload } = await jwtVerify(req.headers.authorization?.replace(/^Bearer /, '') || '', new TextEncoder().encode(this.config.SIGN_ACCESS_TOKEN_PRIVATE_KEY), {
        issuer: this.config.SERVER_HOST_URL, audience: this.config.ALLOWED_ORIGIN_URL,
        algorithms: [CommonConstants.JWT_TOKEN_ALGORITHM],
      });
      if (!payload.sub || ![CommonConstants.REGISTERED_USER_TYPE, CommonConstants.GUEST_USER_TYPE].includes(payload.userType)) throw new Error('Invalid session');
      userId = payload.sub;
    } catch { return res.status(401).json({ message: 'Please sign in or continue as a guest to view your recommendations.' }); }
    const categoryId = req.query.categoryID;
    if (!categoryId || categoryId.length > 100) return res.status(400).json({ message: 'Please select an apparel category.' });
    try {
      const [category, user, profile] = await Promise.all([
        this.prisma.inventory_category.findUnique({ where: { id: categoryId }, select: { type: true } }),
        this.prisma.user.findUnique({ where: { id: userId }, select: { gender: true } }),
        this.prisma.user_body_image.findUnique({ where: { user_id: userId }, select: { recommended_size: true, recommended_colors: true, recommended_shirts: true } }),
      ]);
      if (!user) return res.status(401).json({ message: 'Your session is no longer available. Please continue as a guest or sign in again.' });
      if (category?.type.toLowerCase() !== 'apparel') return res.status(400).json({ message: 'Please select an apparel category.' });
      const gender = user.gender?.toLowerCase();
      const products = await this.prisma.inventory_item.findMany({
        where: { category_id: categoryId, ...(['male', 'female'].includes(gender) ? { OR: [{ gender: null }, { gender: '' }, { gender: { in: [gender, 'unisex', 'any'], mode: 'insensitive' } }] } : {}) },
        include: { colors: true, sizes: true, imageUrls: true },
      });
      const usableProfile = profile && normalizeSize(profile.recommended_size) ? profile : null;
      const { items, eligibleCount } = curateApparel(products, usableProfile);
      return res.json({
        data: items.map(p => ({ id: p.id, categoryID: p.category_id, name: p.name, brand: p.brand, description: p.description,
          price: p.price, currency: p.currency, lensId: p.lens_id, gender: p.gender,
          itemColors: p.colors.map(c => ({ id: c.id, color: c.color, colorHex: c.color_hex })),
          itemSizes: p.sizes.map(s => ({ id: s.id, size: s.size })),
          itemImagesURLs: p.imageUrls.map(i => ({ id: i.id, imageURL: i.image_url })), matchReasons: p.matchReasons,
        })),
        hasProfile: Boolean(usableProfile), limit: 4, eligibleCount,
        profile: usableProfile ? { size: usableProfile.recommended_size, colors: recommendationValues(usableProfile.recommended_colors) } : null,
      });
    } catch (error) {
      console.error('Recommendation lookup failed:', error.code || error.name);
      return res.status(500).json({ message: 'Unable to load your suggestions. Please try again.' });
    }
  }
  static registerRoutes(app) {
    const router = mountExpressController(app, c => new RecommendationController(c));
    router.get('/recommendations', (c, req, res) => c.list(req, res));
  }
}
