'use strict';

const express = require('express');
const { ApiError } = require('../errors/ApiError');
const { createOrder, applyUpdate } = require('../domain/order');
const {
  EDITABLE_STATUSES,
  UNDELETABLE_STATUSES,
  canTransition,
  allowedNextStatuses,
} = require('../domain/orderStatus');
const {
  isValidOrderId,
  validateCreateOrder,
  validateUpdateOrder,
  validateListQuery,
} = require('../validation/orderValidation');

/**
 * Loads the order named by :id, or throws.
 *
 * A syntactically invalid id is a client mistake (400); a well-formed id that
 * matches nothing is a missing resource (404).
 */
function loadOrder(store, id) {
  if (!isValidOrderId(id)) {
    throw ApiError.badRequest('Invalid order id', [
      { field: 'id', message: 'must be a UUID' },
    ]);
  }
  const order = store.get(id);
  if (!order) {
    throw ApiError.notFound(`No order found with id ${id}`);
  }
  return order;
}

function createOrdersRouter(store) {
  const router = express.Router();

  // Express 5 forwards rejected promises to the error handler automatically,
  // so these handlers need no try/catch wrapper.

  router.get('/', (req, res) => {
    const { details, query } = validateListQuery(req.query);
    if (details.length > 0) {
      throw ApiError.badRequest('Invalid query parameters', details);
    }

    const { items, total } = store.list(query);
    res.status(200).json({
      items,
      total,
      limit: query.limit,
      offset: query.offset,
    });
  });

  router.post('/', (req, res) => {
    const details = validateCreateOrder(req.body);
    if (details.length > 0) {
      throw ApiError.badRequest('Order is not valid', details);
    }

    const order = store.save(createOrder(req.body));
    res.status(201).location(`/orders/${order.id}`).json(order);
  });

  router.get('/:id', (req, res) => {
    res.status(200).json(loadOrder(store, req.params.id));
  });

  router.put('/:id', (req, res) => {
    const order = loadOrder(store, req.params.id);

    const details = validateUpdateOrder(req.body);
    if (details.length > 0) {
      throw ApiError.badRequest('Order update is not valid', details);
    }

    const changesContents =
      req.body.customer !== undefined ||
      req.body.items !== undefined ||
      req.body.currency !== undefined;

    // Contents are frozen once the order leaves the pending state.
    if (changesContents && !EDITABLE_STATUSES.includes(order.status)) {
      throw ApiError.conflict(
        'ORDER_NOT_EDITABLE',
        `An order with status "${order.status}" can no longer have its contents changed`,
      );
    }

    if (
      req.body.status !== undefined &&
      !canTransition(order.status, req.body.status)
    ) {
      const allowed = allowedNextStatuses(order.status);
      throw ApiError.conflict(
        'INVALID_STATUS_TRANSITION',
        allowed.length === 0
          ? `An order with status "${order.status}" is final and cannot change status`
          : `Cannot change status from "${order.status}" to "${req.body.status}". Allowed: ${allowed.join(', ')}`,
      );
    }

    res.status(200).json(store.save(applyUpdate(order, req.body)));
  });

  router.delete('/:id', (req, res) => {
    const order = loadOrder(store, req.params.id);

    if (UNDELETABLE_STATUSES.includes(order.status)) {
      throw ApiError.conflict(
        'ORDER_NOT_DELETABLE',
        `An order with status "${order.status}" cannot be deleted`,
      );
    }

    store.delete(order.id);
    res.status(204).end();
  });

  return router;
}

module.exports = { createOrdersRouter };
