import 'dotenv/config';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPrismaClient } from '../../infra/db/prismaClient.js';
import { seedDemoCatalogue } from './SeedCosmetics.js';

const jewelry = [
  {
    id: 'pearl-set', category: 'Sets', aisle: 'Coordinated necklace and earring sets.',
    name: 'Pearl Pendant and Earring Set', description: 'A gold-tone necklace with a round pearl pendant and two matching pearl drop earrings.',
    price: '24.00', size: 'Three-piece set', colors: [['Gold', '#bd9041'], ['Pearl White', '#f2e9d6']],
  },
  {
    id: 'heart-locket', category: 'Lockets', aisle: 'Pendant lockets with matching chains.',
    name: 'Gold Heart Locket', description: 'A polished gold-tone heart locket on a fine matching chain.',
    price: '19.00', size: '45 cm chain', colors: [['Gold', '#c89f4e']],
  },
  {
    id: 'earring-combination', category: 'Earrings Combination', aisle: 'Matching earring pairs and combinations.',
    name: 'Pearl Drop Earring Pair', description: 'Two gold-tone huggie hoops with small pearl drops.',
    price: '14.00', size: 'One pair', colors: [['Gold', '#bd9041'], ['Pearl White', '#f2e9d6']],
  },
];

const glasses = [
  { id: 'black-glasses', name: 'Matte Black Rectangle Frames', description: 'Softly rectangular matte black frames with clear demonstration lenses.', color: 'Black', hex: '#29292b', price: '32.00' },
  { id: 'brown-glasses', name: 'Warm Brown Round Frames', description: 'Round warm brown frames with clear demonstration lenses.', color: 'Brown', hex: '#59382c', price: '34.00' },
  { id: 'green-glasses', name: 'Forest Green Rectangle Frames', description: 'Softly rectangular forest green frames with clear demonstration lenses.', color: 'Green', hex: '#294e3b', price: '33.00' },
].map(({ color, hex, ...frame }) => ({
  ...frame, category: 'Optical Frames', aisle: 'Clear-lens frames available for suggestions and camera try-on.',
  size: 'One Size', colors: [[color, hex]],
}));

const fashionEyewear = [
  {
    id: 'white-narrow-sunglasses', name: 'Ivory Narrow Retro Sunglasses',
    description: 'A chunky ivory frame with narrow rectangular openings and dark smoke lenses.',
    category: 'Sunglasses', price: '29.00', colors: [['Ivory', '#f1eee8']],
    lensId: 'arfitt-eyewear:narrow,#f1eee8,dark,#202025',
  },
  {
    id: 'black-cat-eye-sunglasses', name: 'Black Cat-Eye Sunglasses',
    description: 'Glossy black upswept frames with dark smoke lenses.',
    category: 'Sunglasses', price: '31.00', colors: [['Black', '#19191c']],
    lensId: 'arfitt-eyewear:cat-eye,#19191c,dark,#201c22',
  },
  {
    id: 'black-optical-frames', name: 'Oversized Black Optical Frames',
    description: 'Tall, softly rectangular black frames with clear lenses.',
    category: 'Optical Frames', price: '34.00', colors: [['Black', '#111111']],
    lensId: 'arfitt-eyewear:optical,#111111,clear,#000000',
  },
  {
    id: 'burgundy-rectangle-frames', name: 'Burgundy Brow Rectangle Frames',
    description: 'Clear-lens rectangular glasses with a burgundy brow, dark lower rims, and slim metal temples.',
    category: 'Optical Frames', price: '34.00', colors: [['Espresso', '#1a1416'], ['Burgundy', '#5c1622']],
    lensId: 'arfitt-eyewear:burgundy-rectangle,#1a1416,clear,#000000,#5c1622',
    additionalPhotos: ['burgundy-rectangle-frames-angle'],
  },
].map(frame => ({ ...frame, aisle: 'Eyewear with camera try-on.', size: 'One Size' }));

export async function seedAccessories(prisma) {
  const photos = new URL('./accessory-images/', import.meta.url);
  const withPreview = products => products.map(product => ({ ...product, lensId: `local-accessory:${product.id}` }));
  await seedDemoCatalogue(prisma, 'jewelry', withPreview(jewelry), photos);
  await seedDemoCatalogue(prisma, 'glasses', [...withPreview(glasses), ...fashionEyewear], photos);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const prisma = buildPrismaClient();
  try {
    await seedAccessories(prisma);
    console.log('Jewelry and glasses demo catalogues are ready.');
  } finally {
    await prisma.$disconnect();
  }
}
