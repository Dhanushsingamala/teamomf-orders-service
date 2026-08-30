'use strict';

const { randomUUID } = require('node:crypto');
const { calculateTotal } = require('./money');
const { INITIAL_STATUS } = require('./orderStatus');

/** Normalises a validated item into its stored shape. */
function normaliseItem(item) {
  return {
    sku: item.sku.trim(),
    name: item.name.trim(),
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    lineTotal: calculateTotal([item]),
  };
}

function normaliseCustomer(customer) {
  return {
    name: customer.name.trim(),
    email: customer.email.trim().toLowerCase(),
  };
}

/**
 * Builds a new order from an already-validated request body.
 *
 * The id and timestamps are generated here, never accepted from the client,
 * and the total is always derived from the items rather than trusted.
 */
function createOrder(input) {
  const now = new Date().toISOString();
  const items = input.items.map(normaliseItem);

  return {
    id: randomUUID(),
    customer: normaliseCustomer(input.customer),
    items,
    currency: input.currency.toUpperCase(),
    totalAmount: calculateTotal(input.items),
    status: INITIAL_STATUS,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Returns a new order object with the given already-validated changes applied.
 *
 * Pure: the caller decides whether to persist the result.
 */
function applyUpdate(order, changes) {
  const updated = { ...order, updatedAt: new Date().toISOString() };

  if (changes.customer !== undefined) {
    updated.customer = normaliseCustomer(changes.customer);
  }
  if (changes.items !== undefined) {
    updated.items = changes.items.map(normaliseItem);
    updated.totalAmount = calculateTotal(changes.items);
  }
  if (changes.currency !== undefined) {
    updated.currency = changes.currency.toUpperCase();
  }
  if (changes.status !== undefined) {
    updated.status = changes.status;
  }
  return updated;
}

module.exports = { createOrder, applyUpdate };
