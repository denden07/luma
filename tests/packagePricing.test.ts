import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cameraPrice } from '../src/utils/packagePricing';

test('camera prices change at the specified capacity boundaries', () => {
  const cases: Array<[number, number | null]> = [
    [1, 199], [150, 199], [151, 249], [250, 249], [251, 399],
    [500, 399], [501, 599], [1000, 599], [1001, 799], [1500, 799],
    [1501, 999], [2000, 999], [2001, null],
  ];
  for (const [capacity, price] of cases) assert.equal(cameraPrice(capacity, 1), price);
  assert.equal(cameraPrice(30, 20), 599);
});

test('camera pricing rejects invalid capacities', () => {
  for (const value of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER]) {
    assert.equal(cameraPrice(value, 1), null);
    assert.equal(cameraPrice(1, value), null);
  }
});
