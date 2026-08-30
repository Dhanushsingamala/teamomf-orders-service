'use strict';

const express = require('express');
const fs = require('node:fs');
const path = require('node:path');

const OPENAPI_PATH = path.join(__dirname, '..', '..', 'openapi.yaml');
const SERVICE_NAME = 'teamomf-orders-service';
const { version } = require('../../package.json');

/**
 * Operational endpoints: health, metrics and the API contract.
 *
 * These sit outside /orders because they describe the service itself rather
 * than the resources it manages.
 */
function createSystemRouter({ store, metrics }) {
  const router = express.Router();

  router.get('/health', (req, res) => {
    res.status(200).json({
      service: SERVICE_NAME,
      status: 'healthy',
      version,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  /**
   * Real runtime counters. No dependency needed -- everything reported here
   * comes from process introspection or counters this service maintains.
   */
  router.get('/metrics', (req, res) => {
    const memory = process.memoryUsage();
    res.status(200).json({
      service: SERVICE_NAME,
      ...metrics.snapshot(),
      orders: {
        total: store.size,
        byStatus: store.countsByStatus(),
      },
      process: {
        uptimeSeconds: Math.floor(process.uptime()),
        memoryUsageBytes: {
          rss: memory.rss,
          heapTotal: memory.heapTotal,
          heapUsed: memory.heapUsed,
        },
        nodeVersion: process.version,
      },
      timestamp: new Date().toISOString(),
    });
  });

  /** Serves the checked-in OpenAPI document verbatim. */
  router.get('/openapi.yaml', (req, res, next) => {
    fs.readFile(OPENAPI_PATH, 'utf8', (err, contents) => {
      if (err) {
        next(err);
        return;
      }
      res.type('application/yaml').status(200).send(contents);
    });
  });

  return router;
}

module.exports = { createSystemRouter };
