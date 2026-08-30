'use strict';

/** Caps the label keyspace so unmatched paths cannot grow it without bound. */
const MAX_ROUTE_KEYS = 50;

/**
 * Collapses a request path to a stable, low-cardinality label.
 *
 * Deriving this from `req.originalUrl` rather than `req.route`/`req.baseUrl`
 * is deliberate: when a handler throws, Express unwinds the router before the
 * response `finish` event fires, so `req.baseUrl` is empty by then and the
 * same endpoint would be counted under two different labels depending on
 * whether the request succeeded.
 */
function routeLabel(req) {
  const path = (req.originalUrl || req.url || '/').split('?')[0];

  if (path === '/orders' || path === '/orders/') {
    return `${req.method} /orders`;
  }
  if (path.startsWith('/orders/')) {
    return `${req.method} /orders/:id`;
  }
  return `${req.method} ${path}`;
}

/**
 * Counts requests by route and status class.
 *
 * These are real counters incremented by real traffic; the metrics endpoint
 * reports zeros until the service is actually used.
 */
function createRequestMetrics() {
  const state = {
    startedAt: Date.now(),
    total: 0,
    byStatusClass: {},
    byRoute: {},
  };

  function middleware(req, res, next) {
    res.on('finish', () => {
      state.total += 1;

      const statusClass = `${Math.floor(res.statusCode / 100)}xx`;
      state.byStatusClass[statusClass] =
        (state.byStatusClass[statusClass] ?? 0) + 1;

      let key = routeLabel(req);
      if (
        state.byRoute[key] === undefined &&
        Object.keys(state.byRoute).length >= MAX_ROUTE_KEYS
      ) {
        key = 'other';
      }
      state.byRoute[key] = (state.byRoute[key] ?? 0) + 1;
    });
    next();
  }

  function snapshot() {
    return {
      uptimeSeconds: Math.floor((Date.now() - state.startedAt) / 1000),
      requests: {
        total: state.total,
        byStatusClass: { ...state.byStatusClass },
        byRoute: { ...state.byRoute },
      },
    };
  }

  return { middleware, snapshot };
}

module.exports = { createRequestMetrics, routeLabel };
