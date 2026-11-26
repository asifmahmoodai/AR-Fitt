import test from 'node:test';
import assert from 'node:assert/strict';
import { curateApparel, normalizeSize } from '../usecases/inventory_item/CurateApparel.js';
const product = (id, name, sizes = ['Medium'], colors = []) => ({ id, name, sizes: sizes.map(size => ({ size })), colors: colors.map(color => ({ color })) });

test('a shortlist ranks actual scan matches rather than slicing the first catalogue entries', () => {
  const products = [
    product('wrong-size', 'Blue Shirt', ['Large'], ['Blue']),
    product('plain', 'Plain Black Shirt', ['M'], ['Black']),
    product('blue', 'Blue Shirt', ['Medium'], ['Blue']),
    product('green', 'Green Shirt', ['M'], ['Green']),
    product('white', 'White Shirt', ['M'], ['White']),
    product('navy', 'Navy Blue Shirt', ['M']),
    product('purple', 'Purple Shirt', ['M']),
  ];
  const result = curateApparel(products, { recommended_size: 'M', recommended_colors: 'Blue, Green, White', recommended_shirts: 'wrong-size, green, missing-id' });
  assert.equal(result.items.length, 4);
  assert.equal(result.items[0].id, 'green');
  assert.deepEqual(new Set(result.items.map(p => p.id)), new Set(['green', 'blue', 'white', 'navy']));
  assert.ok(result.items.every(p => p.matchReasons.includes('Available in M')));
  assert.deepEqual(curateApparel([...products].reverse(), { recommended_size: 'M', recommended_colors: 'Blue, Green, White', recommended_shirts: 'wrong-size, green, missing-id' }), result);
});
test('normalizes saved and catalogue sizes without confusing S with XS or M with numeric sizes', () => {
  assert.equal(normalizeSize('Extra Large'), 'XL'); assert.equal(normalizeSize('2XL'), 'XXL');
  const result = curateApparel([product('small', 'Small Blue', ['S']), product('xs', 'XS Blue', ['XS']), product('one', 'One Size Blue', ['One Size'])], { recommended_size: 'Small', recommended_colors: 'Blue' });
  assert.deepEqual(result.items.map(p => p.id), ['small', 'one']);
});
test('never pads sparse results with known size mismatches and never invents personalization without a scan', () => {
  const products = [product('one', 'Only Medium'), product('bad', 'Blue Large', ['Large']), product('unknown-size', 'Blue Unknown', [])];
  assert.equal(curateApparel(products, { recommended_size: 'M', recommended_colors: 'Blue' }).items.length, 1);
  assert.equal(curateApparel(products, { recommended_size: 'XL', recommended_colors: 'Blue' }).items.length, 0);
  assert.equal(curateApparel(products, null).items.length, 0);
});
test('uses actual colour fields and whole words, preserves determinism, and caps all requested limits at four', () => {
  const products = [product('threaded', 'Threaded Shirt'), ...Array.from({ length: 8 }, (_, i) => product(`blue-${i}`, `Style ${i}`, ['M'], ['Blue']))];
  const result = curateApparel(products, { recommended_size: 'M', recommended_colors: 'Red, Blue' }, 50);
  assert.equal(result.items.length, 4);
  assert.ok(result.items.every(p => p.id.startsWith('blue-')));
  assert.equal(result.items[0].matchReasons[1], 'Blue matches your recommended colours');
  assert.equal(result.eligibleCount, 9);
});
