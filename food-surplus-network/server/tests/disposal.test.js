/**
 * Unit tests for the food-recovery hierarchy decision function.
 * Run: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideDisposal, DISPOSAL_HIERARCHY } from '../src/services/disposal.js';

test('good-condition cooked food in bulk goes to animal feed first', () => {
  const plan = decideDisposal({ category: 'cooked', quantityKg: 8, condition: 'good' });
  assert.equal(plan.method, 'animal_feed');
  assert.equal(plan.hierarchyRank, 1);
  assert.equal(plan.method, 'animal_feed');
  assert.equal(plan.estimatedKg, 8);
  assert.ok(plan.co2eAvoidedKg > 0);
  assert.ok(plan.instructions.length >= 3);
  assert.ok(plan.dueInHours > 0);
  assert.equal(plan.condition, 'good');
});

test('small quantities skip animal feed', () => {
  const plan = decideDisposal({ category: 'cooked', quantityKg: 0.5, condition: 'good' });
  assert.notEqual(plan.method, 'animal_feed');
});

test('dairy and beverages go to biogas', () => {
  assert.equal(decideDisposal({ category: 'dairy', quantityKg: 5, condition: 'good' }).method, 'biogas');
  assert.equal(decideDisposal({ category: 'beverages', quantityKg: 5, condition: 'good' }).method, 'biogas');
});

test('produce goes to compost', () => {
  assert.equal(decideDisposal({ category: 'produce', quantityKg: 1, condition: 'good' }).method, 'compost');
});

test('packaged food with packaging is segregated for recycling', () => {
  const plan = decideDisposal({ category: 'packaged', quantityKg: 4, condition: 'good', packaging: 'sealed' });
  assert.equal(plan.method, 'recycle_packaging');
  assert.equal(plan.estimatedKg, 4); // full weight is reported; only the packaging share is recycled
  assert.ok(Math.abs(plan.co2eAvoidedKg - 0.72) < 1e-9);
});

test('contaminated food always goes to landfill', () => {
  for (const category of ['cooked', 'produce', 'dairy', 'packaged', 'bakery']) {
    const plan = decideDisposal({ category, quantityKg: 10, condition: 'contaminated', packaging: 'sealed' });
    assert.equal(plan.method, 'landfill', category);
    assert.equal(plan.co2eAvoidedKg, 0);
  }
});

test('stale food is treated as spoiled at expiry and never fed to animals', () => {
  const plan = decideDisposal({ category: 'cooked', quantityKg: 10, condition: 'stale' });
  assert.equal(plan.condition, 'spoiled');
  assert.notEqual(plan.method, 'animal_feed');
  assert.match(plan.reason, /spoiled/);
});

test('ranking is strictly ordered by the recovery hierarchy', () => {
  const ranks = DISPOSAL_HIERARCHY.map((h) => h.rank);
  assert.deepEqual(ranks, [1, 2, 3, 4, 5]);
});

test('unknown categories fall back to landfill, never to a person', () => {
  const plan = decideDisposal({ category: 'mystery', quantityKg: 3, condition: 'good' });
  assert.equal(plan.method, 'landfill');
});
