import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPrismaClient } from '../../infra/db/prismaClient.js';

const cosmetics = [
  {
    id: 'eye-makeup', category: 'Eye Makeup', aisle: 'Eyeshadow palettes and eye makeup.',
    name: 'Warm Neutrals Eyeshadow Palette', description: 'Four buildable shades in champagne, taupe, bronze and deep brown, with matte and shimmer finishes.',
    price: '14.00', size: '4 x 1.5 g', colors: [['Champagne', '#e6c9a6'], ['Taupe', '#9b8174'], ['Bronze', '#ad6f45'], ['Deep Brown', '#563528']],
  },
  {
    id: 'foundation', category: 'Foundation', aisle: 'Face base products for an even finish.',
    name: 'Warm Beige Liquid Foundation', description: 'A warm beige liquid foundation in a pump bottle, with buildable coverage and a natural-looking finish.',
    price: '18.00', size: '30 mL', colors: [['Warm Beige', '#c5946f']],
  },
  {
    id: 'lipstick', category: 'Lipstick', aisle: 'Lip color in everyday and occasion shades.',
    name: 'Dusty Rose Satin Lipstick', description: 'A muted rose lipstick with a smooth satin finish in a twist-up tube.',
    price: '9.00', size: '3.5 g', colors: [['Dusty Rose', '#ad6577']],
  },
  {
    id: 'hair-color', category: 'Hair Color', aisle: 'Hair colour products organised by shade.',
    name: 'Chestnut Brown Hair Color', description: 'A warm chestnut brown hair color kit with a rich, natural-looking shade.',
    price: '12.00', size: '1 kit', colors: [['Chestnut Brown', '#693d2b']],
  },
];

export async function seedDemoCatalogue(prisma, type, products, images) {
  const inventory = await Promise.all(products.map(async product => ({
    ...product,
    images: await Promise.all([product.id, ...(product.additionalPhotos ?? [])].map(async name => ({
      id: randomUUID(),
      bytes: await readFile(new URL(`${name}.jpg`, images)),
    }))),
  })));

  await prisma.$transaction(async tx => {
    const now = new Date();
    for (const product of inventory) {
      const category = await tx.inventory_category.findFirst({
        where: { name: { equals: product.category, mode: 'insensitive' }, type },
      }) ?? await tx.inventory_category.upsert({
        where: { id: `demo-${type}-category-${product.id}` },
        update: {},
        create: { id: `demo-${type}-category-${product.id}`, name: product.category, description: product.aisle, type, created_at: now },
      });

      const itemId = `demo-${type}-${product.id}`;
      await tx.inventory_item.upsert({
        where: { id: itemId },
        update: {},
        create: {
          id: itemId,
          category: { connect: { id: category.id } },
          name: product.name,
          brand: 'ARFitt Demo',
          price: product.price,
          currency: 'gbp',
          description: product.description,
          lens_id: product.lensId || '',
          gender: 'unisex',
          colors: { create: product.colors.map(([color, color_hex]) => ({ id: randomUUID(), color, color_hex })) },
          sizes: { create: { id: randomUUID(), size: product.size } },
          images: { create: product.images.map(({ id, bytes }) => ({ id, image: bytes, created_at: now })) },
          imageUrls: { create: product.images.map(({ id }) => ({ id, image_url: `/itemImage/${itemId}/${id}` })) },
        },
      });
    }
  }, { timeout: 20000 });
}

export function seedCosmetics(prisma) {
  return seedDemoCatalogue(prisma, 'cosmetics', cosmetics, new URL('./cosmetics-images/', import.meta.url));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const prisma = buildPrismaClient();
  try {
    await seedCosmetics(prisma);
    console.log('Cosmetics demo catalogue is ready.');
  } finally {
    await prisma.$disconnect();
  }
}
