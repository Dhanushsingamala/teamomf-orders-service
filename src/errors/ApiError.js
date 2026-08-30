'use strict';

/**
 * An error that is safe to render to an API client.
 *
 * Anything thrown that is not an ApiError is treated as an internal fault by
 * the error handler and reported as a generic 500, so implementation details
 * and stack traces never reach the client.
 */
class ApiError extends Error {
  /**
   * @param {number} status HTTP status code
   * @param {string} code Stable machine-readable error code
   * @param {string} message Human readable, client-safe message
   * @param {Array<{field: string, message: string}>} [details] Field-level problems
   */
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    if (details && details.length > 0) {
      this.details = details;
    }
  }

  static badRequest(message, details) {
    return new ApiError(400, 'VALIDATION_ERROR', message, details);
  }

  static notFound(message) {
    return new ApiError(404, 'NOT_FOUND', message);
  }

  static conflict(code, message) {
    return new ApiError(409, code, message);
  }
}

module.exports = { ApiError };
