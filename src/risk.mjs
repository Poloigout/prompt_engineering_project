/**
 * Pure risk calculation module for the Borrowing Risk Dashboard.
 *
 * Risk status is always determined before any display rounding using exact
 * BigInt integer arithmetic in cents:
 *   lhs = collateralQuantity * priceCents * thresholdPercent
 *   rhs = debtCents * 100
 */

export class ValidationError extends Error {
  constructor(message, code = 'VALIDATION_ERROR') {
    super(message);
    this.name = 'ValidationError';
    this.code = code;
    this.statusCode = 400;
  }
}

/**
 * Parse a positive decimal USD price (up to 2 decimal places) into integer cents (BigInt).
 * Rejects zero, negative values, non-numeric input, and more than 2 decimal places.
 */
export function parsePriceToCents(rawPrice) {
  if (rawPrice === null || rawPrice === undefined) {
    throw new ValidationError(
      'Scenario price is required and must be a positive number.',
      'INVALID_PRICE'
    );
  }

  let text;
  if (typeof rawPrice === 'number') {
    if (!Number.isFinite(rawPrice)) {
      throw new ValidationError(
        'Scenario price must be a finite positive number.',
        'INVALID_PRICE'
      );
    }
    text = String(rawPrice);
  } else if (typeof rawPrice === 'string') {
    text = rawPrice.trim();
  } else {
    throw new ValidationError(
      'Scenario price must be a positive number with up to 2 decimal places.',
      'INVALID_PRICE'
    );
  }

  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    throw new ValidationError(
      'Scenario price must be a positive number with up to 2 decimal places.',
      'INVALID_PRICE'
    );
  }

  const [wholePart, fracPart = ''] = text.split('.');
  const cents = BigInt(wholePart) * 100n + BigInt(fracPart.padEnd(2, '0'));

  if (cents <= 0n) {
    throw new ValidationError(
      'Scenario price must be strictly greater than 0.',
      'INVALID_PRICE'
    );
  }

  return cents;
}

/**
 * Parse a non-negative integer value (BigInt, safe integer number, or digit string) to BigInt.
 */
export function parseNonNegativeBigInt(value, fieldName) {
  if (typeof value === 'bigint') {
    if (value < 0n) {
      throw new ValidationError(`${fieldName} must be non-negative.`);
    }
    return value;
  }

  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new ValidationError(`${fieldName} must be a non-negative integer.`);
    }
    return BigInt(value);
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) {
      throw new ValidationError(`${fieldName} must be a non-negative integer.`);
    }
    return BigInt(trimmed);
  }

  throw new ValidationError(`${fieldName} must be a non-negative integer.`);
}

/**
 * Parse a strictly positive integer value to BigInt.
 */
export function parsePositiveBigInt(value, fieldName) {
  const parsed = parseNonNegativeBigInt(value, fieldName);
  if (parsed <= 0n) {
    throw new ValidationError(`${fieldName} must be strictly greater than 0.`);
  }
  return parsed;
}

/**
 * Format a non-negative integer scaled by 100 (e.g. cents or hundredths)
 * into a fixed 2-decimal string without floating-point precision loss.
 */
export function formatScaledTwoDecimals(scaledValue) {
  const whole = scaledValue / 100n;
  const frac = scaledValue % 100n;
  return `${whole.toString()}.${frac.toString().padStart(2, '0')}`;
}

/**
 * Calculate borrowing liquidation risk for a position snapshot and scenario price.
 *
 * @param {object} params
 * @param {bigint|string|number} params.collateralQuantity - Positive integer token quantity.
 * @param {bigint|string|number} params.debtCents - Non-negative debt in USD cents.
 * @param {bigint|string|number} params.thresholdPercent - Liquidation threshold between 1 and 100.
 * @param {string|number} [params.scenarioPrice] - Positive USD price (up to 2 decimals).
 * @param {bigint|string|number} [params.scenarioPriceCents] - Positive price in integer cents.
 */
export function calculateRisk({
  collateralQuantity,
  debtCents,
  thresholdPercent,
  scenarioPrice,
  scenarioPriceCents
}) {
  const quantity = parsePositiveBigInt(collateralQuantity, 'collateralQuantity');
  const debt = parseNonNegativeBigInt(debtCents, 'debtCents');
  const threshold = parsePositiveBigInt(thresholdPercent, 'thresholdPercent');

  if (threshold > 100n) {
    throw new ValidationError('thresholdPercent must be between 1 and 100.');
  }

  const priceCents =
    scenarioPriceCents !== undefined && scenarioPriceCents !== null
      ? parsePositiveBigInt(scenarioPriceCents, 'scenarioPriceCents')
      : parsePriceToCents(scenarioPrice);

  // Exact scaled quantities (in 10^-4 USD):
  // adjusted collateral = (quantity * priceCents * threshold) / 10000 USD
  // debt = (debt * 100) / 10000 USD
  const lhs = quantity * priceCents * threshold;
  const rhs = debt * 100n;

  // Rounded half-up to nearest cent for display
  const adjustedCollateralCents = (lhs + 50n) / 100n;
  const adjustedCollateralValue = formatScaledTwoDecimals(adjustedCollateralCents);
  const scenarioPriceFormatted = formatScaledTwoDecimals(priceCents);

  if (debt === 0n) {
    return {
      status: 'No debt',
      scenarioPrice: scenarioPriceFormatted,
      scenarioPriceCents: priceCents.toString(),
      adjustedCollateralValue,
      adjustedCollateralCents: adjustedCollateralCents.toString(),
      healthFactor: null,
      liquidationPrice: null,
      liquidationPriceCents: null,
      comparison: {
        adjustedScaled: lhs.toString(),
        debtScaled: '0'
      }
    };
  }

  // Exact status determination strictly before any rounding
  let status = 'At boundary';
  if (lhs < rhs) {
    status = 'Below threshold';
  } else if (lhs > rhs) {
    status = 'Above threshold';
  }

  // Display health factor rounded half-up to 2 decimal places
  const healthFactorHundredths = (lhs * 100n + rhs / 2n) / rhs;
  const healthFactor = formatScaledTwoDecimals(healthFactorHundredths);

  // Exact boundary condition: quantity * priceCents * threshold = debt * 100
  // => priceCents = (debt * 100) / (quantity * threshold)
  const denominator = quantity * threshold;
  const liquidationPriceCents = (rhs + denominator / 2n) / denominator;
  const liquidationPrice = formatScaledTwoDecimals(liquidationPriceCents);

  return {
    status,
    scenarioPrice: scenarioPriceFormatted,
    scenarioPriceCents: priceCents.toString(),
    adjustedCollateralValue,
    adjustedCollateralCents: adjustedCollateralCents.toString(),
    healthFactor,
    liquidationPrice,
    liquidationPriceCents: liquidationPriceCents.toString(),
    comparison: {
      adjustedScaled: lhs.toString(),
      debtScaled: rhs.toString()
    }
  };
}
