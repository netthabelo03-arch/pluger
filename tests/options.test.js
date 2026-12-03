// Sizes and options for products, and the bag keeping each choice apart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { optionKind, checkOptions, splitChoices, needsChoice, choiceText, choiceStock, hasChoiceStock, SHOE_SIZES } from '../src/market/options.js';
import { priceBag } from '../src/market/bag.js';
import { addToBag, setQty, removeFromBag } from '../src/market/bag.js';

test('clothing and shoes must list sizes; beauty choices are optional', () => {
  assert.equal(optionKind('clothing').required, true);
  assert.equal(optionKind('shoes').required, true);
  assert.equal(optionKind('beauty').required, false);
  assert.equal(optionKind('home'), null);
  assert.match(checkOptions('clothing', { values: [] }).error, /sizes you have/);
  assert.deepEqual(checkOptions('clothing', { values: ['L', 'S', 'M'], counts: { S: '1', M: '2', L: '0' } }).value, { label: 'Size', values: ['S', 'M', 'L'], stock: { S: 1, M: 2, L: 0 } }, 'kept in size order');
  assert.deepEqual(checkOptions('shoes', { values: ['UK 7', 'UK 6'], counts: { 'UK 6': '1', 'UK 7': '1' } }).value.values, ['UK 6', 'UK 7']);
  assert.equal(SHOE_SIZES[0], 'UK 3');
  assert.deepEqual(checkOptions('beauty', {}), { ok: true, value: null });
  assert.match(checkOptions('beauty', { label: 'Shade', values: [] }).error, /at least one shade/);
  assert.deepEqual(checkOptions('beauty', { label: 'Shade', values: ['Ivory', 'Caramel'], counts: { Ivory: '4', Caramel: '0' } }).value, { label: 'Shade', values: ['Ivory', 'Caramel'], stock: { Ivory: 4, Caramel: 0 } });
  assert.equal(checkOptions('home', { values: ['M'] }).value, null, 'other categories have no choices');
});

test('typed choices are cleaned', () => {
  assert.deepEqual(splitChoices(' Ivory, sand ,Sand,\n Caramel  brown ,'), ['Ivory', 'sand', 'Caramel brown']);
  assert.equal(needsChoice({ options: { label: 'Size', values: ['M'] } }), true);
  assert.equal(needsChoice({ options: null }), false);
  assert.equal(choiceText('Size', 'M'), 'Size: M');
  assert.equal(choiceText('Size', null), '');
});

test('the bag keeps each size as its own line', () => {
  const tee = { id: 'p1', stock: 10 };
  let { items } = addToBag([], tee, 1, 'M');
  ({ items } = addToBag(items, tee, 2, 'L'));
  ({ items } = addToBag(items, tee, 1, 'M'));
  assert.deepEqual(items, [{ productId: 'p1', qty: 2, choice: 'M' }, { productId: 'p1', qty: 2, choice: 'L' }]);
  assert.deepEqual(setQty(items, tee, 5, 'L').find((i) => i.choice === 'L').qty, 5);
  assert.deepEqual(removeFromBag(items, 'p1', 'M'), [{ productId: 'p1', qty: 2, choice: 'L' }]);
  const limit = addToBag(items, tee, 20, 'S');
  assert.equal(limit.added, 6, 'sizes share the stock: 10 in total');
});

test('sellers say how many they have in each size', () => {
  const r = checkOptions('clothing', { values: ['S', 'M', 'L'], counts: { S: '3', M: '0', L: '9' } });
  assert.equal(r.ok, true);
  assert.equal(r.total, 12, 'the product stock is the total');
  const missing = checkOptions('clothing', { values: ['S', 'M'], counts: { S: '3' } });
  assert.equal(missing.ok, false);
  assert.equal(missing.missing, 'M');
  assert.match(missing.error, /how many you have in size M/);
  assert.match(checkOptions('shoes', { values: ['UK 6'], counts: { 'UK 6': '2.5' } }).error, /whole number/);
  assert.match(checkOptions('shoes', { values: ['UK 6'], counts: { 'UK 6': '10000' } }).error, /whole number/);
  assert.match(checkOptions('beauty', { label: 'Shade', values: ['Ivory'], counts: {} }).error, /in shade Ivory/);
});

test('each size has its own stock in the bag', () => {
  const tee = { id: 'p1', stock: 5, options: { label: 'Size', values: ['S', 'M', 'L'], stock: { S: 1, M: 4, L: 0 } } };
  assert.equal(hasChoiceStock(tee), true);
  assert.equal(choiceStock(tee, 'S'), 1);
  assert.equal(choiceStock(tee, 'L'), 0);
  assert.equal(choiceStock({ id: 'old', stock: 7, options: { label: 'Size', values: ['M'] } }, 'M'), 7, 'older products share one count');
  let r = addToBag([], tee, 3, 'S');
  assert.equal(r.added, 1, 'only 1 in S');
  r = addToBag(r.items, tee, 1, 'S');
  assert.equal(r.added, 0);
  assert.equal(r.limit, 1);
  assert.equal(addToBag([], tee, 1, 'L').added, 0, 'L is sold out');
  assert.equal(setQty([{ productId: 'p1', qty: 1, choice: 'M' }], tee, 9, 'M')[0].qty, 4);
  const shop = { id: 's', name: 'S', status: 'approved' };
  const live = { ...tee, status: 'approved', hidden: false, price_cents: 100, shop };
  const bag = priceBag([{ productId: 'p1', qty: 3, choice: 'S' }, { productId: 'p1', qty: 1, choice: 'L' }], new Map([['p1', live]]));
  assert.equal(bag.groups[0].lines[0].qty, 1);
  assert.ok(bag.problems.some((p) => p.reason === 'less-stock' && /Only 1 left in size S/.test(p.text)));
  assert.ok(bag.problems.some((p) => p.reason === 'sold-out' && p.choice === 'L' && /Size L is sold out/.test(p.text)));
});
