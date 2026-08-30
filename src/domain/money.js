'use strict';

/**
 * Money helpers.
 *
 * Totals are summed in integer minor units (cents) and only converted back to
 * a decimal at the end. Summing floating point prices directly produces
 * results like 0.1 + 0.2 = 0.30000000000000004, which is not acceptable for
 * an order total.
 */

/** Converts a decimal amount to integer minor units. */
function toMinorUnits(amount) {
  return Math.round(amount * 100);
}

/** Converts integer minor units back to a 2-decimal number. */
function fromMinorUnits(minorUnits) {
  return Math.round(minorUnits) / 100;
}

/**
 * Sums line items exactly.
 * @param {Array<{quantity: number, unitPrice: number}>} items
 */
function calculateTotal(items) {
  const totalMinor = items.reduce(
    (sum, item) => sum + toMinorUnits(item.unitPrice) * item.quantity,
    0,
  );
  return fromMinorUnits(totalMinor);
}

module.exports = { toMinorUnits, fromMinorUnits, calculateTotal };
