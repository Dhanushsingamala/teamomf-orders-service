'use strict';

const { ORDER_STATUSES, isValidStatus } = require('../domain/orderStatus');

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CURRENCY_PATTERN = /^[A-Za-z]{3}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const MAX_ITEMS = 100;
const MAX_QUANTITY = 10000;
const MAX_UNIT_PRICE = 1000000;

/** True when the value is a plain object (not null, not an array). */
function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

/** A finite number with at most two decimal places. */
function isMoney(value) {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    Math.round(value * 100) === Number((value * 100).toFixed(4))
  );
}

function isValidOrderId(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

function validateCustomer(customer, details, prefix = 'customer') {
  if (!isPlainObject(customer)) {
    details.push({ field: prefix, message: 'must be an object' });
    return;
  }
  if (!isNonEmptyString(customer.name)) {
    details.push({ field: `${prefix}.name`, message: 'is required' });
  }
  if (!isNonEmptyString(customer.email)) {
    details.push({ field: `${prefix}.email`, message: 'is required' });
  } else if (!EMAIL_PATTERN.test(customer.email)) {
    details.push({
      field: `${prefix}.email`,
      message: 'must be a valid email address',
    });
  }
}

function validateItem(item, index, details) {
  const at = `items[${index}]`;

  if (!isPlainObject(item)) {
    details.push({ field: at, message: 'must be an object' });
    return;
  }
  if (!isNonEmptyString(item.sku)) {
    details.push({ field: `${at}.sku`, message: 'is required' });
  }
  if (!isNonEmptyString(item.name)) {
    details.push({ field: `${at}.name`, message: 'is required' });
  }

  if (!Number.isInteger(item.quantity)) {
    details.push({ field: `${at}.quantity`, message: 'must be an integer' });
  } else if (item.quantity < 1 || item.quantity > MAX_QUANTITY) {
    details.push({
      field: `${at}.quantity`,
      message: `must be between 1 and ${MAX_QUANTITY}`,
    });
  }

  if (typeof item.unitPrice !== 'number' || !Number.isFinite(item.unitPrice)) {
    details.push({ field: `${at}.unitPrice`, message: 'must be a number' });
  } else if (item.unitPrice < 0) {
    details.push({ field: `${at}.unitPrice`, message: 'must not be negative' });
  } else if (item.unitPrice > MAX_UNIT_PRICE) {
    details.push({
      field: `${at}.unitPrice`,
      message: `must not exceed ${MAX_UNIT_PRICE}`,
    });
  } else if (!isMoney(item.unitPrice)) {
    details.push({
      field: `${at}.unitPrice`,
      message: 'must have at most 2 decimal places',
    });
  }
}

function validateItems(items, details) {
  if (!Array.isArray(items)) {
    details.push({ field: 'items', message: 'must be an array' });
    return;
  }
  if (items.length === 0) {
    details.push({ field: 'items', message: 'must contain at least one item' });
    return;
  }
  if (items.length > MAX_ITEMS) {
    details.push({
      field: 'items',
      message: `must not contain more than ${MAX_ITEMS} items`,
    });
    return;
  }
  items.forEach((item, index) => validateItem(item, index, details));
}

function validateCurrency(currency, details) {
  if (!isNonEmptyString(currency)) {
    details.push({ field: 'currency', message: 'is required' });
  } else if (!CURRENCY_PATTERN.test(currency)) {
    details.push({
      field: 'currency',
      message: 'must be a 3-letter ISO 4217 code, e.g. USD',
    });
  }
}

/**
 * Validates the body of POST /orders.
 * @returns {Array<{field: string, message: string}>} empty when valid
 */
function validateCreateOrder(body) {
  const details = [];
  if (!isPlainObject(body)) {
    return [{ field: 'body', message: 'must be a JSON object' }];
  }
  validateCustomer(body.customer, details);
  validateItems(body.items, details);
  validateCurrency(body.currency, details);

  if (body.status !== undefined) {
    details.push({
      field: 'status',
      message: 'cannot be set on creation; new orders always start as pending',
    });
  }
  return details;
}

/**
 * Validates the body of PUT /orders/{id}.
 *
 * Every field is optional, but at least one must be present, and any field
 * that is present must be valid.
 */
function validateUpdateOrder(body) {
  const details = [];
  if (!isPlainObject(body)) {
    return [{ field: 'body', message: 'must be a JSON object' }];
  }

  const updatable = ['customer', 'items', 'currency', 'status'];
  const provided = updatable.filter(field => body[field] !== undefined);
  if (provided.length === 0) {
    return [
      {
        field: 'body',
        message: `must contain at least one of: ${updatable.join(', ')}`,
      },
    ];
  }

  if (body.customer !== undefined) {
    validateCustomer(body.customer, details);
  }
  if (body.items !== undefined) {
    validateItems(body.items, details);
  }
  if (body.currency !== undefined) {
    validateCurrency(body.currency, details);
  }
  if (body.status !== undefined && !isValidStatus(body.status)) {
    details.push({
      field: 'status',
      message: `must be one of: ${ORDER_STATUSES.join(', ')}`,
    });
  }
  return details;
}

/** Validates the query string of GET /orders. */
function validateListQuery(query) {
  const details = [];
  const result = { status: undefined, limit: 20, offset: 0 };

  if (query.status !== undefined) {
    if (!isValidStatus(query.status)) {
      details.push({
        field: 'status',
        message: `must be one of: ${ORDER_STATUSES.join(', ')}`,
      });
    } else {
      result.status = query.status;
    }
  }

  for (const [field, max, fallback] of [
    ['limit', 100, 20],
    ['offset', Number.MAX_SAFE_INTEGER, 0],
  ]) {
    if (query[field] === undefined) {
      result[field] = fallback;
      continue;
    }
    const parsed = Number(query[field]);
    if (!Number.isInteger(parsed) || parsed < (field === 'limit' ? 1 : 0)) {
      details.push({
        field,
        message:
          field === 'limit'
            ? 'must be an integer of at least 1'
            : 'must be an integer of at least 0',
      });
    } else if (parsed > max) {
      details.push({ field, message: `must not exceed ${max}` });
    } else {
      result[field] = parsed;
    }
  }

  return { details, query: result };
}

module.exports = {
  isValidOrderId,
  validateCreateOrder,
  validateUpdateOrder,
  validateListQuery,
  MAX_ITEMS,
  MAX_QUANTITY,
  MAX_UNIT_PRICE,
};
