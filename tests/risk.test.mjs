import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateRisk, parsePriceToCents, ValidationError } from '../src/risk.mjs';

const MAIN = { collateralQuantity: '2', debtCents: '120000', thresholdPercent: '80' };
const SEVEN = { collateralQuantity: '7', debtCents: '280000', thresholdPercent: '80' };
const NO_DEBT = { collateralQuantity: '2', debtCents: '0', thresholdPercent: '80' };

const evaluate = (position, scenarioPrice) => calculateRisk({ ...position, scenarioPrice });

test('AC1: $750.00 is At boundary', () => {
  const result = evaluate(MAIN, '750.00');
  assert.equal(result.status, 'At boundary');
  assert.equal(result.healthFactor, '1.00');
  assert.equal(result.liquidationPrice, '750.00');
  assert.equal(result.adjustedCollateralValue, '1200.00');
});

test('AC1: $749.99 is Below threshold although the health factor still displays 1.00', () => {
  const result = evaluate(MAIN, '749.99');
  assert.equal(result.status, 'Below threshold');
  assert.equal(result.healthFactor, '1.00');
  // The status comes from the unrounded integers, not from the displayed value.
  assert.ok(BigInt(result.comparison.adjustedScaled) < BigInt(result.comparison.debtScaled));
});

test('AC1: $750.01 is Above threshold', () => {
  assert.equal(evaluate(MAIN, '750.01').status, 'Above threshold');
});

test('AC2: 7 tokens / $2,800.00 / 80% has an exact boundary at $500.00', () => {
  const result = evaluate(SEVEN, '500.00');
  assert.equal(result.status, 'At boundary');
  assert.equal(result.liquidationPrice, '500.00');
  assert.equal(result.comparison.adjustedScaled, result.comparison.debtScaled);
  assert.equal(evaluate(SEVEN, '499.99').status, 'Below threshold');
  assert.equal(evaluate(SEVEN, '500.01').status, 'Above threshold');
});

test('AC3: zero debt returns No debt with blank health factor and liquidation price', () => {
  for (const price of ['0.01', '750.00', '1000000.00']) {
    const result = evaluate(NO_DEBT, price);
    assert.equal(result.status, 'No debt');
    assert.equal(result.healthFactor, null);
    assert.equal(result.liquidationPrice, null);
    assert.equal(result.liquidationPriceCents, null);
  }
});

test('AC4: a price <= 0 is rejected, with or without debt', () => {
  for (const price of ['0', '0.00', '-1', '-0.01', 0, -750]) {
    for (const position of [MAIN, NO_DEBT]) {
      assert.throws(() => evaluate(position, price), ValidationError, `price ${price}`);
    }
  }
  assert.throws(() => calculateRisk({ ...MAIN, scenarioPriceCents: 0n }), ValidationError);
});

test('malformed prices are rejected with code INVALID_PRICE', () => {
  const invalid = ['', ' ', 'abc', '1e3', '0x10', '750,00', '750.001', 'NaN', 'Infinity',
    NaN, Infinity, null, undefined, {}, ['750']];
  for (const price of invalid) {
    assert.throws(() => parsePriceToCents(price), { code: 'INVALID_PRICE' }, `price ${String(price)}`);
  }
});

test('the boundary stays exact beyond Number.MAX_SAFE_INTEGER', () => {
  const huge = 10n ** 30n;
  const position = { collateralQuantity: huge, debtCents: huge * 60000n, thresholdPercent: 80n };
  assert.equal(calculateRisk({ ...position, scenarioPriceCents: 75000n }).status, 'At boundary');
  assert.equal(
    calculateRisk({ ...position, debtCents: position.debtCents + 1n, scenarioPriceCents: 75000n }).status,
    'Below threshold'
  );
});
