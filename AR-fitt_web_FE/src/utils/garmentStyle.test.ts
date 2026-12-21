import * as T from 'three';
import { canUseStandardPhotoShirt, getDressNeckline, getGarmentStyle, isShortSleeve, reshapeShirtAsFrock, reshapeStandardUpperBody } from './garmentStyle';

test.each([
  ['Flowers Jacket', 'Apparel', 'jacket'],
  ['Zip-through', 'Outerwear', 'jacket'],
  ['Child Winter Shirt', 'Shirts', 'sweatshirt'],
  ['Classic Crew Neck', 'Apparel', 'sweatshirt'],
  ['Children Pink Shirt', 'Round-neck Shirts', 'tee'],
  ['Round-neck Shirt', 'Under Shirts', 'tee'],
  ['Lines Dress Shirt', 'Apparel', 'shirt'],
  ['Classic Cotton T-Shirt', 'Apparel', 'tee'],
  ['Wild Shark Shirt', 'Shirts', 'tee'],
  ['Velvet T-Shirt', 'T-Shirts', 'stand collar'],
  ['Cotton Mandarin Collar Shirt', 'Apparel', 'stand collar'],
  ['Solid Ivory Crew-Neck Tee', 'T-Shirts', 'tee'],
  ['Check T-Shirt', 'T-Shirts', 'shirt'],
  ['V-neck Shirt', 'Shirts', 'open neck'],
  ['Cotton Split Neck', 'Apparel', 'open neck'],
  ['Cotton Top', 'Henleys', 'open neck'],
  ['Long Kurta', 'Apparel', 'open neck'],
])('routes %s in %s to the %s fit', (name, category, style) => {
  expect(getGarmentStyle(name, category)).toBe(style);
});


test('an ordinary tee uses short sleeves even when the photo includes a model’s arms', () => {
  expect(isShortSleeve('Classic Cotton T-Shirt', 'tee', 'long')).toBe(true);
  expect(isShortSleeve('Long Sleeve Cotton Tee', 'tee', 'short')).toBe(false);
  expect(isShortSleeve('Short Sleeve Oxford', 'shirt', 'long')).toBe(true);
  expect(isShortSleeve('Children Pink Shirt', 'tee', 'long')).toBe(false);
  expect(isShortSleeve('Cotton T-Shirt', 'tee', 'long')).toBe(true);
  expect(isShortSleeve('Relaxed Fit T-Shirt', 'tee', 'long')).toBe(true);
  expect(isShortSleeve('Everyday Tee, Navy', 'tee', 'long')).toBe(true);
  expect(isShortSleeve('Checkers Shirt', 'shirt', 'long')).toBe(true);
  expect(isShortSleeve('Wool Shirt', 'tee', 'short')).toBe(false);
  expect(isShortSleeve('Funky Disco T-Shirt', 'shirt', 'short')).toBe(false);
  expect(isShortSleeve('Cotton Tunic', 'open neck', 'short')).toBe(true);
  expect(isShortSleeve('Cotton Jacket', 'jacket', 'short')).toBe(true);
});


test.each(['tee', 'sweatshirt', 'jacket'] as const)('the %s collar adjustment preserves the garment geometry and sleeve vertices', style => {
  const geometry = new T.BufferGeometry();
  const position = new T.Float32BufferAttribute([0, .85, .15, .48, .68, .12, 0, .28, .25], 3);
  geometry.setAttribute('position', position);
  geometry.setIndex([0, 1, 2]);
  const garment = new T.SkinnedMesh(geometry, new T.MeshStandardMaterial());
  reshapeStandardUpperBody(garment, style);
  expect(garment.geometry).toBe(geometry);
  expect(position.getY(0)).toBeLessThan(.85);
  expect(position.getY(0)).toBeGreaterThan(.63);
  expect(position.getY(1)).toBeCloseTo(.68);
  expect(position.getY(2)).toBeCloseTo(.28);
  expect(Array.from(geometry.getIndex()!.array)).toEqual([0, 1, 2]);
});

test('the relaxed collared fit lowers the neckline and gives the hem room without moving the sleeves', () => {
  const geometry = new T.BufferGeometry();
  const positions = new T.Float32BufferAttribute([0, .92, .14, 0, .78, .14, .29, -.8, .15, .60, -.8, .10], 3);
  geometry.setAttribute('position', positions);
  geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4, 0, 0, 0], 4));
  geometry.setAttribute('skinWeight', new T.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  geometry.setIndex([0, 1, 2, 1, 3, 2]);
  const mesh = new T.SkinnedMesh(geometry, new T.MeshStandardMaterial());

  reshapeStandardUpperBody(mesh, 'sweatshirt', false, true);

  expect(positions.getY(0)).toBeLessThan(.64);
  expect(positions.getY(0)).toBeGreaterThan(positions.getY(1));
  expect(positions.getX(2)).toBeCloseTo(.29 * 1.21);
  expect(positions.getX(3)).toBeCloseTo(.60);
  geometry.dispose();
  mesh.material.dispose();
});

