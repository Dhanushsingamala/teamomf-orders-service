'use strict';

const express = require('express');
const { createOrdersRouter } = require('./routes/orders');
const { createSystemRouter } = require('./routes/system');
const { createRequestMetrics } = require('./middleware/requestMetrics');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const { OrderStore } = require('./store/orderStore');

/**
 * Builds the Express application.
 *
 * Exported separately from the server so tests can mount it on an ephemeral
 * port without the process-level concerns in server.js.
 */
function createApp({ store = new OrderStore() } = {}) {
  const app = express();
  const metrics = createRequestMetrics();

  app.disable('x-powered-by');
  app.use(metrics.middleware);
  app.use(express.json({ limit: '256kb' }));

  app.use('/', createSystemRouter({ store, metrics }));
  app.use('/orders', createOrdersRouter(store));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
