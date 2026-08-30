'use strict';

/**
 * The lifecycle an order can move through.
 *
 * Transitions are deliberately one-way: an order never returns to a previous
 * state, and terminal states accept no further changes.
 */
const ORDER_STATUSES = Object.freeze([
  'pending',
  'confirmed',
  'shipped',
  'delivered',
  'cancelled',
]);

const INITIAL_STATUS = 'pending';

/** Allowed next states, keyed by current state. */
const ALLOWED_TRANSITIONS = Object.freeze({
  pending: Object.freeze(['confirmed', 'cancelled']),
  confirmed: Object.freeze(['shipped', 'cancelled']),
  shipped: Object.freeze(['delivered']),
  delivered: Object.freeze([]),
  cancelled: Object.freeze([]),
});

/** States in which the order contents may still be edited. */
const EDITABLE_STATUSES = Object.freeze(['pending']);

/** States that may no longer be deleted, because they left the warehouse. */
const UNDELETABLE_STATUSES = Object.freeze(['shipped', 'delivered']);

function isValidStatus(status) {
  return ORDER_STATUSES.includes(status);
}

function canTransition(from, to) {
  if (from === to) {
    return true;
  }
  return (ALLOWED_TRANSITIONS[from] || []).includes(to);
}

function allowedNextStatuses(from) {
  return ALLOWED_TRANSITIONS[from] || [];
}

module.exports = {
  ORDER_STATUSES,
  INITIAL_STATUS,
  ALLOWED_TRANSITIONS,
  EDITABLE_STATUSES,
  UNDELETABLE_STATUSES,
  isValidStatus,
  canTransition,
  allowedNextStatuses,
};
