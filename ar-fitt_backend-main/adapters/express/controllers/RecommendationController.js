import { jwtVerify } from 'jose';
import { mountExpressController } from '../../hono/expressCompat.js';
import { CommonConstants } from '../../../infra/utils/common/Constants.js';
import { curateApparel, normalizeSize, recommendationValues } from '../../../usecases/inventory_item/CurateApparel.js';

const pantsCategories = ['pants', 'trousers', 'slacks'];
const jeansCategories = ['jeans', 'denim jeans'];
const apparelInterests = new Map([
  ['apparels-Outwear', ['outerwear', 'outwear', 'jackets', 'warsaw jackets', 'hoodies', 'zipper hoodies', 'coats']],
  ['apparels-Tops', ['tops', 'shirts', 't-shirts', 'casual shirts', 'dress shirts', 'round-neck shirts', 'under shirts', 'blouses']],
  ['apparels-Pants', pantsCategories],
  ['apparels-Jeans', [...jeansCategories, ...pantsCategories]],
]);

function matchesInterest(interest, product) {
  const isDenim = /\b(?:jeans?|denim)\b/i.test(product.name);
  if (interest === 'apparels-Jeans') return jeansCategories.includes(product.category.name.trim().toLowerCase()) || isDenim;
  if (interest === 'apparels-Pants') return !isDenim;
  return true;
}

export class RecommendationController {
  constructor(context) { this.prisma = context.prisma; this.config = context.config; }
  async getUserId(req) {
    try {
      const { payload } = await jwtVerify(req.headers.authorization?.replace(/^Bearer /, '') || '', new TextEncoder().encode(this.config.SIGN_ACCESS_TOKEN_PRIVATE_KEY), {
        issuer: this.config.SERVER_HOST_URL, audience: this.config.ALLOWED_ORIGIN_URL,
        algorithms: [CommonConstants.JWT_TOKEN_ALGORITHM],
      });
      if (!payload.sub || ![CommonConstants.REGISTERED_USER_TYPE, CommonConstants.GUEST_USER_TYPE].includes(payload.userType)) return null;
      return payload.sub;
    } catch { return null; }
  }
  async scanStatus(req, res) {
    res.set('Cache-Control', 'no-store');
    const userId = await this.getUserId(req);
    if (!userId) return res.status(401).json({ message: 'Please sign in or continue as a guest to check your scan.' });
    try {
      const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { is_body_scanned: true } });
      if (!user) return res.status(401).json({ message: 'Your session is no longer available. Please continue as a guest or sign in again.' });
      const profile = await this.prisma.user_body_image.findUnique({ where: { user_id: userId }, select: { recommended_size: true } });
      return res.json({
        hasSavedScan: Boolean(profile || user.is_body_scanned),
        hasProfile: Boolean(normalizeSize(profile?.recommended_size)),
      });
    } catch (error) {
      console.error('Body scan status lookup failed:', error.code || error.name);
      return res.status(500).json({ message: 'Unable to check whether you have a saved body scan.' });
    }
  }
  async list(req, res) {
    res.set('Cache-Control', 'no-store');
    const userId = await this.getUserId(req);
    if (!userId) return res.status(401).json({ message: 'Please sign in or continue as a guest to view your recommendations.' });
    const { categoryID: categoryId, interest } = req.query;
    const interestCategories = apparelInterests.get(interest);
    const glassesInterest = interest === 'accessories-Glasses';
    if (interest ? !interestCategories && !glassesInterest : !categoryId || categoryId.length > 100) {
      return res.status(400).json({ message: 'Please select an apparel or glasses category.' });
    }
    try {
      const [category, user, profile] = await Promise.all([
        interest ? null : this.prisma.inventory_category.findUnique({ where: { id: categoryId }, select: { type: true } }),
        this.prisma.user.findUnique({ where: { id: userId }, select: { gender: true, is_body_scanned: true } }),
        this.prisma.user_body_image.findUnique({ where: { user_id: userId }, select: { recommended_size: true, recommended_colors: true, recommended_shirts: true } }),
      ]);
      if (!user) return res.status(401).json({ message: 'Your session is no longer available. Please continue as a guest or sign in again.' });
      const categoryType = category?.type.toLowerCase();
      if (!interest && !['apparel', 'glasses'].includes(categoryType)) return res.status(400).json({ message: 'Please select an apparel or glasses category.' });
      const glasses = glassesInterest || categoryType === 'glasses';
      const usableProfile = profile && normalizeSize(profile.recommended_size) ? profile : null;
      const browseCatalogue = Boolean(interest) && !usableProfile && req.query.browseWithoutProfile === 'true';
      const categoryFilter = glassesInterest ? { category: { type: { equals: 'glasses', mode: 'insensitive' } } }
        : interestCategories ? { category: {
        type: { equals: 'apparel', mode: 'insensitive' },
        name: { in: interestCategories, mode: 'insensitive' },
      } } : { category_id: categoryId };
      const gender = user.gender?.toLowerCase();
      // Prisma loads the included relations through separate queries. Keep those
      // reads on one connection instead of opening multiple pooled connections.
      const products = usableProfile || browseCatalogue ? await this.prisma.$transaction(tx => tx.inventory_item.findMany({
        where: { ...categoryFilter, ...(usableProfile && ['male', 'female'].includes(gender) ? { OR: [{ gender: null }, { gender: '' }, { gender: { in: [gender, 'unisex', 'any'], mode: 'insensitive' } }] } : {}) },
        include: { colors: true, sizes: true, imageUrls: true, ...(interestCategories ? { category: { select: { name: true } } } : {}) },
      })) : [];
      const eligibleProducts = interestCategories ? products.filter(product => matchesInterest(interest, product)) : products;
      const rankingProfile = glasses && usableProfile
        ? { ...usableProfile, recommended_size: null, recommended_shirts: null }
        : usableProfile;
      const limit = glasses ? 2 : 4;
      const { items, eligibleCount } = browseCatalogue
        ? { items: eligibleProducts, eligibleCount: eligibleProducts.length }
        : curateApparel(eligibleProducts, rankingProfile, limit);
      return res.json({
        data: items.map(p => ({ id: p.id, categoryID: p.category_id, name: p.name, brand: p.brand, description: p.description,
          price: p.price, currency: p.currency, lensId: p.lens_id, gender: p.gender,
          itemColors: p.colors.map(c => ({ id: c.id, color: c.color, colorHex: c.color_hex })),
          itemSizes: p.sizes.map(s => ({ id: s.id, size: s.size })),
          itemImagesURLs: p.imageUrls.map(i => ({ id: i.id, imageURL: i.image_url })), matchReasons: p.matchReasons,
        })),
        hasSavedScan: Boolean(profile || user.is_body_scanned),
        view: browseCatalogue ? 'catalogue' : 'recommendations',
        hasProfile: Boolean(usableProfile), limit, eligibleCount,
        profile: usableProfile ? { size: glasses ? null : usableProfile.recommended_size, colors: recommendationValues(usableProfile.recommended_colors) } : null,
      });
    } catch (error) {
      console.error('Recommendation lookup failed:', error.code || error.name);
      return res.status(500).json({ message: 'Unable to load your suggestions. Please try again.' });
    }
  }
  static registerRoutes(app) {
    const router = mountExpressController(app, c => new RecommendationController(c));
    router.get('/recommendations', (c, req, res) => c.list(req, res));
    router.get('/recommendations/scan-status', (c, req, res) => c.scanStatus(req, res));
  }
}
