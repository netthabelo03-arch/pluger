// Sizes and options for products, and the bag keeping each choice apart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { optionKind, checkOptions, splitChoices, needsChoice, choiceText, SHOE_SIZES } from '../src/market/options.js';
import { addToBag, setQty, removeFromBag } from '../src/market/bag.js';

test('clothing and shoes must list sizes; beauty choices are optional', () => {
  assert.equal(optionKind('clothing').required, true);
  assert.equal(optionKind('shoes').required, true);
  assert.equal(optionKind('beauty').required, false);
  assert.equal(optionKind('home'), null);
  assert.match(checkOptions('clothing', { values: [] }).error, /sizes you have/);
  assert.deepEqual(checkOptions('clothing', { values: ['L', 'S', 'M'] }).value, { label: 'Size', values: ['S', 'M', 'L'] }, 'kept in size order');
  assert.deepEqual(checkOptions('shoes', { values: ['UK 7', 'UK 6'] }).value.values, ['UK 6', 'UK 7']);
  assert.equal(SHOE_SIZES[0], 'UK 3');
  assert.deepEqual(checkOptions('beauty', {}), { ok: true, value: null });
  assert.match(checkOptions('beauty', { label: 'Shade', values: [] }).error, /at least one shade/);
  assert.deepEqual(checkOptions('beauty', { label: 'Shade', values: ['Ivory', 'Caramel'] }).value, { label: 'Shade', values: ['Ivory', 'Caramel'] });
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
