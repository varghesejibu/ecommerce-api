function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    error: `Route not found: ${req.method} ${req.originalUrl}`
  });
}

function errorHandler(err, req, res, next) {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      error: 'Malformed JSON in request body'
    });
  }

  const statusCode = err.statusCode || 500;
  const response = {
    success: false,
    error: statusCode >= 500 ? 'Internal server error' : err.message
  };

  if (err.details) {
    response.details = err.details;
  }

  if (statusCode >= 500) {
    console.error('[ERROR]', err);
  }

  return res.status(statusCode).json(response);
}

module.exports = {
  asyncHandler,
  notFoundHandler,
  errorHandler
};
