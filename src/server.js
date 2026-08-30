'use strict';

const { createApp } = require('./app');

const port = Number(process.env.PORT) || 4000;
const app = createApp();

const server = app.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`Orders service listening on port ${port}`);
});

/** Let in-flight requests finish before exiting. */
function shutdown(signal) {
  // eslint-disable-next-line no-console
  console.log(`Received ${signal}, shutting down`);
  server.close(() => process.exit(0));
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

module.exports = { server };
