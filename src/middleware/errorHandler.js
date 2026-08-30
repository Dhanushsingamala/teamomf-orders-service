'use strict';

const { ApiError } = require('../errors/ApiError');

/** 404 handler for unmatched routes. */
function notFoundHandler(req, res, next) {
  next(ApiError.notFound(`No route matches ${req.method} ${req.path}`));
}

/**
 * Renders every error as a consistent JSON envelope.
 *
 * Only ApiError instances are described to the client. Anything else is a bug
 * or an unexpected fault, so it is logged server-side and reported as a
 * generic 500 -- no stack traces or internal messages leak out.
 */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  // Body parser failures arrive as SyntaxError with a status already set.
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Request body is not valid JSON',
      },
    });
    return;
  }

  if (err instanceof ApiError) {
    const body = { error: { code: err.code, message: err.message } };
    if (err.details) {
      body.error.details = err.details;
    }
    res.status(err.status).json(body);
    return;
  }

  // Unexpected: log the real cause, return nothing revealing.
  // eslint-disable-next-line no-console
  console.error('Unhandled error while serving a request:', err);
  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected internal error occurred',
    },
  });
}

module.exports = { notFoundHandler, errorHandler };