test('the open neckline lowers the front center further than the back without changing the shoulder', () => {
  const geometry = new T.BufferGeometry();
  const position = new T.Float32BufferAttribute([0, .85, .18, 0, .85, -.18, .48, .68, .12], 3);
  geometry.setAttribute('position', position);
  const garment = new T.SkinnedMesh(geometry, new T.MeshStandardMaterial());
  reshapeStandardUpperBody(garment, 'open neck');
  expect(position.getY(0)).toBeLessThan(position.getY(1) - .1);
  expect(position.getY(1)).toBeLessThan(.60);
  expect(position.getY(2)).toBeCloseTo(.68);
});

test('shirt-based frock retains the authored shoulder and cuff while lengthening the hem', () => {
  const geometry = new T.BufferGeometry();
  const positions = new T.Float32BufferAttribute([.42, .58, 0, .62, -.71, 0, .32, -.92, .16, .03, .87, .02], 3);
  geometry.setAttribute('position', positions);
  geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute([4, 2, 0, 0, 5, 6, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0], 4));
  geometry.setAttribute('skinWeight', new T.Float32BufferAttribute([.8, .2, 0, 0, .8, .2, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  reshapeShirtAsFrock(new T.SkinnedMesh(geometry, new T.MeshStandardMaterial()));
  expect(positions.getY(0)).toBeCloseTo(.58);
  expect(positions.getY(1)).toBeCloseTo(-.71);
  expect(positions.getY(2)).toBeCloseTo(-1.56);
  expect(positions.getY(3)).toBeLessThan(.615);
});

test('photo-confirmed long sleeves can use the standard shirt fit without altering explicit necklines', () => {
  expect(canUseStandardPhotoShirt(getGarmentStyle('Shirt1', 'T-Shirts'), 'Shirt1 T-Shirts', 'long')).toBe(true);
  expect(canUseStandardPhotoShirt('tee', 'Round-neck shirt', 'long')).toBe(false);
  expect(canUseStandardPhotoShirt('tee', 'Short-sleeve shirt', 'long')).toBe(false);
  expect(canUseStandardPhotoShirt('jacket', 'Jacket', 'long')).toBe(false);
  expect(canUseStandardPhotoShirt('shirt', 'Wild Shark Shirt', 'short')).toBe(false);
});

test('the dress category uses a collar only when the style calls for one', () => {
  expect(getDressNeckline('Frok3', 'Dresses')).toBe('open neck');
  expect(getDressNeckline('Plaid Shirt Dress', 'Dresses')).toBe('shirt');
  expect(getDressNeckline('Crew-neck dress', 'Dresses')).toBe('tee');
  expect(getDressNeckline('Mandarin Collar Dress', 'Dresses')).toBe('stand collar');
  expect(getDressNeckline('Shirt dress', 'Dresses', 'open neck')).toBe('open neck');
});

test('the collared dress keeps the shirt collar and shoulder and extends below the waist', () => {
  const geometry = new T.BufferGeometry();
  const positions = new T.Float32BufferAttribute([.42,.58,0,.62,-.71,0,.32,-.92,.16,.03,.87,.02], 3);
  geometry.setAttribute('position', positions);
  geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute([4,2,0,0,5,6,0,0,0,0,0,0,3,0,0,0], 4));
  geometry.setAttribute('skinWeight', new T.Float32BufferAttribute([.8,.2,0,0,.8,.2,0,0,1,0,0,0,1,0,0,0], 4));
  geometry.setIndex([0,1,2,0,2,3]);
  const mesh = new T.SkinnedMesh(geometry, new T.MeshStandardMaterial());
  reshapeShirtAsFrock(mesh, 'shirt', .55);
  expect(positions.getY(0)).toBeCloseTo(.58);
  expect(positions.getY(1)).toBeCloseTo(-.71);
  expect(positions.getY(2)).toBeCloseTo(-2.08);
  expect(positions.getY(3)).toBeCloseTo(.87);
  geometry.dispose();
  mesh.material.dispose();
});
